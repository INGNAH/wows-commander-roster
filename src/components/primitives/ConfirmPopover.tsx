import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      data-modal-dialog="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/25 p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[0_12px_36px_rgba(28,28,30,0.12)]"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[16px] font-semibold text-[var(--ink)]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--faint)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--ink)]"
          >
            <X size={15} />
          </button>
        </div>
        {description && (
          <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--sub)]">
            {description}
          </p>
        )}
        <div className="mt-6 flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="paper-btn">
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={danger ? 'paper-btn-danger' : 'paper-btn-primary'}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
