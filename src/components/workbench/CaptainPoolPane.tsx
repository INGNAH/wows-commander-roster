import { Plus } from 'lucide-react';
import type { ShipClass } from '@shared/types';
import type { Captain, RosterShip, SkillDataset } from '@/types/domain';
import rawSkills from '@/data/skills.zh-sg.json';
import { calculateBuildPoints } from '@/engine/skillSimulator';
import { CaptainMark, cleanCaptainName } from '@/components/CaptainMark';
import { BuildTag } from '@/components/primitives/BuildTag';

export const skills = rawSkills as unknown as SkillDataset;
export const dragType = 'application/x-portalis-ships';

interface CaptainPoolPaneProps {
  captains: Captain[];
  ships: RosterShip[];
  activeClass: ShipClass;
  focusedCaptainId: string | null;
  unassignedCount: number;
  highlightCaptainId?: string | null;
  onFocusCaptain: (captainId: string | null) => void;
  onEditCaptain: (captainId?: string) => void;
  onOpenBuild: (captainId: string, shipClass: ShipClass) => void;
  onDropShips: (shipIds: string[], captain: Captain) => void;
}

type DisplayGroup = 'legendary' | 'seasoned' | 'regular';

const GROUPS: Array<{ id: DisplayGroup; label: string }> = [
  { id: 'legendary', label: '传奇' },
  { id: 'seasoned', label: '老练' },
  { id: 'regular', label: '常规' },
];

export function CaptainPoolPane({
  captains,
  ships,
  activeClass,
  focusedCaptainId,
  unassignedCount,
  highlightCaptainId,
  onFocusCaptain,
  onEditCaptain,
  onOpenBuild,
  onDropShips,
}: CaptainPoolPaneProps) {
  const sorted = [...captains].sort(
    (a, b) =>
      Number(!!b.favorite) - Number(!!a.favorite) ||
      Number(!!b.pinned) - Number(!!a.pinned) ||
      (b.level ?? -1) - (a.level ?? -1) ||
      cleanCaptainName(a.name).localeCompare(cleanCaptainName(b.name), 'zh-Hans-CN'),
  );

  return (
    <aside className="glass-panel flex min-h-0 flex-col overflow-hidden rounded-[26px]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--glass-border)] px-5">
        <div className="flex items-baseline gap-2">
          <h2 className="font-editorial text-[17px] text-slate-900">同系舰长</h2>
          <span className="font-mono-tech text-[11px] text-slate-400">
            {captains.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onEditCaptain()}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--glass-border)] bg-white/80 px-2.5 text-[11px] text-slate-700 transition-colors hover:border-[var(--glass-border-strong)] hover:bg-white hover:text-slate-900"
        >
          <Plus size={12} />
          <span>新增</span>
        </button>
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {GROUPS.map((grp) => {
          const items = sorted.filter((c) =>
            grp.id === 'regular'
              ? c.rank === 'normal' || c.rank === 'collab'
              : c.rank === grp.id,
          );
          if (items.length === 0) return null;

          return (
            <div key={grp.id}>
              <div className="font-mono-tech sticky top-0 z-10 border-b border-[var(--glass-border)] bg-[#f7f9fc]/95 px-5 py-1.5 text-[10px] tracking-[0.18em] text-slate-400 backdrop-blur-sm">
                {grp.label} · {items.length}
              </div>

              <div className="divide-y divide-[var(--glass-border)]">
                {items.map((cap) => {
                  const isFocused = focusedCaptainId === cap.id;
                  const isHighlighted = highlightCaptainId === cap.id;
                  const build = cap.builds[activeClass];
                  const pts = calculateBuildPoints(build?.skillIds ?? [], skills);
                  const capShips = ships.filter((s) => s.assignedCaptainId === cap.id);
                  const boundShip = cap.boundSilverShipId
                    ? ships.find((s) => s.id === cap.boundSilverShipId)
                    : undefined;
                  const hasMark =
                    cap.rank === 'legendary' ||
                    cap.rank === 'seasoned' ||
                    !!cap.favorite;

                  return (
                    <div
                      key={cap.id}
                      id={`captain-${cap.id}`}
                      onClick={() => onFocusCaptain(isFocused ? null : cap.id)}
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes(dragType)) {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        try {
                          const raw = JSON.parse(e.dataTransfer.getData(dragType));
                          if (
                            Array.isArray(raw) &&
                            raw.every((x) => typeof x === 'string')
                          ) {
                            onDropShips(raw, cap);
                          }
                        } catch {
                          // ignore invalid drop payload
                        }
                      }}
                      className={`grid cursor-pointer grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 px-5 py-3 transition-colors duration-150 ${
                        isFocused
                          ? 'bg-slate-900/[0.055]'
                          : isHighlighted
                            ? 'bg-slate-900/[0.035]'
                            : 'hover:bg-slate-900/[0.025]'
                      }`}
                    >
                      <div className="flex items-center justify-center">
                        {hasMark && (
                          <CaptainMark
                            rank={cap.rank}
                            favorite={cap.favorite}
                            size={13}
                          />
                        )}
                      </div>

                      <div className="flex min-w-0 items-baseline gap-1.5">
                        <span className="truncate text-[13px] font-medium text-slate-900">
                          {cleanCaptainName(cap.name)}
                        </span>
                        {cap.nations.length > 1 && (
                          <span className="shrink-0 text-[10px] text-slate-400">
                            双系
                          </span>
                        )}
                      </div>

                      <span className="font-mono-tech text-right text-[11px] text-slate-500">
                        {cap.level !== null ? `Lv.${cap.level}` : 'Lv.—'}
                      </span>

                      <div className="col-start-2 flex min-w-0 items-center gap-2">
                        <BuildTag
                          label={build?.label}
                          note={build?.note}
                          points={pts > 0 ? pts : undefined}
                          maxPoints={pts > 0 ? (cap.level ?? 21) : undefined}
                          size="sm"
                        />
                        {(boundShip || cap.rawBoundShipText) && (
                          <span className="truncate text-[11px] text-slate-400">
                            绑 {boundShip ? boundShip.name : cap.rawBoundShipText}
                          </span>
                        )}
                      </div>

                      <div className="col-start-3 flex items-center justify-end gap-2.5 text-[11px] text-slate-400">
                        <span className="font-mono-tech">{capShips.length} 艘</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBuild(cap.id, activeClass);
                          }}
                          className="cursor-pointer transition-colors hover:text-slate-900"
                        >
                          加点
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditCaptain(cap.id);
                          }}
                          className="cursor-pointer transition-colors hover:text-slate-900"
                        >
                          编辑
                        </button>
                      </div>

                      {isFocused && build?.note && (
                        <p className="col-span-2 col-start-2 line-clamp-2 pt-0.5 text-[11px] leading-4 text-slate-500">
                          {build.note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {captains.length === 0 && (
          <p className="px-5 py-8 text-center text-[12px] text-slate-400">
            该系暂无舰长，点击右上角「新增」
          </p>
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--glass-border)] p-2.5">
        <button
          type="button"
          onClick={() => onFocusCaptain(null)}
          className={`flex w-full cursor-pointer items-center justify-between rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
            focusedCaptainId === null
              ? 'bg-slate-900/[0.06] font-medium text-slate-900'
              : 'text-slate-600 hover:bg-slate-900/[0.03]'
          }`}
        >
          <span className="text-[12px]">全部 / 待分配浏览</span>
          <span className="font-mono-tech text-[11px] text-slate-400">
            未配 {unassignedCount}
          </span>
        </button>
      </div>
    </aside>
  );
}
