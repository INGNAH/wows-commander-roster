import { useEffect, useMemo, useRef, useState } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  GripVertical,
  Play,
  Settings2,
  Star,
} from 'lucide-react';
import { SHIP_NATIONS } from '@shared/constants';
import type { ShipNation } from '@shared/types';
import type {
  Captain,
  OptimizerConfig,
  OptimizerStrategy,
  RosterShip,
} from '@/types/domain';
import { buildDefaultPriorityOrder } from '@/engine/optimizer';
import { CaptainMark, cleanCaptainName } from '@/components/CaptainMark';
import { Segmented } from '@/components/primitives/Segmented';
import { SelectPill } from '@/components/primitives/SelectPill';
import { Checkbox } from '@/components/primitives/Checkbox';
import { BuildTag } from '@/components/primitives/BuildTag';

interface PriorityQueuePanelProps {
  captains: Record<string, Captain>;
  ships: Record<string, RosterShip>;
  initialNation: ShipNation;
  onPinCaptain: (captainId: string, pinned: boolean) => void;
  onRun: (config: OptimizerConfig) => void;
}

const STRATEGY_OPTIONS: Array<{ value: OptimizerStrategy; label: string }> = [
  { value: 'consolidate', label: '高复用' },
  { value: 'specialize', label: '专精匹配' },
  { value: 'fill_unassigned', label: '仅补缺' },
];

interface SortableCaptainRowProps {
  id: string;
  idx: number;
  total: number;
  cap: Captain;
  boundShip?: RosterShip;
  isExcluded: boolean;
  onMove: (from: number, to: number) => void;
  onPin: (id: string, pinned: boolean) => void;
  onToggleExclude: (id: string) => void;
}

function SortableCaptainRow({
  id,
  idx,
  total,
  cap,
  boundShip,
  isExcluded,
  onMove,
  onPin,
  onToggleExclude,
}: SortableCaptainRowProps) {
  const dragControls = useDragControls();
  const primaryBuild = Object.values(cap.builds).find((b) => b.label || b.note);
  const hasMark =
    cap.rank === 'legendary' || cap.rank === 'seasoned' || !!cap.favorite;

  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={dragControls}
      layout="position"
      transition={{ type: 'spring', stiffness: 520, damping: 40 }}
      whileDrag={{
        scale: 1.015,
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        boxShadow: '0 18px 38px -16px rgba(15, 23, 42, 0.24)',
        zIndex: 30,
      }}
      className={`group relative flex select-none items-center gap-2.5 border-b border-[var(--glass-border)] bg-white/40 px-4 py-2.5 transition-colors last:border-b-0 ${
        isExcluded ? 'opacity-45' : 'hover:bg-white/75'
      }`}
    >
      <button
        type="button"
        aria-label="按住拖拽排序"
        onPointerDown={(e) => dragControls.start(e)}
        className="flex h-6 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-slate-300 transition-colors hover:text-slate-700 active:cursor-grabbing"
      >
        <GripVertical size={14} />
      </button>

      <span className="font-mono-tech w-5 shrink-0 text-[11px] text-slate-400">
        {idx + 1}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {hasMark && (
            <span className="flex w-4 shrink-0 items-center justify-center">
              <CaptainMark rank={cap.rank} favorite={cap.favorite} size={12} />
            </span>
          )}
          <span
            className={`truncate text-[13px] font-medium ${
              isExcluded ? 'text-slate-400 line-through' : 'text-slate-900'
            }`}
          >
            {cleanCaptainName(cap.name)}
          </span>
          <span className="font-mono-tech shrink-0 text-[11px] text-slate-400">
            {cap.level !== null ? `Lv.${cap.level}` : 'Lv.—'}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-2">
          <BuildTag
            label={primaryBuild?.label}
            note={primaryBuild?.note}
            size="sm"
          />
          {boundShip && (
            <span className="truncate text-[11px] text-slate-400">
              绑 {boundShip.name}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          title="上移"
          aria-label="上移"
          disabled={idx === 0}
          onClick={() => onMove(idx, idx - 1)}
          className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-900 disabled:opacity-25 group-hover:flex"
        >
          <ArrowUp size={12} />
        </button>
        <button
          type="button"
          title="下移"
          aria-label="下移"
          disabled={idx === total - 1}
          onClick={() => onMove(idx, idx + 1)}
          className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-900 disabled:opacity-25 group-hover:flex"
        >
          <ArrowDown size={12} />
        </button>
        <button
          type="button"
          title={cap.pinned ? '取消置顶' : '置顶优先使用'}
          aria-label={cap.pinned ? '取消置顶' : '置顶'}
          onClick={() => onPin(cap.id, !cap.pinned)}
          className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
            cap.pinned
              ? 'text-slate-900'
              : 'text-slate-300 opacity-0 hover:text-slate-700 group-hover:opacity-100'
          }`}
        >
          <Star size={13} fill={cap.pinned ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          title={isExcluded ? '恢复参与分配' : '本次排除该舰长'}
          aria-label={isExcluded ? '恢复参与' : '排除'}
          onClick={() => onToggleExclude(cap.id)}
          className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
            isExcluded
              ? 'text-red-500'
              : 'text-slate-300 opacity-0 hover:text-red-600 group-hover:opacity-100'
          }`}
        >
          <Ban size={12} />
        </button>
      </div>
    </Reorder.Item>
  );
}

export function PriorityQueuePanel({
  captains,
  ships,
  initialNation,
  onPinCaptain,
  onRun,
}: PriorityQueuePanelProps) {
  const [scope, setScope] = useState<ShipNation | 'all'>(initialNation);
  const [strategy, setStrategy] = useState<OptimizerStrategy>('consolidate');
  const [respectLocks, setRespectLocks] = useState(true);
  const [minimizeChanges, setMinimizeChanges] = useState(true);
  const [minCaptainLevel, setMinCaptainLevel] = useState(0);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!optionsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [optionsOpen]);

  const defaultOrder = useMemo(() => {
    const nations = scope === 'all' ? SHIP_NATIONS.map((n) => n.id) : [scope];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const n of nations) {
      for (const id of buildDefaultPriorityOrder(captains, n)) {
        if (!seen.has(id)) {
          seen.add(id);
          list.push(id);
        }
      }
    }
    return list;
  }, [captains, scope]);

  const orderedIds = useMemo(() => {
    const validCustom = customOrder.filter((id) => defaultOrder.includes(id));
    const missing = defaultOrder.filter((id) => !validCustom.includes(id));
    return [...validCustom, ...missing];
  }, [customOrder, defaultOrder]);

  const moveItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= orderedIds.length || fromIdx === toIdx) return;
    const next = [...orderedIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setCustomOrder(next);
  };

  const toggleExclude = (id: string) =>
    setExcluded((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const scopeOptions = useMemo(
    () => [
      { value: 'all' as const, label: '全系 · 13 国' },
      ...SHIP_NATIONS.map((n) => ({
        value: n.id,
        label: n.label,
        meta: `${Object.values(ships).filter((s) => s.nation === n.id && !s.assignedCaptainId).length} 待配`,
      })),
    ],
    [ships],
  );

  const activeOptsCount =
    Number(!respectLocks) + Number(!minimizeChanges) + Number(minCaptainLevel > 0);

  return (
    <section className="glass-panel flex h-full flex-col overflow-hidden rounded-[26px]">
      <div className="space-y-3 border-b border-[var(--glass-border)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SelectPill
              ariaLabel="分配范围"
              prefixLabel="范围"
              value={scope}
              options={scopeOptions}
              onChange={(nextScope) => {
                setScope(nextScope);
                setCustomOrder([]);
              }}
            />

            <div ref={optionsRef} className="relative">
              <button
                type="button"
                onClick={() => setOptionsOpen((v) => !v)}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] transition-colors ${
                  optionsOpen || activeOptsCount > 0
                    ? 'is-selected font-medium'
                    : 'border-[var(--glass-border)] bg-white/75 text-slate-600 hover:bg-white'
                }`}
              >
                <Settings2 size={13} />
                <span>选项</span>
                {activeOptsCount > 0 && (
                  <span className="font-mono-tech text-[11px] text-slate-900">
                    · {activeOptsCount}
                  </span>
                )}
              </button>

              {optionsOpen && (
                <div className="glass-panel-strong absolute left-0 top-[calc(100%+8px)] z-40 w-72 space-y-3.5 rounded-2xl p-4">
                  <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                    OPTIMIZER RULES
                  </p>
                  <Checkbox
                    checked={respectLocks}
                    onChange={setRespectLocks}
                    label="尊重锁定战舰与银币绑定"
                  />
                  <Checkbox
                    checked={minimizeChanges}
                    onChange={setMinimizeChanges}
                    label="尽量减少现有舰长变动"
                  />
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[12px] text-slate-600">
                      <span>最低参与舰长等级</span>
                      <span className="font-mono-tech font-medium text-slate-900">
                        {minCaptainLevel === 0 ? '不限' : `Lv.${minCaptainLevel}+`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={21}
                      value={minCaptainLevel}
                      onChange={(e) => setMinCaptainLevel(Number(e.target.value))}
                      className="w-full accent-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Segmented<OptimizerStrategy>
            ariaLabel="分配策略"
            size="sm"
            value={strategy}
            options={STRATEGY_OPTIONS}
            onChange={setStrategy}
          />
          <span className="font-mono-tech text-[11px] text-slate-400">
            按住左侧手柄丝滑排序
          </span>
        </div>
      </div>

      <div className="thin-scroll min-h-[300px] max-h-[56vh] flex-1 overflow-y-auto">
        {orderedIds.length > 0 ? (
          <Reorder.Group
            axis="y"
            values={orderedIds}
            onReorder={setCustomOrder}
            className="m-0 list-none p-0"
          >
            {orderedIds.map((id, idx) => {
              const cap = captains[id];
              if (!cap) return null;
              const boundShip = cap.boundSilverShipId
                ? ships[cap.boundSilverShipId]
                : undefined;
              return (
                <SortableCaptainRow
                  key={id}
                  id={id}
                  idx={idx}
                  total={orderedIds.length}
                  cap={cap}
                  boundShip={boundShip}
                  isExcluded={excluded.includes(id)}
                  onMove={moveItem}
                  onPin={onPinCaptain}
                  onToggleExclude={toggleExclude}
                />
              );
            })}
          </Reorder.Group>
        ) : (
          <p className="px-5 py-8 text-center text-[12px] text-slate-400">
            当前范围内没有舰长
          </p>
        )}
      </div>

      <div className="border-t border-[var(--glass-border)] p-4">
        <button
          type="button"
          onClick={() =>
            onRun({
              scope,
              priorityCaptainIds: orderedIds,
              excludedCaptainIds: excluded,
              strategy,
              respectLocks,
              minimizeChanges,
              minCaptainLevel,
            })
          }
          className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-slate-900 text-[13px] font-medium text-white transition-colors hover:bg-slate-800"
        >
          <Play size={13} fill="currentColor" />
          <span>试算智能分配</span>
        </button>
      </div>
    </section>
  );
}
