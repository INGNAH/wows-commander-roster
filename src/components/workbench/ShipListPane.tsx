import { useState } from 'react';
import { ChevronDown, LockKeyhole } from 'lucide-react';
import { ROMAN_TIERS, SHIP_CATEGORIES, SHIP_CLASSES } from '@shared/constants';
import type { ShipClass } from '@shared/types';
import type { Captain, RosterShip } from '@/types/domain';
import { ShipClassIcon } from '@/components/ShipClassIcon';
import { CaptainMark, cleanCaptainName } from '@/components/CaptainMark';
import { Checkbox } from '@/components/primitives/Checkbox';
import { BuildTag } from '@/components/primitives/BuildTag';
import { calculateBuildPoints } from '@/engine/skillSimulator';
import { dragType, skills } from './CaptainPoolPane';

interface ShipListPaneProps {
  ships: RosterShip[];
  captains: Record<string, Captain>;
  focusedCaptain: Captain | null;
  activeClass: ShipClass;
  checkedIds: string[];
  highlightShipId?: string | null;
  onlyUnassigned: boolean;
  onlyFocusedCaptain: boolean;
  onToggleOnlyUnassigned: (val: boolean) => void;
  onToggleOnlyFocusedCaptain: (val: boolean) => void;
  onToggleCheck: (shipId: string) => void;
  onToggleAssignForFocused: (ship: RosterShip) => void;
  onOpenDetail: (shipId: string) => void;
  onOpenBuild: (captainId: string, shipClass: ShipClass) => void;
}

const CAT_STYLE = Object.fromEntries(
  SHIP_CATEGORIES.map((c) => [c.id, { label: c.shortLabel, color: c.color }]),
) as Record<RosterShip['category'], { label: string; color: string }>;

const SHIP_ROW_GRID =
  'grid grid-cols-[24px_38px_148px_minmax(0,1fr)_52px_184px] items-center gap-x-4 px-5';

export function ShipListPane({
  ships,
  captains,
  focusedCaptain,
  activeClass,
  checkedIds,
  highlightShipId,
  onlyUnassigned,
  onlyFocusedCaptain,
  onToggleOnlyUnassigned,
  onToggleOnlyFocusedCaptain,
  onToggleCheck,
  onToggleAssignForFocused,
  onOpenDetail,
  onOpenBuild,
}: ShipListPaneProps) {
  const [collapsed, setCollapsed] = useState<Partial<Record<ShipClass, boolean>>>({});

  const toggleGroup = (cls: ShipClass) =>
    setCollapsed((prev) => ({ ...prev, [cls]: !prev[cls] }));

  const focusedAssignedCount = focusedCaptain
    ? ships.filter((s) => s.assignedCaptainId === focusedCaptain.id).length
    : 0;

  const focusedBuild = focusedCaptain?.builds[activeClass];
  const focusedPts = focusedBuild
    ? calculateBuildPoints(focusedBuild.skillIds, skills)
    : 0;

  // Pin the focused captain's bound in-port silver ship to the very top (if present)
  const pinnedSilverShip = focusedCaptain
    ? ships.find(
        (s) =>
          s.category === 'silver' && s.assignedCaptainId === focusedCaptain.id,
      ) ?? null
    : null;

  const renderShipRow = (ship: RosterShip) => {
    const owner = ship.assignedCaptainId
      ? captains[ship.assignedCaptainId]
      : undefined;
    const ownerBuild = owner?.builds[ship.type];
    const isOwnedByFocused =
      !!focusedCaptain && ship.assignedCaptainId === focusedCaptain.id;
    const isChecked = focusedCaptain
      ? isOwnedByFocused
      : checkedIds.includes(ship.id);
    const isHighlighted = highlightShipId === ship.id;
    const cat = CAT_STYLE[ship.category];
    const hasOwnerMark =
      owner &&
      (owner.rank === 'legendary' ||
        owner.rank === 'seasoned' ||
        !!owner.favorite);

    return (
      <div
        key={ship.id}
        id={`ship-${ship.id}`}
        draggable={!focusedCaptain}
        onDragStart={(e) => {
          if (focusedCaptain) return;
          e.dataTransfer.effectAllowed = 'copy';
          const payload = checkedIds.includes(ship.id) ? checkedIds : [ship.id];
          e.dataTransfer.setData(dragType, JSON.stringify(payload));
        }}
        onClick={() => onOpenDetail(ship.id)}
        className={`group h-10 cursor-pointer text-[13px] transition-colors duration-100 ${SHIP_ROW_GRID} ${
          isOwnedByFocused
            ? 'bg-slate-900/[0.048]'
            : isChecked || isHighlighted
              ? 'bg-slate-900/[0.035]'
              : 'hover:bg-slate-900/[0.024]'
        }`}
      >
        <div
          className={`flex items-center transition-opacity ${
            isChecked || focusedCaptain
              ? 'opacity-100'
              : 'opacity-45 group-hover:opacity-100'
          }`}
        >
          <Checkbox
            checked={isChecked}
            ariaLabel={
              focusedCaptain
                ? `${isOwnedByFocused ? '取消指派' : '指派'}${ship.name}`
                : `选择${ship.name}`
            }
            onChange={() => {
              if (focusedCaptain) {
                onToggleAssignForFocused(ship);
              } else {
                onToggleCheck(ship.id);
              }
            }}
          />
        </div>

        <span
          title={
            ship.tier === 11
              ? '超级战舰 (XI 级)'
              : `${ROMAN_TIERS[ship.tier]} 级`
          }
          className="font-mono-tech text-[11px] text-slate-400"
        >
          {ROMAN_TIERS[ship.tier]}
        </span>

        <span className="truncate font-medium text-slate-900">
          {ship.name}
        </span>

        <div
          className="min-w-0 truncate text-[12px] text-slate-500"
          title={
            [ownerBuild?.label, ownerBuild?.note, ship.desiredBuildTag]
              .filter(Boolean)
              .join(' · ') || undefined
          }
        >
          {ownerBuild?.label || ownerBuild?.note ? (
            <>
              {ownerBuild.label && (
                <span className="mr-2 font-medium text-slate-700">
                  {ownerBuild.label}
                </span>
              )}
              {ownerBuild.note && (
                <span className="text-slate-400">{ownerBuild.note}</span>
              )}
            </>
          ) : ship.desiredBuildTag ? (
            <span className="text-slate-400">期望 · {ship.desiredBuildTag}</span>
          ) : (
            <span className="text-slate-300">—</span>
          )}
        </div>

        <span
          className="text-[12px]"
          style={{
            color:
              ship.category === 'special'
                ? '#7E5A22'
                : ship.category === 'premium'
                  ? '#B48A3E'
                  : '#94a3b8',
          }}
        >
          {cat.label}
        </span>

        <div className="flex min-w-0 items-center justify-between gap-1.5 text-[12px]">
          {owner ? (
            <span
              className={`flex min-w-0 items-center gap-1.5 ${
                isOwnedByFocused ? 'font-medium text-slate-900' : 'text-slate-600'
              }`}
            >
              <span className="flex w-4 shrink-0 items-center justify-center">
                {hasOwnerMark && (
                  <CaptainMark
                    rank={owner.rank}
                    favorite={owner.favorite}
                    size={12}
                  />
                )}
              </span>
              <span className="truncate">{cleanCaptainName(owner.name)}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-slate-300">
              <span className="w-4 shrink-0" />
              <span>未分配</span>
            </span>
          )}

          {ship.lockedAssignment && (
            <LockKeyhole
              size={12}
              className="shrink-0 text-slate-400"
              aria-label="已锁定"
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="glass-panel flex min-h-0 flex-col overflow-hidden rounded-[26px]">
      <div className="shrink-0 space-y-2.5 border-b border-[var(--glass-border)] px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {focusedCaptain ? (
              <>
                <CaptainMark
                  rank={focusedCaptain.rank}
                  favorite={focusedCaptain.favorite}
                  size={13}
                />
                <h2 className="font-editorial truncate text-[17px] text-slate-900">
                  为 {cleanCaptainName(focusedCaptain.name)} 分配
                </h2>
                <span className="font-mono-tech shrink-0 text-[11px] text-slate-500">
                  已管 {focusedAssignedCount} / {ships.length}
                </span>
              </>
            ) : (
              <>
                <h2 className="font-editorial text-[17px] text-slate-900">
                  在港战舰
                </h2>
                <span className="font-mono-tech text-[11px] text-slate-400">
                  {ships.length} 艘
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3.5">
            <Checkbox
              checked={onlyUnassigned}
              onChange={(val) => {
                onToggleOnlyUnassigned(val);
                if (val) onToggleOnlyFocusedCaptain(false);
              }}
              label="仅看未分配"
            />
            {focusedCaptain && (
              <Checkbox
                checked={onlyFocusedCaptain}
                onChange={(val) => {
                  onToggleOnlyFocusedCaptain(val);
                  if (val) onToggleOnlyUnassigned(false);
                }}
                label="仅看此舰长"
              />
            )}
          </div>
        </div>

        {focusedCaptain && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/[0.03] px-3.5 py-2">
            <div className="min-w-0 flex-1">
              <BuildTag
                label={focusedBuild?.label}
                note={focusedBuild?.note}
                points={focusedPts > 0 ? focusedPts : undefined}
                maxPoints={focusedPts > 0 ? (focusedCaptain.level ?? 21) : undefined}
                size="md"
              />
            </div>
            <button
              type="button"
              onClick={() => onOpenBuild(focusedCaptain.id, activeClass)}
              className="shrink-0 cursor-pointer text-[11px] text-slate-500 transition-colors hover:text-slate-900"
            >
              配置加点与备注 →
            </button>
          </div>
        )}
      </div>

      <div
        className={`font-mono-tech shrink-0 border-b border-[var(--glass-border)] py-2 text-[10px] tracking-[0.16em] text-slate-400 uppercase ${SHIP_ROW_GRID}`}
      >
        <span />
        <span>等级</span>
        <span>战舰</span>
        <span>流派与备注</span>
        <span>属性</span>
        <span>指派舰长</span>
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {pinnedSilverShip && (
          <div>
            <div className="sticky top-0 z-10 flex h-8 items-center justify-between border-b border-[var(--glass-border)] bg-[#f4f6fa]/95 px-5 backdrop-blur-sm">
              <span className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                <ShipClassIcon
                  type={pinnedSilverShip.type}
                  size={14}
                  className="text-slate-800"
                />
                <span>绑定银币船</span>
              </span>
              <span className="font-mono-tech text-[10px] tracking-[0.14em] text-slate-400 uppercase">
                BOUND SILVER
              </span>
            </div>
            <div className="border-b border-[var(--glass-border)]">
              {renderShipRow(pinnedSilverShip)}
            </div>
          </div>
        )}

        {SHIP_CLASSES.map((cls) => {
          const group = ships.filter(
            (s) => s.type === cls.id && s.id !== pinnedSilverShip?.id,
          );
          if (group.length === 0) return null;
          const isCollapsed = !!collapsed[cls.id];
          const assignedInGroup = group.filter((s) => s.assignedCaptainId !== null).length;

          return (
            <div key={cls.id}>
              <button
                type="button"
                onClick={() => toggleGroup(cls.id)}
                className="sticky top-0 z-10 flex h-8 w-full cursor-pointer items-center justify-between border-b border-[var(--glass-border)] bg-[#f7f9fc]/95 px-5 text-left backdrop-blur-sm transition-colors hover:bg-white/95"
              >
                <span className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                  <ChevronDown
                    size={13}
                    className={`text-slate-400 transition-transform duration-150 ${
                      isCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                  <ShipClassIcon type={cls.id} size={14} className="text-slate-700" />
                  <span>{cls.label}</span>
                </span>
                <span className="font-mono-tech text-[11px] text-slate-400">
                  已配 {assignedInGroup} / {group.length}
                </span>
              </button>

              {!isCollapsed && (
                <div className="divide-y divide-[var(--glass-border)]">
                  {group.map((ship) => renderShipRow(ship))}
                </div>
              )}
            </div>
          );
        })}

        {ships.length === 0 && (
          <div className="flex h-48 flex-col items-center justify-center text-[13px] text-slate-400">
            没有符合当前筛选条件的战舰
          </div>
        )}
      </div>
    </section>
  );
}
