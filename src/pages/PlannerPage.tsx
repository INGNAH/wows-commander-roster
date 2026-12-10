import { useMemo, useState } from 'react';
import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { ShipNation } from '@shared/types';
import type { OptimizerConfig, OptimizerResult } from '@/types/domain';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { runCaptainOptimizer } from '@/engine/optimizer';
import { computeRespecDiff } from '@/engine/respecDiff';
import { skills, specials } from '@/components/simulator/SkillTreeGrid';
import { PriorityQueuePanel } from '@/components/planner/PriorityQueuePanel';
import { RespecChecklistPanel } from '@/components/planner/RespecChecklistPanel';
import { SelectPill } from '@/components/primitives/SelectPill';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';

export interface PlannerPageProps {
  initialNation?: ShipNation;
  onToast: (message: string, opts?: { undoable?: boolean }) => void;
}

export function PlannerPage({ initialNation = 'usa', onToast }: PlannerPageProps) {
  const store = useRosterStore();
  const roster = getActiveRoster(store);
  const scenario =
    store.activeScenarioId !== 'live'
      ? store.scenarios[store.activeScenarioId]
      : undefined;

  const [results, setResults] = useState<
    Record<string, Pick<OptimizerResult, 'stats' | 'warnings'>>
  >({});
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [draftNameInput, setDraftNameInput] = useState('');
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const result = results[store.activeScenarioId];

  const report = useMemo(() => {
    if (!scenario) return null;
    const raw = computeRespecDiff(store.captains, store.ships, scenario, skills);
    const changedShips = raw.reassignShipActions;
    const touchedCaps = new Set(raw.allActions.map((a) => a.captainId));
    for (const a of changedShips) {
      const prior = a.shipId ? store.ships[a.shipId]?.assignedCaptainId : null;
      if (prior) touchedCaps.add(prior);
    }
    const touchedShips = new Set(changedShips.map((a) => a.shipId));
    for (const a of raw.respecBuildActions) {
      for (const ship of Object.values(scenario.ships)) {
        if (ship.type === a.shipClass && ship.assignedCaptainId === a.captainId) {
          touchedShips.add(ship.id);
        }
      }
    }
    raw.affectedCaptainCount = touchedCaps.size;
    raw.affectedShipCount = touchedShips.size;
    raw.reassignShipActions = changedShips.filter(
      (a) => a.shipId && scenario.ships[a.shipId]?.category !== 'silver',
    );
    raw.allActions = [
      ...raw.respecBuildActions,
      ...raw.rebindSilverActions,
      ...raw.reassignShipActions,
    ];
    for (const a of raw.allActions) {
      a.id +=
        '|' +
        JSON.stringify([
          a.summary,
          a.addedSkillIds?.slice().sort(),
          a.removedSkillIds?.slice().sort(),
        ]);
    }
    return raw;
  }, [scenario, store.captains, store.ships]);

  const handleCreateDraft = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const id = store.createScenario(clean);
    store.switchScenario(id);
    setCreatingDraft(false);
    setDraftNameInput('');
    onToast(`已创建洗点草稿「${clean}」`);
  };

  const handleRunOptimizer = (config: OptimizerConfig) => {
    let targetScenarioId = store.activeScenarioId;
    if (!scenario) {
      const autoName = `洗点方案 ${Object.keys(store.scenarios).length + 1}`;
      targetScenarioId = store.createScenario(autoName);
      store.switchScenario(targetScenarioId);
    }

    const current = getActiveRoster(useRosterStore.getState());
    const inputShips = structuredClone(current.ships);
    for (const ship of Object.values(inputShips)) {
      if (
        ship.category === 'silver' &&
        ship.assignedCaptainId &&
        config.respectLocks
      ) {
        ship.lockedAssignment = true;
      }
    }

    const outcome = runCaptainOptimizer(
      current.captains,
      inputShips,
      config,
      specials,
    );

    const silverOwners = new Set<string>();
    for (const ship of Object.values(outcome.ships)) {
      if (ship.category !== 'silver' || !ship.assignedCaptainId) continue;
      if (silverOwners.has(ship.assignedCaptainId)) {
        onToast('试算存在重复银币绑定，请保持「尊重锁定与银币绑定」开启后重试');
        return;
      }
      silverOwners.add(ship.assignedCaptainId);
    }
    for (const ship of Object.values(outcome.ships)) {
      ship.lockedAssignment = current.ships[ship.id]?.lockedAssignment;
    }

    store.replaceActiveRoster(outcome.captains, outcome.ships);
    setResults((prev) => ({
      ...prev,
      [targetScenarioId]: { stats: outcome.stats, warnings: outcome.warnings },
    }));
    onToast(
      `试算完成：新分配 ${outcome.stats.newlyAssignedCount} 艘，已写入草稿`,
      { undoable: true },
    );
  };

  const scenarioOptions = useMemo(
    () => [
      { value: 'live', label: '现役配置 (live)' },
      ...Object.values(store.scenarios).map((s) => ({
        value: s.id,
        label: s.name,
        meta: '草稿',
      })),
    ],
    [store.scenarios],
  );

  const hasDiff = !!report && report.allActions.length > 0;
  const activeStep = hasDiff ? 3 : result ? 2 : 1;

  return (
    <div className="mx-auto max-w-[1280px] space-y-4">
      {/* Compact Header Row + 3-Step Indicator (No bulky 130px Hero panel) */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="font-mono-tech text-[10px] tracking-[0.22em] text-slate-400 uppercase">
              RESPEC & SMART ALLOCATION
            </p>
            <h1 className="font-editorial text-[26px] leading-tight text-slate-900">
              洗点规划
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pl-2">
            <SelectPill
              ariaLabel="选择方案"
              prefixLabel="当前方案"
              value={store.activeScenarioId}
              options={scenarioOptions}
              onChange={(val) => store.switchScenario(val)}
            />

            {creatingDraft ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCreateDraft(draftNameInput);
                }}
                className="inline-flex items-center gap-1.5"
              >
                <input
                  autoFocus
                  type="text"
                  value={draftNameInput}
                  onChange={(e) => setDraftNameInput(e.target.value)}
                  placeholder="输入草稿名称…"
                  className="h-8 w-44 rounded-full bg-white/85 px-3 text-[12px] text-slate-900 ring-1 ring-[var(--glass-border-strong)] outline-none"
                />
                <button
                  type="submit"
                  className="h-8 cursor-pointer rounded-full bg-slate-900 px-3 text-[11px] text-white"
                >
                  创建
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingDraft(false);
                    setDraftNameInput('');
                  }}
                  className="h-8 cursor-pointer rounded-full px-2 text-[11px] text-slate-400 hover:text-slate-700"
                >
                  取消
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftNameInput(
                    `免费洗点方案 ${Object.keys(store.scenarios).length + 1}`,
                  );
                  setCreatingDraft(true);
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/70 px-3 text-[12px] text-slate-700 ring-1 ring-[var(--glass-border)] transition-colors hover:bg-white hover:text-slate-900"
              >
                <Plus size={13} />
                <span>新草稿</span>
              </button>
            )}

            {scenario && (
              <button
                type="button"
                title="删除当前草稿"
                aria-label="删除当前草稿"
                onClick={() => setConfirmDeleteOpen(true)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        {/* 1-2-3 Stepper */}
        <ol className="font-mono-tech flex items-center gap-2.5 text-[12px] text-slate-400">
          <li className={activeStep === 1 ? 'font-medium text-slate-900' : 'text-slate-600'}>
            ① 优先级
          </li>
          <span className="text-slate-300">—</span>
          <li className={activeStep === 2 ? 'font-medium text-slate-900' : activeStep > 2 ? 'text-slate-600' : ''}>
            ② 试算
          </li>
          <span className="text-slate-300">—</span>
          <li className={activeStep === 3 ? 'font-medium text-slate-900' : ''}>
            ③ 执行清单
          </li>
        </ol>
      </header>

      {/* 2-Column Clean Split: Equal height panels */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <PriorityQueuePanel
            key={store.activeScenarioId}
            captains={roster.captains}
            ships={roster.ships}
            initialNation={initialNation}
            onPinCaptain={(cid, pinned) => store.updateCaptain(cid, { pinned })}
            onRun={handleRunOptimizer}
          />
        </div>

        <section className="glass-panel flex h-full flex-col rounded-[28px] p-6 lg:col-span-7">
          {!result && !hasDiff ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-900/[0.04] text-slate-400">
                <Sparkles size={20} strokeWidth={1.5} />
              </div>
              <h2 className="font-editorial mt-4 text-[20px] text-slate-900">
                在安全草稿中预演舰长重排
              </h2>
              <p className="mt-2 max-w-md text-[12px] leading-6 text-slate-500">
                在左侧拖拽排序你希望优先使用的舰长，点击「试算智能分配」即可自动生成一份隔离草稿，并输出可逐条打勾的三阶段洗点执行清单（不会直接修改现役配置）。
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Hairline KPI Strip */}
              <div className="grid grid-cols-2 gap-4 border-b border-[var(--glass-border)] pb-5 sm:grid-cols-4 sm:divide-x sm:divide-[var(--glass-border)]">
                <div>
                  <p className="font-mono-tech text-[10px] tracking-[0.16em] text-slate-400 uppercase">
                    影响舰长
                  </p>
                  <p className="font-mono-tech mt-1 text-[24px] font-light text-slate-900">
                    {report?.affectedCaptainCount ?? 0}
                  </p>
                </div>
                <div className="sm:pl-4">
                  <p className="font-mono-tech text-[10px] tracking-[0.16em] text-slate-400 uppercase">
                    影响战舰
                  </p>
                  <p className="font-mono-tech mt-1 text-[24px] font-light text-slate-900">
                    {report?.affectedShipCount ?? 0}
                  </p>
                </div>
                <div className="sm:pl-4">
                  <p className="font-mono-tech text-[10px] tracking-[0.16em] text-slate-400 uppercase">
                    活跃舰长
                  </p>
                  <p className="font-mono-tech mt-1 text-[24px] font-light text-slate-900">
                    {result
                      ? `${result.stats.activeCaptainsBefore}→${result.stats.activeCaptainsAfter}`
                      : '—'}
                  </p>
                </div>
                <div className="sm:pl-4">
                  <p className="font-mono-tech text-[10px] tracking-[0.16em] text-slate-400 uppercase">
                    剩余未配
                  </p>
                  <p className="font-mono-tech mt-1 text-[24px] font-light text-slate-900">
                    {result ? result.stats.unassignedRemaining : '—'}
                  </p>
                </div>
              </div>

              {result && result.warnings.length > 0 && (
                <div className="space-y-1.5 rounded-2xl bg-amber-500/[0.07] px-4 py-3 text-[12px] text-amber-900 ring-1 ring-amber-600/20">
                  {result.warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              )}

              {report && hasDiff ? (
                <RespecChecklistPanel
                  report={report}
                  skills={skills}
                  scenarioCaptains={scenario?.captains ?? roster.captains}
                  completedIds={scenario?.completedActionIds ?? []}
                  onToggleCompleted={(actionId) => {
                    if (scenario) {
                      store.toggleActionCompleted(scenario.id, actionId);
                    }
                  }}
                  onToast={onToast}
                />
              ) : (
                <p className="py-8 text-center text-[13px] text-slate-400">
                  当前草稿与现役配置完全一致，暂无需要执行的洗点或调岗步骤。
                </p>
              )}

              {scenario && hasDiff && (
                <div className="flex items-center justify-end gap-3 border-t border-[var(--glass-border)] pt-4">
                  <button
                    type="button"
                    onClick={() => store.switchScenario('live')}
                    className="h-9 cursor-pointer rounded-full bg-white/70 px-4 text-[12px] text-slate-600 ring-1 ring-[var(--glass-border)] hover:bg-white"
                  >
                    暂存并返回现役
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmApplyOpen(true)}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 px-5 text-[12px] font-medium text-white transition-colors hover:bg-slate-800"
                  >
                    <Check size={14} />
                    <span>应用此方案至现役</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmApplyOpen}
        title={`将「${scenario?.name ?? ''}」应用为现役配置？`}
        description="现役舰长与战舰配置将更新为当前草稿内容（操作可随时通过 Ctrl+Z 一步撤销）。"
        confirmLabel="确认应用"
        onCancel={() => setConfirmApplyOpen(false)}
        onConfirm={() => {
          if (scenario) {
            store.applyScenarioToLive(scenario.id);
            onToast(`已将「${scenario.name}」应用为现役配置`, { undoable: true });
          }
          setConfirmApplyOpen(false);
        }}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`删除草稿「${scenario?.name ?? ''}」？`}
        description="删除后将切回现役配置（可通过 Ctrl+Z 撤销）。"
        confirmLabel="删除草稿"
        danger
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          if (scenario) {
            const name = scenario.name;
            store.deleteScenario(scenario.id);
            onToast(`已删除草稿「${name}」`, { undoable: true });
          }
          setConfirmDeleteOpen(false);
        }}
      />
    </div>
  );
}
