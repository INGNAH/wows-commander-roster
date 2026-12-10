import { Archive, Redo2, Undo2 } from 'lucide-react';
import type { AppView } from '@/types/domain';
import { Segmented } from './primitives/Segmented';

export interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onOpenDataCenter: () => void;
  totalShips: number;
  totalCaptains: number;
  assignedShips: number;
  issueCount: number;
  activeScenarioName: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onExitScenario?: () => void;
}

const NAV_OPTIONS: Array<{ value: AppView; label: string }> = [
  { value: 'overview', label: '总览' },
  { value: 'workbench', label: '分配台' },
  { value: 'simulator', label: '舰长加点' },
  { value: 'planner', label: '洗点规划' },
];

export function TopBar({
  activeView,
  onChangeView,
  onOpenDataCenter,
  totalShips,
  totalCaptains,
  assignedShips,
  activeScenarioName,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onExitScenario,
}: TopBarProps) {
  const pct = totalShips > 0 ? Math.round((assignedShips / totalShips) * 100) : 0;

  return (
    <header className="glass-panel-strong sticky top-0 z-30 grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-4 border-x-0 border-t-0 px-5 md:px-8">
      {/* Left: Brand */}
      <div className="flex min-w-0 items-baseline gap-3 justify-self-start">
        <button
          type="button"
          onClick={() => onChangeView('overview')}
          className="font-brand cursor-pointer text-[22px] tracking-[0.18em] text-slate-900 transition-opacity hover:opacity-75"
        >
          PORTALIS
        </button>
        <span className="font-mono-tech hidden text-[10px] tracking-[0.22em] text-slate-400 uppercase lg:inline">
          COMMANDER ROSTER
        </span>
      </div>

      {/* Center: Always dead-center, zero layout shift across views */}
      <div className="justify-self-center">
        <Segmented<AppView>
          ariaLabel="主导航"
          equalWidth
          value={activeView}
          options={NAV_OPTIONS}
          onChange={onChangeView}
        />
      </div>

      {/* Right: Consistent status & backup */}
      <div className="flex items-center justify-end gap-2 justify-self-end">
        {activeScenarioName !== null ? (
          <div className="hidden items-center gap-2 rounded-full border border-amber-700/20 bg-amber-500/[0.08] px-3 py-1 text-[11px] text-amber-900 xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-700" />
            <span className="max-w-[140px] truncate font-medium">
              草稿 · {activeScenarioName}
            </span>
            {onExitScenario && (
              <button
                type="button"
                onClick={onExitScenario}
                className="cursor-pointer text-amber-800 underline decoration-amber-800/40 underline-offset-2 hover:text-amber-950"
              >
                返回现役
              </button>
            )}
          </div>
        ) : (
          <div className="font-mono-tech hidden items-center gap-2 text-[11px] text-slate-400 xl:flex">
            <span>
              在港 <span className="text-slate-600">{totalShips}</span>
            </span>
            <span>·</span>
            <span>
              舰长 <span className="text-slate-600">{totalCaptains}</span>
            </span>
            <span>·</span>
            <span>
              已配 <span className="text-slate-600">{assignedShips}</span> ({pct}%)
            </span>
          </div>
        )}

        <div className="flex items-center gap-0.5 pl-1">
          <button
            type="button"
            title="撤销 (Ctrl+Z)"
            aria-label="撤销"
            disabled={!canUndo}
            onClick={onUndo}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Undo2 size={15} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            title="重做 (Ctrl+Y)"
            aria-label="重做"
            disabled={!canRedo}
            onClick={onRedo}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Redo2 size={15} strokeWidth={1.7} />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenDataCenter}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-white/75 px-3 text-[12px] text-slate-700 transition-colors hover:border-[var(--glass-border-strong)] hover:bg-white hover:text-slate-900"
        >
          <Archive size={13} strokeWidth={1.7} className="text-slate-500" />
          <span>备份</span>
        </button>
      </div>
    </header>
  );
}
