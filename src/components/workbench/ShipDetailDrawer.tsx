import { CaptainMark, cleanCaptainName } from '@/components/CaptainMark';
import { useEffect, useState } from 'react';
import { LockKeyhole, Sparkles, X } from 'lucide-react';
import {
  CLASS_LABEL_MAP,
  NATION_LABEL_MAP,
  ROMAN_TIERS,
  SHIP_CATEGORIES,
} from '@shared/constants';
import type { ShipClass } from '@shared/types';
import type { Captain, RosterShip, ShipFrequency } from '@/types/domain';
import { Checkbox } from '@/components/primitives/Checkbox';
import { Segmented } from '@/components/primitives/Segmented';
import { BuildTag } from '@/components/primitives/BuildTag';
import { calculateBuildPoints } from '@/engine/skillSimulator';
import { skills } from './CaptainPoolPane';

interface ShipDetailDrawerProps {
  ship: RosterShip | null;
  captain?: Captain;
  onClose: () => void;
  onSave: (patch: Partial<RosterShip>) => void;
  onOpenBuild?: (captainId: string, shipClass: ShipClass) => void;
}

const FREQ_OPTIONS: Array<{ value: ShipFrequency; label: string }> = [
  { value: '', label: '未设' },
  { value: '高频', label: '高频' },
  { value: '常规', label: '常规' },
  { value: '收藏', label: '收藏' },
];

export function ShipDetailDrawer({
  ship,
  captain,
  onClose,
  onSave,
  onOpenBuild,
}: ShipDetailDrawerProps) {
  const [desiredBuildTag, setDesiredBuildTag] = useState(ship?.desiredBuildTag ?? '');
  const [role, setRole] = useState(ship?.role ?? '');
  const [upgradeNote, setUpgradeNote] = useState(ship?.upgradeNote ?? '');
  const [frequency, setFrequency] = useState<ShipFrequency>(ship?.frequency ?? '');
  const [lockedAssignment, setLockedAssignment] = useState(!!ship?.lockedAssignment);
  const [note, setNote] = useState(ship?.note ?? '');

  useEffect(() => {
    if (!ship) return;
    setDesiredBuildTag(ship.desiredBuildTag ?? '');
    setRole(ship.role ?? '');
    setUpgradeNote(ship.upgradeNote ?? '');
    setFrequency(ship.frequency ?? '');
    setLockedAssignment(!!ship.lockedAssignment);
    setNote(ship.note ?? '');
  }, [ship]);

  useEffect(() => {
    if (!ship) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ship, onClose]);

  if (!ship) return null;

  const cat = SHIP_CATEGORIES.find((c) => c.id === ship.category);
  const build = captain?.builds[ship.type];
  const pts = build ? calculateBuildPoints(build.skillIds, skills) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/14 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="glass-panel-strong thin-scroll flex h-full w-full max-w-md flex-col overflow-y-auto p-6"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-border)] pb-4">
          <div>
            <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              {NATION_LABEL_MAP[ship.nation]} · {ROMAN_TIERS[ship.tier]} ·{' '}
              {CLASS_LABEL_MAP[ship.type]} · {cat?.label}
            </p>
            <h3 className="font-editorial mt-1 text-[22px] text-slate-900">
              {ship.name}
            </h3>
          </div>
          <button
            type="button"
            aria-label="关闭详情"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-800"
          >
            <X size={16} />
          </button>
        </div>

        {/* Assigned Captain & Linked Build Note */}
        <div className="border-b border-[var(--glass-border)] py-4">
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[10px] tracking-[0.18em] text-slate-400 uppercase">
              当前指派舰长与加点
            </span>
            {captain && onOpenBuild && (
              <button
                type="button"
                onClick={() => onOpenBuild(captain.id, ship.type)}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-900 hover:text-slate-900"
              >
                <Sparkles size={11} />
                <span>编辑加点</span>
              </button>
            )}
          </div>
          {captain ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-slate-900">
                  <CaptainMark rank={captain.rank} favorite={captain.favorite} size={13} />
                  <span className="truncate">{cleanCaptainName(captain.name)}</span>
                </span>
                <span className="font-mono-tech text-[11px] text-slate-400">
                  {captain.level !== null ? `Lv.${captain.level}` : '未定级'}
                </span>
              </div>
              <BuildTag
                label={build?.label}
                note={build?.note}
                points={pts > 0 ? pts : undefined}
                maxPoints={pts > 0 ? (captain.level ?? 21) : undefined}
                size="md"
              />
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] text-slate-400">暂未分配舰长</p>
          )}
        </div>

        {/* Editable Fields */}
        <form
          className="flex flex-1 flex-col gap-4 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              desiredBuildTag: desiredBuildTag.trim() || undefined,
              role: role.trim(),
              upgradeNote: upgradeNote.trim(),
              frequency,
              lockedAssignment,
              note: note.trim(),
            });
            onClose();
          }}
        >
          <div className="space-y-1.5">
            <label className="block text-[12px] text-slate-500">
              期望流派标签（供智能分配按流派归并）
            </label>
            <input
              type="text"
              value={desiredBuildTag}
              onChange={(e) => setDesiredBuildTag(e.target.value)}
              placeholder="如：传统生存、副炮战列、公海炮巡"
              className="h-9 w-full rounded-xl bg-white/75 px-3 text-[13px] text-slate-900 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] text-slate-500">常用度</label>
            <Segmented<ShipFrequency>
              value={frequency}
              options={FREQ_OPTIONS}
              onChange={setFrequency}
              size="sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] text-slate-500">玩法定位</label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="如：推进抗线 / 雷达控点"
              className="h-9 w-full rounded-xl bg-white/75 px-3 text-[13px] text-slate-900 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] text-slate-500">特色配件 / 传奇插</label>
            <input
              type="text"
              value={upgradeNote}
              onChange={(e) => setUpgradeNote(e.target.value)}
              placeholder="如：射速插 / 传奇插"
              className="h-9 w-full rounded-xl bg-white/75 px-3 text-[13px] text-slate-900 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] text-slate-500">战舰备注</label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="特色机制或配船备注…"
              className="thin-scroll w-full resize-none rounded-xl bg-white/75 px-3 py-2 text-[12px] leading-5 text-slate-800 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Checkbox
              checked={lockedAssignment}
              onChange={setLockedAssignment}
              label="锁定当前分配（洗点智能重排时保护不动）"
            />
            {lockedAssignment && <LockKeyhole size={12} className="text-slate-400" />}
          </div>

          <div className="mt-auto flex items-center justify-end gap-2 border-t border-[var(--glass-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-8 cursor-pointer rounded-full bg-white/70 px-3.5 text-[12px] text-slate-600 ring-1 ring-[var(--glass-border)] hover:bg-white"
            >
              取消
            </button>
            <button
              type="submit"
              className="h-8 cursor-pointer rounded-full bg-slate-900 px-4 text-[12px] font-medium text-white hover:bg-slate-800"
            >
              保存更改
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
