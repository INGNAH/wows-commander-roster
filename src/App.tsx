import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import type { ShipClass, ShipNation } from '@shared/types';
import type { AppView, SkillDataset } from '@/types/domain';
import skillsRaw from '@/data/skills.zh-sg.json';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { validateRoster } from '@/engine/validator';
import { TopBar } from '@/components/TopBar';
import { DataCenterModal } from '@/components/DataCenterModal';
import { OverviewPage } from '@/pages/OverviewPage';
import { WorkbenchPage } from '@/pages/WorkbenchPage';
import { SimulatorPage } from '@/pages/SimulatorPage';
import { PlannerPage } from '@/pages/PlannerPage';

const skillsData = skillsRaw as unknown as SkillDataset;

interface ToastState {
  message: string;
  undoable?: boolean;
}

export default function App() {
  const store = useRosterStore();
  const { initFromSeed } = store;

  const [activeView, setActiveView] = useState<AppView>('overview');
  const [selectedNation, setSelectedNation] = useState<ShipNation>('usa');
  const [highlightShipId, setHighlightShipId] = useState<string | null>(null);
  const [highlightCaptainId, setHighlightCaptainId] = useState<string | null>(null);

  const [simTarget, setSimTarget] = useState<{
    key: number;
    nation?: ShipNation;
    captainId?: string | null;
    shipClass?: ShipClass;
  }>({ key: 0 });

  const [plannerTarget, setPlannerTarget] = useState<{
    key: number;
    nation: ShipNation;
  }>({ key: 0, nation: 'usa' });

  const [dataCenterOpen, setDataCenterOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    void initFromSeed();
  }, [initFromSeed]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback(
    (message: string, opts?: { undoable?: boolean }) => {
      setToast({ message, undoable: opts?.undoable });
    },
    [],
  );

  // Global keyboard shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Y or Shift+Z redo, Esc close modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dataCenterOpen) {
        setDataCenterOpen(false);
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        (e.target.closest('input,textarea,select') || e.target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (useRosterStore.getState().historyPast.length > 0) {
          useRosterStore.getState().undo();
          showToast('已撤销上一步操作');
        }
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        if (useRosterStore.getState().historyFuture.length > 0) {
          useRosterStore.getState().redo();
          showToast('已重做操作');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dataCenterOpen, showToast]);

  const { captains, ships, isScenario } = getActiveRoster(store);
  const activeScenario =
    isScenario && store.activeScenarioId !== 'live'
      ? store.scenarios[store.activeScenarioId] ?? null
      : null;

  const shipList = useMemo(() => Object.values(ships), [ships]);
  const capList = useMemo(() => Object.values(captains), [captains]);
  const assignedShips = useMemo(
    () => shipList.filter((s) => s.assignedCaptainId !== null).length,
    [shipList],
  );
  const issues = useMemo(
    () => (store.initialized ? validateRoster(captains, ships, skillsData) : []),
    [store.initialized, captains, ships],
  );

  const handleSelectNation = useCallback(
    (nation: ShipNation, opts?: { shipId?: string; captainId?: string }) => {
      setSelectedNation(nation);
      setHighlightShipId(opts?.shipId ?? null);
      setHighlightCaptainId(opts?.captainId ?? null);
      setActiveView('workbench');
    },
    [],
  );

  const handleOpenSimulator = useCallback(
    (captainId: string, shipClass: ShipClass) => {
      const cap = captains[captainId];
      setSimTarget((prev) => ({
        key: prev.key + 1,
        nation: cap?.nations[0] ?? selectedNation,
        captainId,
        shipClass,
      }));
      setActiveView('simulator');
    },
    [captains, selectedNation],
  );

  const handleOpenPlanner = useCallback(
    (nation?: ShipNation) => {
      setPlannerTarget((prev) => ({
        key: prev.key + 1,
        nation: nation ?? selectedNation,
      }));
      setActiveView('planner');
    },
    [selectedNation],
  );

  const handleJumpToShip = useCallback((nation: ShipNation, shipId: string) => {
    setSelectedNation(nation);
    setHighlightShipId(shipId);
    setHighlightCaptainId(null);
    setActiveView('workbench');
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="porcelain-grain relative min-h-screen text-slate-900">
        <TopBar
          activeView={activeView}
          onChangeView={(view) => {
            if (view !== 'workbench') {
              setHighlightShipId(null);
              setHighlightCaptainId(null);
            }
            setActiveView(view);
          }}
          onOpenDataCenter={() => setDataCenterOpen(true)}
          totalShips={shipList.length}
          totalCaptains={capList.length}
          assignedShips={assignedShips}
          issueCount={issues.filter((i) => i.severity !== 'info').length}
          activeScenarioName={activeScenario?.name ?? null}
          canUndo={store.historyPast.length > 0}
          canRedo={store.historyFuture.length > 0}
          onUndo={() => {
            store.undo();
            showToast('已撤销上一步操作');
          }}
          onRedo={() => {
            store.redo();
            showToast('已重做操作');
          }}
          onExitScenario={() => {
            store.switchScenario('live');
            showToast('已切回现役港口配置');
          }}
        />

        <main className="px-4 pb-10 pt-5 md:px-7">
          {store.loading && !store.initialized ? (
            <div className="glass-panel-strong mx-auto mt-16 flex max-w-md flex-col items-center rounded-[28px] p-10 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-slate-700" />
              <p className="font-editorial mt-4 text-xl text-slate-800">
                正在载入亚服港口档案…
              </p>
              <p className="font-mono-tech mt-1 text-[11px] text-slate-400">
                PORTALIS // INITIALIZING COMMANDER ROSTER
              </p>
            </div>
          ) : store.error && !store.initialized ? (
            <div className="glass-panel-strong mx-auto mt-16 flex max-w-lg flex-col items-center rounded-[28px] p-8 text-center">
              <AlertTriangle className="h-8 w-8 text-amber-600" />
              <h2 className="font-editorial mt-3 text-xl text-slate-900">
                港口种子数据加载失败
              </h2>
              <p className="mt-2 text-xs text-slate-500">{store.error}</p>
              <button
                type="button"
                onClick={() => void store.initFromSeed()}
                className="mt-5 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 px-4 text-[12px] text-white hover:bg-slate-800"
              >
                <RotateCcw size={13} />
                重试载入
              </button>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {activeView === 'overview' && (
                  <OverviewPage
                    onSelectNation={handleSelectNation}
                    onOpenSimulator={handleOpenSimulator}
                    onOpenPlanner={handleOpenPlanner}
                    onOpenDataCenter={() => setDataCenterOpen(true)}
                  />
                )}

                {activeView === 'workbench' && (
                  <WorkbenchPage
                    nation={selectedNation}
                    onChangeNation={(n) => {
                      setSelectedNation(n);
                      setHighlightShipId(null);
                      setHighlightCaptainId(null);
                    }}
                    highlightShipId={highlightShipId}
                    highlightCaptainId={highlightCaptainId}
                    onOpenSimulator={handleOpenSimulator}
                    onToast={showToast}
                  />
                )}

                {activeView === 'simulator' && (
                  <SimulatorPage
                    key={simTarget.key}
                    initialNation={simTarget.nation ?? selectedNation}
                    initialCaptainId={simTarget.captainId}
                    initialShipClass={simTarget.shipClass}
                    onJumpToShip={handleJumpToShip}
                    onToast={(msg) => showToast(msg)}
                  />
                )}

                {activeView === 'planner' && (
                  <PlannerPage
                    key={plannerTarget.key}
                    initialNation={plannerTarget.nation}
                    onToast={showToast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>

        <DataCenterModal
          open={dataCenterOpen}
          onClose={() => setDataCenterOpen(false)}
          onToast={(msg) => showToast(msg)}
        />

        <AnimatePresence>
          {toast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="glass-panel-strong fixed bottom-6 left-1/2 z-50 flex max-w-[85vw] -translate-x-1/2 items-center gap-3 rounded-full px-5 py-2.5 text-[12px] text-slate-700"
            >
              <span>{toast.message}</span>
              {toast.undoable && store.historyPast.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    store.undo();
                    setToast({ message: '已撤销' });
                  }}
                  className="cursor-pointer font-medium text-slate-900 underline hover:text-slate-900"
                >
                  撤销
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
