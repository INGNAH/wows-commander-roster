import { cleanCaptainName } from '@/components/CaptainMark';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LockKeyhole, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  ROMAN_TIERS,
  ROSTER_TIERS,
  SHIP_CATEGORIES,
  SHIP_CLASSES,
  SHIP_NATIONS,
} from '@shared/constants';
import type { ShipCategory, ShipClass, ShipNation } from '@shared/types';
import type { Captain, RosterShip } from '@/types/domain';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { validateRoster } from '@/engine/validator';
import { ShipClassIcon } from '@/components/ShipClassIcon';
import { Segmented } from '@/components/primitives/Segmented';
import { SelectPill } from '@/components/primitives/SelectPill';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';
import { CaptainPoolPane, skills } from '@/components/workbench/CaptainPoolPane';
import { ShipListPane } from '@/components/workbench/ShipListPane';
import { ShipDetailDrawer } from '@/components/workbench/ShipDetailDrawer';
import { CaptainFormModal } from '@/components/workbench/CaptainFormModal';
import { RANK_META } from '@/components/UI';

export interface WorkbenchPageProps {
  nation: ShipNation;
  onChangeNation: (nation: ShipNation) => void;
  highlightShipId?: string | null;
  highlightCaptainId?: string | null;
  onOpenSimulator: (captainId: string, shipClass: ShipClass) => void;
  onToast: (message: string, opts?: { undoable?: boolean }) => void;
}

type ClassFilter = 'all' | ShipClass;
type StatusFilter = 'all' | 'unassigned' | 'assigned' | 'issues';

export function WorkbenchPage(props: WorkbenchPageProps) {
  const scenarioId = useRosterStore((s) => s.activeScenarioId);
  return (
    <WorkbenchInner
      key={`${props.nation}:${scenarioId}:${props.highlightCaptainId ?? ''}`}
      {...props}
    />
  );
}

function WorkbenchInner({
  nation,
  onChangeNation,
  highlightShipId,
  highlightCaptainId,
  onOpenSimulator,
  onToast,
}: WorkbenchPageProps) {
  const store = useRosterStore();
  const { captains, ships } = getActiveRoster(store);

  const allShips = useMemo(() => Object.values(ships), [ships]);
  const nationShips = useMemo(
    () =>
      allShips
        .filter((s) => s.nation === nation)
        .sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name, 'zh-Hans-CN')),
    [allShips, nation],
  );
  const nationCaptains = useMemo(
    () => Object.values(captains).filter((c) => c.nations.includes(nation)),
    [captains, nation],
  );

  // Filters
  const [classFilter, setClassFilter] = useState<ClassFilter>('all');
  const [tierFilter, setTierFilter] = useState<number | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<ShipCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [onlyFocusedCaptain, setOnlyFocusedCaptain] = useState(false);
  const [query, setQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  // Focused captain (default to highlighted or first legendary/top captain if available)
  const [focusedCaptainId, setFocusedCaptainId] = useState<string | null>(() => {
    if (highlightCaptainId && captains[highlightCaptainId]?.nations.includes(nation)) {
      return highlightCaptainId;
    }
    return null;
  });

  // Multi-select state (active when focusedCaptainId === null)
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [detailShipId, setDetailShipId] = useState<string | null>(null);
  const [captainModal, setCaptainModal] = useState<{ open: boolean; captainId?: string }>({
    open: false,
  });

  // Silver ship rebind confirmation state
  const [pendingSilverRebind, setPendingSilverRebind] = useState<{
    shipIds: string[];
    captain: Captain;
    targetSilver: RosterShip;
    previousNames: string[];
    oldSilverShips: RosterShip[];
  } | null>(null);

  useEffect(() => {
    if (!filterOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node)
      ) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [filterOpen]);

  useEffect(() => {
    const targetDomId = highlightShipId
      ? `ship-${highlightShipId}`
      : highlightCaptainId
        ? `captain-${highlightCaptainId}`
        : null;
    if (targetDomId) {
      window.setTimeout(() => {
        document.getElementById(targetDomId)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 100);
    }
  }, [highlightShipId, highlightCaptainId]);

  const issues = useMemo(
    () => validateRoster(captains, ships, skills),
    [captains, ships],
  );

  const focusedCaptain =
    focusedCaptainId && captains[focusedCaptainId]?.nations.includes(nation)
      ? captains[focusedCaptainId]
      : null;

  const activeClass: ShipClass = classFilter === 'all' ? 'Battleship' : classFilter;

  const visibleShips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nationShips.filter((s) => {
      if (classFilter !== 'all' && s.type !== classFilter) return false;
      if (tierFilter !== 'all' && s.tier !== tierFilter) return false;
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (onlyUnassigned && s.assignedCaptainId !== null) return false;
      if (
        onlyFocusedCaptain &&
        focusedCaptain &&
        s.assignedCaptainId !== focusedCaptain.id
      ) {
        return false;
      }
      if (statusFilter === 'unassigned' && s.assignedCaptainId !== null) return false;
      if (statusFilter === 'assigned' && s.assignedCaptainId === null) return false;
      if (statusFilter === 'issues') {
        const hit = issues.some(
          (i) =>
            i.shipId === s.id ||
            (i.captainId === s.assignedCaptainId &&
              (!i.shipClass || i.shipClass === s.type)),
        );
        if (!hit) return false;
      }
      if (q) {
        const cap = s.assignedCaptainId ? captains[s.assignedCaptainId] : null;
        const build = cap?.builds[s.type];
        const haystack = [
          s.name,
          s.desiredBuildTag,
          s.note,
          cap?.name,
          build?.label,
          build?.note,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    nationShips,
    classFilter,
    tierFilter,
    categoryFilter,
    onlyUnassigned,
    onlyFocusedCaptain,
    focusedCaptain,
    statusFilter,
    query,
    issues,
    captains,
  ]);

  const unassignedInNation = useMemo(
    () => nationShips.filter((s) => s.assignedCaptainId === null).length,
    [nationShips],
  );

  const activeFilterCount =
    Number(tierFilter !== 'all') +
    Number(categoryFilter !== 'all') +
    Number(statusFilter !== 'all');

  const commitAssignWithSilver = (
    shipIds: string[],
    captain: Captain,
    oldSilverShips: RosterShip[],
  ) => {
    const nextShips = { ...ships };
    for (const old of oldSilverShips) {
      nextShips[old.id] = { ...old, assignedCaptainId: null };
    }
    for (const id of shipIds) {
      if (nextShips[id]) {
        nextShips[id] = { ...nextShips[id], assignedCaptainId: captain.id };
      }
    }
    store.replaceActiveRoster(
      {
        ...captains,
        [captain.id]: { ...captain, rawBoundShipText: undefined },
      },
      nextShips,
    );
    onToast(`已将 ${shipIds.length} 艘战舰指派给 ${captain.name}`, { undoable: true });
  };

  const requestAssignShips = (shipIds: string[], captain: Captain) => {
    const targets = [...new Set(shipIds)]
      .map((id) => ships[id])
      .filter((s): s is RosterShip => !!s && s.nation === nation && captain.nations.includes(s.nation));
    if (targets.length === 0) return;

    const silverTargets = targets.filter((s) => s.category === 'silver');
    if (silverTargets.length > 1) {
      onToast('每名舰长只能绑定 1 艘银币船，请单选银币船指派');
      return;
    }

    const targetSilver = silverTargets[0];
    if (targetSilver) {
      const oldSilvers = allShips.filter(
        (s) =>
          s.category === 'silver' &&
          s.id !== targetSilver.id &&
          (s.assignedCaptainId === captain.id || s.id === captain.boundSilverShipId),
      );
      const prevNames = oldSilvers.map((s) => s.name);
      if (oldSilvers.length === 0 && !captain.boundSilverShipId && captain.rawBoundShipText) {
        prevNames.push(captain.rawBoundShipText);
      }
      if (prevNames.length > 0) {
        setPendingSilverRebind({
          shipIds: targets.map((s) => s.id),
          captain,
          targetSilver,
          previousNames: prevNames,
          oldSilverShips: oldSilvers,
        });
        return;
      }
      commitAssignWithSilver(targets.map((s) => s.id), captain, []);
      return;
    }

    // Check if transferring a single ship from another captain for informative toast
    if (targets.length === 1 && targets[0].assignedCaptainId && targets[0].assignedCaptainId !== captain.id) {
      const prevCap = captains[targets[0].assignedCaptainId];
      store.assignShipsToCaptain([targets[0].id], captain.id);
      onToast(
        `「${targets[0].name}」已从 ${prevCap?.name ?? '原舰长'} 转派给 ${captain.name}`,
        { undoable: true },
      );
      return;
    }

    store.assignShipsToCaptain(
      targets.map((s) => s.id),
      captain.id,
    );
    onToast(`已将 ${targets.length} 艘战舰指派给 ${captain.name}`, { undoable: true });
  };

  const handleToggleAssignForFocused = (ship: RosterShip) => {
    if (!focusedCaptain) return;
    if (ship.assignedCaptainId === focusedCaptain.id) {
      store.assignShipsToCaptain([ship.id], null);
      onToast(`已将「${ship.name}」移出 ${focusedCaptain.name}`, { undoable: true });
    } else {
      requestAssignShips([ship.id], focusedCaptain);
    }
  };

  const nationOptions = useMemo(
    () =>
      SHIP_NATIONS.map((n) => {
        const un = allShips.filter(
          (s) => s.nation === n.id && s.assignedCaptainId === null,
        ).length;
        return {
          value: n.id,
          label: n.label,
          meta: un > 0 ? `未配 ${un}` : '已齐备',
        };
      }),
    [allShips],
  );

  const classOptions = useMemo(
    () => [
      { value: 'all' as ClassFilter, label: '全部' },
      ...SHIP_CLASSES.map((c) => ({
        value: c.id as ClassFilter,
        label: c.shortLabel,
        icon: <ShipClassIcon type={c.id} size={13} />,
      })),
    ],
    [],
  );

  const validCheckedIds = useMemo(
    () => checkedIds.filter((id) => visibleShips.some((s) => s.id === id)),
    [checkedIds, visibleShips],
  );

  const assignTargetOptions = useMemo(
    () =>
      nationCaptains.map((c) => ({
        value: c.id,
        label: cleanCaptainName(c.name),
        meta: c.level !== null ? `Lv.${c.level}` : '未定级',
        badgeColor: RANK_META[c.rank].color,
      })),
    [nationCaptains],
  );

  const detailShip = detailShipId ? ships[detailShipId] ?? null : null;

  return (
    <div className="mx-auto flex h-[calc(100vh-88px)] min-h-[580px] max-w-[1440px] flex-col gap-3">
      {/* Single-Row Control Bar (flat, no redundant outer glass capsule) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-1 py-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <SelectPill
            ariaLabel="切换系别"
            prefixLabel="系别"
            value={nation}
            options={nationOptions}
            onChange={(nextNation) => {
              onChangeNation(nextNation);
              setCheckedIds([]);
            }}
          />

          <Segmented<ClassFilter>
            ariaLabel="舰种筛选"
            size="sm"
            value={classFilter}
            options={classOptions}
            onChange={setClassFilter}
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Collapsible Filter Popover */}
          <div ref={filterPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((v) => !v)}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] ring-1 transition-colors ${
                activeFilterCount > 0 || filterOpen
                  ? 'is-selected font-medium'
                  : 'bg-white/70 text-slate-600 ring-[var(--glass-border)] hover:bg-white hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal size={12} />
              <span>筛选</span>
              {activeFilterCount > 0 && (
                <span className="font-mono-tech text-[11px] text-slate-900">
                  · {activeFilterCount}
                </span>
              )}
            </button>

            {filterOpen && (
              <div className="glass-panel-strong absolute right-0 top-[calc(100%+8px)] z-40 w-80 space-y-4 rounded-2xl p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                    FILTER · 高级筛选
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTierFilter('all');
                        setCategoryFilter('all');
                        setStatusFilter('all');
                      }}
                      className="cursor-pointer text-[11px] text-slate-900 hover:text-slate-900"
                    >
                      重置
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-slate-500">等级</span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setTierFilter('all')}
                      className={`h-7 cursor-pointer rounded-full px-2.5 text-[11px] ${
                        tierFilter === 'all'
                          ? 'is-selected font-medium'
                          : 'bg-white/60 text-slate-500 ring-1 ring-[var(--glass-border)]'
                      }`}
                    >
                      全部
                    </button>
                    {ROSTER_TIERS.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTierFilter(t)}
                        className={`font-mono-tech h-7 cursor-pointer rounded-full px-2.5 text-[11px] ${
                          tierFilter === t
                            ? 'is-selected font-medium'
                            : 'bg-white/60 text-slate-500 ring-1 ring-[var(--glass-border)]'
                        }`}
                      >
                        {ROMAN_TIERS[t]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-slate-500">战舰属性</span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      className={`h-7 cursor-pointer rounded-full px-2.5 text-[11px] ${
                        categoryFilter === 'all'
                          ? 'is-selected font-medium'
                          : 'bg-white/60 text-slate-500 ring-1 ring-[var(--glass-border)]'
                      }`}
                    >
                      全部
                    </button>
                    {SHIP_CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategoryFilter(c.id)}
                        className={`h-7 cursor-pointer rounded-full px-2.5 text-[11px] ${
                          categoryFilter === c.id
                            ? 'is-selected font-medium'
                            : 'bg-white/60 text-slate-500 ring-1 ring-[var(--glass-border)]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-slate-500">分配状态</span>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ['all', '全部'],
                        ['unassigned', '未分配'],
                        ['assigned', '已分配'],
                        ['issues', '有告警'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setStatusFilter(val)}
                        className={`h-7 cursor-pointer rounded-full px-2.5 text-[11px] ${
                          statusFilter === val
                            ? 'is-selected font-medium'
                            : 'bg-white/60 text-slate-500 ring-1 ring-[var(--glass-border)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Inline Search */}
          <div className="relative w-44 sm:w-56">
            <Search
              size={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              aria-label="搜索战舰或舰长"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜舰名、舰长或备注…"
              className="h-8 w-full rounded-full bg-white/75 pl-8 pr-7 text-[12px] text-slate-800 ring-1 ring-[var(--glass-border)] outline-none placeholder:text-slate-400 focus:bg-white focus:ring-[var(--glass-border-strong)]"
            />
            {query && (
              <button
                type="button"
                aria-label="清空"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main 2-Pane Split: Left 4 cols Captains, Right 8 cols Compact Ship Table */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex min-h-0 flex-col lg:col-span-4">
          <CaptainPoolPane
            captains={nationCaptains}
            ships={nationShips}
            activeClass={activeClass}
            focusedCaptainId={focusedCaptain?.id ?? null}
            unassignedCount={unassignedInNation}
            highlightCaptainId={highlightCaptainId}
            onFocusCaptain={(cid) => {
              setFocusedCaptainId(cid);
              setCheckedIds([]);
              if (cid === null) setOnlyFocusedCaptain(false);
            }}
            onEditCaptain={(cid) => setCaptainModal({ open: true, captainId: cid })}
            onOpenBuild={onOpenSimulator}
            onDropShips={(shipIds, cap) => {
              requestAssignShips(shipIds, cap);
              setCheckedIds([]);
            }}
          />
        </div>

        <div className="flex min-h-0 flex-col lg:col-span-8">
          <ShipListPane
            ships={visibleShips}
            captains={captains}
            focusedCaptain={focusedCaptain}
            activeClass={activeClass}
            checkedIds={validCheckedIds}
            highlightShipId={highlightShipId}
            onlyUnassigned={onlyUnassigned}
            onlyFocusedCaptain={onlyFocusedCaptain}
            onToggleOnlyUnassigned={setOnlyUnassigned}
            onToggleOnlyFocusedCaptain={setOnlyFocusedCaptain}
            onToggleCheck={(sid) =>
              setCheckedIds((prev) =>
                prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid],
              )
            }
            onToggleAssignForFocused={handleToggleAssignForFocused}
            onOpenDetail={setDetailShipId}
            onOpenBuild={onOpenSimulator}
          />
        </div>
      </div>

      {/* Floating Action Bar — Only appears when multi-selecting ships in non-focused mode */}
      <AnimatePresence>
        {!focusedCaptain && validCheckedIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="glass-panel-strong fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2"
          >
            <span className="font-mono-tech text-[12px] font-medium text-slate-900">
              已选 {validCheckedIds.length} 艘
            </span>
            <span className="h-3.5 w-px bg-slate-900/10" />

            <SelectPill
              ariaLabel="指派给舰长"
              value=""
              placeholder="指派给舰长…"
              options={assignTargetOptions}
              menuClassName="bottom-[calc(100%+8px)] top-auto"
              onChange={(cid) => {
                const cap = captains[cid];
                if (cap) {
                  requestAssignShips(validCheckedIds, cap);
                  setCheckedIds([]);
                }
              }}
            />

            <button
              type="button"
              onClick={() => {
                store.batchUpdateShips(validCheckedIds, { lockedAssignment: true });
                onToast(`已锁定 ${validCheckedIds.length} 艘战舰`, { undoable: true });
                setCheckedIds([]);
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/75 px-3 text-[12px] text-slate-700 ring-1 ring-[var(--glass-border)] hover:bg-white"
            >
              <LockKeyhole size={12} />
              <span>锁定</span>
            </button>

            <button
              type="button"
              onClick={() => {
                store.assignShipsToCaptain(validCheckedIds, null);
                onToast(`已清除 ${validCheckedIds.length} 艘战舰分配`, { undoable: true });
                setCheckedIds([]);
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/75 px-3 text-[12px] text-slate-700 ring-1 ring-[var(--glass-border)] hover:bg-white hover:text-red-600"
            >
              <Trash2 size={12} />
              <span>清除分配</span>
            </button>

            <button
              type="button"
              aria-label="取消选择"
              onClick={() => setCheckedIds([])}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-900/[0.05] hover:text-slate-800"
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ship Detail Drawer */}
      <ShipDetailDrawer
        ship={detailShip}
        captain={detailShip?.assignedCaptainId ? captains[detailShip.assignedCaptainId] : undefined}
        onClose={() => setDetailShipId(null)}
        onSave={(patch) => {
          if (detailShip) {
            store.updateShip(detailShip.id, patch);
            onToast(`已更新「${detailShip.name}」信息`);
          }
        }}
        onOpenBuild={(cid, cls) => {
          setDetailShipId(null);
          onOpenSimulator(cid, cls);
        }}
      />

      {/* Captain Add/Edit Modal */}
      {captainModal.open && (
        <CaptainFormModal
          nation={nation}
          captain={captainModal.captainId ? captains[captainModal.captainId] : undefined}
          onClose={() => setCaptainModal({ open: false })}
          onSave={(cap) => {
            store.upsertCaptain(cap);
            setFocusedCaptainId(cap.id);
            onToast(`已保存舰长「${cap.name}」`);
          }}
          onDelete={(cid) => {
            const name = captains[cid]?.name ?? '';
            store.deleteCaptain(cid);
            if (focusedCaptainId === cid) setFocusedCaptainId(null);
            onToast(`已删除舰长「${name}」`, { undoable: true });
          }}
        />
      )}

      {/* Silver Ship Rebind Confirm Dialog */}
      <ConfirmDialog
        open={pendingSilverRebind !== null}
        title={`换绑银币船至「${pendingSilverRebind?.targetSilver.name ?? ''}」？`}
        description={`「${pendingSilverRebind?.captain.name ?? ''}」当前已绑定银币船「${pendingSilverRebind?.previousNames.join('、') ?? ''}」。每名舰长只能绑定 1 艘银币船，确认后原银币船将自动解绑（可按 Ctrl+Z 一步撤销）。`}
        confirmLabel="确认换绑"
        onCancel={() => setPendingSilverRebind(null)}
        onConfirm={() => {
          if (pendingSilverRebind) {
            commitAssignWithSilver(
              pendingSilverRebind.shipIds,
              pendingSilverRebind.captain,
              pendingSilverRebind.oldSilverShips,
            );
            setPendingSilverRebind(null);
            setCheckedIds([]);
          }
        }}
      />
    </div>
  );
}
