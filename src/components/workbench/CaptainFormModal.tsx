import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { SHIP_CLASSES, SHIP_NATIONS } from '@shared/constants';
import type { ShipNation } from '@shared/types';
import type { Captain, CaptainRank } from '@/types/domain';
import { cleanCaptainName } from '@/components/CaptainMark';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';

interface CaptainFormModalProps {
  nation: ShipNation;
  captain?: Captain;
  onClose: () => void;
  onSave: (captain: Captain) => void;
  onDelete?: (captainId: string) => void;
}

const RANK_OPTIONS: Array<{ value: Exclude<CaptainRank, 'collab'>; label: string }> = [
  { value: 'legendary', label: '传奇' },
  { value: 'seasoned', label: '老练' },
  { value: 'normal', label: '常规' },
];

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
  const [name, setName] = useState(captain ? cleanCaptainName(captain.name) : '');
  const [levelStr, setLevelStr] = useState(
    captain?.level !== null && captain?.level !== undefined
      ? String(captain.level)
      : '',
  );
  const [rank, setRank] = useState<CaptainRank>(captain?.rank ?? 'normal');
  const [nations, setNations] = useState<ShipNation[]>(
    captain?.nations?.length ? [...captain.nations] : [nation],
  );
  const [note, setNote] = useState(captain?.note ?? '');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) {
        e.stopPropagation();
        onClose();
      }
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
    const trimmedName = name.trim();
    if (!trimmedName) return;

    const parsedLevel =
      levelStr.trim() === ''
        ? null
        : Math.max(0, Math.min(21, Math.floor(Number(levelStr))));

    const nextBuilds = Object.fromEntries(
      SHIP_CLASSES.map((c) => [
        c.id,
        captain?.builds[c.id] ?? { label: '', skillIds: [] },
      ]),
    ) as Captain['builds'];

    const nextCaptain: Captain = {
      ...(captain ?? {
        id: `cap_${nation}_${Date.now().toString(36)}`,
        boundSilverShipId: null,
        priorityWeight: RANK_WEIGHT[rank] + (parsedLevel ?? 0) * 10,
      }),
      name: trimmedName,
      level: Number.isNaN(parsedLevel) ? null : parsedLevel,
      rank,
      nations,
      note: note.trim(),
      builds: nextBuilds,
      priorityWeight:
        captain?.priorityWeight ?? RANK_WEIGHT[rank] + (parsedLevel ?? 0) * 10,
    };

    onSave(nextCaptain);
    onClose();
  };

  const displayRank: Exclude<CaptainRank, 'collab'> =
    rank === 'collab' ? 'normal' : rank;

  return (
    <>
      <div
        data-modal-dialog="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/25 p-4"
        onClick={onClose}
      >
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="thin-scroll max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[0_14px_40px_rgba(28,28,30,0.12)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
            <h3 className="text-[16px] font-semibold text-[var(--ink)]">
              {captain ? '编辑舰长档案' : '新增舰长'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--faint)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--ink)]"
            >
              <X size={15} />
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-[12px] text-[var(--sub)]">
                  舰长姓名
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：威廉·哈尔西"
                  className="paper-input w-full text-[13px]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12px] text-[var(--sub)]">
                  等级 (0–21)
                </label>
                <input
                  type="number"
                  min={0}
                  max={21}
                  value={levelStr}
                  onChange={(e) => setLevelStr(e.target.value)}
                  placeholder="留空=未定级"
                  className="paper-input tabular-nums w-full text-[13px]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] text-[var(--sub)]">品级</label>
              <div className="seg" role="radiogroup" aria-label="舰长品级">
                {RANK_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={displayRank === opt.value}
                    className={displayRank === opt.value ? 'on' : ''}
                    onClick={() => {
                      if (rank === 'collab' && opt.value === 'normal') return;
                      setRank(opt.value);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] text-[var(--sub)]">
                所属国家（可多选实现双系同步）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {SHIP_NATIONS.map((n) => {
                  const active = nations.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => toggleNation(n.id)}
                      className={`rounded-[6px] border px-2.5 py-1 text-[12px] transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                          : 'border-[var(--line)] bg-[var(--panel)] text-[var(--sub)] hover:bg-[var(--hover)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {n.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] text-[var(--sub)]">
                舰长备注
              </label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="如：原驻金币船 / 双系通用说明 / 培养计划…"
                className="paper-input thin-scroll w-full resize-none text-[13px] leading-[1.6]"
              />
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[var(--line)] pt-4">
            {captain && onDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1.5 text-[12px] text-[var(--warn)] transition-colors hover:bg-[var(--warn-soft)]"
              >
                <Trash2 size={13} />
                <span>删除舰长</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="paper-btn">
                取消
              </button>
              <button type="submit" className="paper-btn-primary">
                保存
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`删除舰长「${cleanCaptainName(captain?.name ?? '')}」？`}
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
