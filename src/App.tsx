import { useCallback, useEffect, useState } from 'react';
import type { ShipClass, ShipNation } from '@shared/types';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { Sidebar, type MainView } from '@/components/Sidebar';
import { PortSyncModal } from '@/components/PortSyncModal';
import { WorkbenchPage } from '@/pages/WorkbenchPage';
import { SimulatorPage } from '@/pages/SimulatorPage';
import {
  cleanWgAuthParamsFromUrl,
  parseWgAuthCallback,
} from '@/engine/wgApi';
import {
  readPortSyncPreferences,
  writePortSyncPreferences,
} from '@/engine/portSync';

interface ToastState {
  message: string;
  undoable?: boolean;
}

export default function App() {
  const store = useRosterStore();
  const { initFromSeed } = store;

  const [activeView, setActiveView] = useState<MainView>('assign');
  const [selectedNation, setSelectedNation] = useState<ShipNation>('usa');

  const [targetShipRequest, setTargetShipRequest] = useState<{
    shipId: string;
    nonce: number;
  } | null>(null);

  const [targetCaptainRequest, setTargetCaptainRequest] = useState<{
    captainId: string;
    shipClass: ShipClass;
    nonce: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  useEffect(() => {
    void initFromSeed();
  }, [initFromSeed]);

  // Handle WG Asia OpenID OAuth redirect callback (works on both localhost & GitHub Pages)
  useEffect(() => {
    const callback = parseWgAuthCallback(window.location.search);
    if (!callback) return;
    cleanWgAuthParamsFromUrl();
    if (callback.ok) {
      const currentPrefs = readPortSyncPreferences();
      writePortSyncPreferences({
        ...currentPrefs,
        accessToken: callback.accessToken,
        accountId: callback.accountId,
        nickname: callback.nickname || currentPrefs.nickname,
        expiresAt: callback.expiresAt,
      });
      setSyncModalOpen(true);
      setToast({
        message: `已完成 WG 亚服授权（${callback.nickname || callback.accountId}）`,
      });
    } else {
      setSyncModalOpen(true);
      setToast({ message: callback.error });
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback(
    (message: string, opts?: { undoable?: boolean }) => {
      setToast({ message, undoable: opts?.undoable });
    },
    [],
  );

  // Global keyboard shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Y or Shift+Z redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [showToast]);

  const { captains, ships } = getActiveRoster(store);

  const handleOpenCaptainSettings = useCallback(
    (captainId: string, shipClass: ShipClass) => {
      const cap = captains[captainId];
      if (cap && !cap.nations.includes(selectedNation) && cap.nations[0]) {
        setSelectedNation(cap.nations[0]);
      }
      setTargetCaptainRequest({
        captainId,
        shipClass,
        nonce: Date.now(),
      });
      setActiveView('captains');
    },
    [captains, selectedNation],
  );

  const handleJumpToShip = useCallback((nation: ShipNation, shipId: string) => {
    setSelectedNation(nation);
    setTargetShipRequest({
      shipId,
      nonce: Date.now(),
    });
    setActiveView('assign');
  }, []);

  const handleExportData = useCallback(
    (accentIndex: number) => {
      try {
        const raw = useRosterStore.getState().exportBackupJson();
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const payload = JSON.stringify({ ...parsed, accentIndex }, null, 2);
        const dateTag = new Date().toISOString().slice(0, 10);
        const blob = new Blob([payload], {
          type: 'application/json;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `舰长调度备份-${dateTag}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast('已导出当前配置 JSON');
      } catch (err) {
        showToast(
          `导出失败：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [showToast],
  );

  const handleImportData = useCallback(
    (rawJson: string, applyAccent: (idx: number) => void) => {
      try {
        const result = useRosterStore.getState().importBackupJson(rawJson);
        const parsed = JSON.parse(rawJson) as { accentIndex?: unknown };
        if (typeof parsed.accentIndex === 'number') {
          applyAccent(parsed.accentIndex);
        }
        if (result.mode === 'merge-captains') {
          const parts: string[] = [];
          if (result.addedCaptains > 0) parts.push(`新增 ${result.addedCaptains} 位`);
          if (result.updatedCaptains > 0) parts.push(`更新 ${result.updatedCaptains} 位`);
          const detail = parts.length > 0 ? `（${parts.join('，')}）` : '';
          showToast(
            `已合并导入舰长${detail}，保留现有 ${result.preservedShips} 艘战舰`,
            { undoable: true },
          );
        } else {
          showToast('已导入配置数据', { undoable: true });
        }
      } catch (err) {
        showToast(
          `导入失败：${err instanceof Error ? err.message : '文件格式无效'}`,
        );
      }
    },
    [showToast],
  );

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onChangeView={setActiveView}
        selectedNation={selectedNation}
        onSelectNation={(nation) => {
          setSelectedNation(nation);
          setTargetShipRequest(null);
        }}
        ships={ships}
        portUpdatedAt={store.portUpdatedAt}
        onOpenPortSync={() => setSyncModalOpen(true)}
        onExportData={handleExportData}
        onImportData={handleImportData}
      />

      <main className="app-main thin-scroll">
        {store.loading && !store.initialized ? (
          <div className="empty-state">读取港口数据中…</div>
        ) : store.error && !store.initialized ? (
          <div className="empty-state space-y-3">
            <p className="text-[var(--ink)]">数据读取失败：{store.error}</p>
            <button
              type="button"
              className="paper-btn"
              onClick={() => void store.initFromSeed()}
            >
              重试载入
            </button>
          </div>
        ) : activeView === 'assign' ? (
          <WorkbenchPage
            nation={selectedNation}
            targetShipRequest={targetShipRequest}
            onOpenCaptainSettings={handleOpenCaptainSettings}
            onToast={showToast}
          />
        ) : (
          <SimulatorPage
            nation={selectedNation}
            targetCaptainRequest={targetCaptainRequest}
            onJumpToShip={handleJumpToShip}
            onToast={showToast}
          />
        )}
      </main>

      <PortSyncModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        onToast={showToast}
        onSelectNation={(nation) => {
          setSelectedNation(nation);
          setActiveView('assign');
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex max-w-[85vw] -translate-x-1/2 items-center gap-3 rounded-[8px] border border-[var(--line)] bg-[var(--panel)] px-4 py-2 text-[13px] text-[var(--ink)] shadow-[0_6px_20px_rgba(28,28,30,0.08)]"
        >
          <span>{toast.message}</span>
          {toast.undoable && store.historyPast.length > 0 && (
            <button
              type="button"
              onClick={() => {
                store.undo();
                setToast({ message: '已撤销' });
              }}
              className="font-medium text-[var(--accent)] hover:underline"
            >
              撤销
            </button>
          )}
        </div>
      )}
    </div>
  );
}
