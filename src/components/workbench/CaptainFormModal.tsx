import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { SHIP_CLASSES, SHIP_NATIONS } from '@shared/constants';
import type { ShipNation } from '@shared/types';
import type { Captain, CaptainRank } from '@/types/domain';
import { RANK_META } from '@/components/UI';
import { Checkbox } from '@/components/primitives/Checkbox';
import { Segmented } from '@/components/primitives/Segmented';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';

interface CaptainFormModalProps {
  nation: ShipNation;
  captain?: Captain;
  onClose: () => void;
  onSave: (captain: Captain) => void;
  onDelete?: (captainId: string) => void;
}

const RANK_OPTIONS: Array<{ value: CaptainRank; label: string }> = (
  Object.keys(RANK_META) as CaptainRank[]
).filter((r) => r !== 'collab').map((r) => ({ value: r, label: RANK_META[r].label }));

const RANK_WEIGHT: Record<CaptainRank, number> = {
  legendary: 1000,
  seasoned: 700,
  collab: 400,
  normal: 200,
};

export function CaptainFormModal({
  nation,
  captain,
  onClose,
  onSave,
  onDelete,
}: CaptainFormModalProps) {
  const [name, setName] = useState(captain?.name ?? '');
  const [levelStr, setLevelStr] = useState(
    captain?.level !== null && captain?.level !== undefined
      ? String(captain.level)
      : '',
  );
  const [rank, setRank] = useState<CaptainRank>(captain?.rank ?? 'normal');
  const [nations, setNations] = useState<ShipNation[]>(
    captain?.nations?.length ? [...captain.nations] : [nation],
  );
  const [favorite, setFavorite] = useState(!!captain?.favorite);
  const [pinned, setPinned] = useState(!!captain?.pinned);
  const [note, setNote] = useState(captain?.note ?? '');
  const [labels, setLabels] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      SHIP_CLASSES.map((c) => [c.id, captain?.builds[c.id]?.label ?? '']),
    ),
  );
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, confirmDeleteOpen]);

  const toggleNation = (nid: ShipNation) => {
    setNations((prev) => {
      if (prev.includes(nid)) {
        return prev.length > 1 ? prev.filter((x) => x !== nid) : prev;
      }
      return [...prev, nid];
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const parsedLevel =
      levelStr.trim() === ''
        ? null
        : Math.max(0, Math.min(21, Math.floor(Number(levelStr))));

    const nextBuilds = Object.fromEntries(
      SHIP_CLASSES.map((c) => [
        c.id,
        {
          ...(captain?.builds[c.id] ?? { skillIds: [] }),
          label: (labels[c.id] ?? '').trim(),
          skillIds: captain?.builds[c.id]?.skillIds ?? [],
        },
      ]),
    ) as Captain['builds'];

    const nextCaptain: Captain = {
      ...(captain ?? {
        id: `cap_${nation}_${Date.now().toString(36)}`,
        boundSilverShipId: null,
        priorityWeight: RANK_WEIGHT[rank] + (parsedLevel ?? 0) * 10,
      }),
      name: cleanName,
      level: Number.isNaN(parsedLevel) ? null : parsedLevel,
      rank,
      nations,
      favorite,
      pinned,
      note: note.trim(),
      builds: nextBuilds,
      priorityWeight:
        captain?.priorityWeight ?? RANK_WEIGHT[rank] + (parsedLevel ?? 0) * 10,
    };
    onSave(nextCaptain);
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/18 p-4 backdrop-blur-[3px]"
        onClick={onClose}
      >
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="glass-panel-strong thin-scroll max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-[24px] p-6"
        >
          <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4">
            <h3 className="font-editorial text-[20px] text-slate-900">
              {captain ? '编辑舰长档案' : '新增舰长'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-900/[0.05] hover:text-slate-800"
            >
              <X size={15} />
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-[12px] text-slate-500">舰长名称</label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：★ 威廉·哈尔西"
                  className="h-9 w-full rounded-xl bg-white/75 px-3 text-[13px] text-slate-900 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[12px] text-slate-500">等级 (0–21)</label>
                <input
                  type="number"
                  min={0}
                  max={21}
                  value={levelStr}
                  onChange={(e) => setLevelStr(e.target.value)}
                  placeholder="留空=未填"
                  className="font-mono-tech h-9 w-full rounded-xl bg-white/75 px-3 text-[13px] text-slate-900 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] text-slate-500">稀有度类型</label>
              <Segmented<CaptainRank>
                value={rank === 'collab' ? 'normal' : rank}
                options={RANK_OPTIONS}
                onChange={(value) => { if (rank !== 'collab' || value !== 'normal') setRank(value); }}
                size="sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] text-slate-500">
                所属系别（可多选实现双系同步）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {SHIP_NATIONS.map((n) => {
                  const active = nations.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => toggleNation(n.id)}
                      className={`h-7 cursor-pointer rounded-full px-2.5 text-[11px] transition-colors ${
                        active
                          ? 'is-selected font-medium'
                          : 'bg-white/60 text-slate-500 ring-1 ring-[var(--glass-border)] hover:text-slate-900'
                      }`}
                    >
                      {n.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[12px] text-slate-500">
                各舰种流派简称（完整技能与备注请在「舰长加点」页编辑）
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {SHIP_CLASSES.map((c) => (
                  <input
                    key={c.id}
                    type="text"
                    value={labels[c.id] ?? ''}
                    onChange={(e) =>
                      setLabels((prev) => ({ ...prev, [c.id]: e.target.value }))
                    }
                    placeholder={`${c.shortLabel}流派`}
                    className="h-8 rounded-xl bg-white/75 px-2.5 text-[12px] text-slate-800 ring-1 ring-[var(--glass-border)] outline-none placeholder:text-slate-400 focus:bg-white focus:ring-[var(--glass-border-strong)]"
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] text-slate-500">舰长备注</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="如：原驻金币船 / 双系通用说明"
                className="h-9 w-full rounded-xl bg-white/75 px-3 text-[12px] text-slate-800 ring-1 ring-[var(--glass-border)] outline-none focus:bg-white focus:ring-[var(--glass-border-strong)]"
              />
            </div>

            <Checkbox
              checked={favorite}
              onChange={setFavorite}
              label="设为喜爱舰长（名字前显示黑色爱心图标）"
            />
            <Checkbox
              checked={pinned}
              onChange={setPinned}
              label="置顶优先使用（智能分配时优先重用该舰长）"
            />
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[var(--glass-border)] pt-4">
            {captain && onDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-3 text-[12px] text-red-600 transition-colors hover:bg-red-50"
              >
                <Trash2 size={13} />
                <span>删除舰长</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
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
                保存
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`删除舰长「${captain?.name ?? ''}」？`}
        description="该舰长名下所有战舰将被解除分配（可随时按 Ctrl+Z 撤销）。"
        confirmLabel="确认删除"
        danger
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          if (captain && onDelete) {
            onDelete(captain.id);
            onClose();
          }
        }}
      />
    </>
  );
}
