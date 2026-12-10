import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { useRosterStore } from '@/store/useRosterStore';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';

export interface DataCenterModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}

const today = () => new Date().toISOString().slice(0, 10);

export function DataCenterModal({
  open,
  onClose,
  onToast,
}: DataCenterModalProps) {
  const store = useRosterStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !resetConfirmOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, resetConfirmOpen]);

  const handleExportJson = () => {
    const raw = store.exportBackupJson();
    const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portalis-roster-backup_${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('已下载完整 JSON 备份');
  };

  const handleImportFile = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      store.importBackupJson(text);
      onToast(`已从「${file.name}」恢复港口与舰长配置`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON 备份格式无效，请检查文件内容');
    }
  };

  const handleReset = async () => {
    setResetConfirmOpen(false);
    await store.resetToSeed();
    onToast('已重置为初始亚服港口数据');
    onClose();
  };

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/18 p-4 backdrop-blur-[3px]"
            onClick={onClose}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="数据备份与恢复"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-panel-strong w-full max-w-lg rounded-[26px] p-6"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-border)] pb-4">
                <div>
                  <p className="font-mono-tech text-[10px] tracking-[0.22em] text-slate-400 uppercase">
                    LOCAL BACKUP · JSON
                  </p>
                  <h2 className="font-editorial mt-1 text-[20px] text-slate-900">
                    数据备份与恢复
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="关闭备份弹窗"
                  onClick={onClose}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="mt-5 space-y-5">
                {/* Export JSON */}
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--glass-border)] bg-white/60 p-4">
                  <div>
                    <h3 className="text-[14px] font-medium text-slate-900">
                      导出完整备份
                    </h3>
                    <p className="mt-0.5 text-[12px] text-slate-500">
                      包含所有舰长加点、自定义备注、喜爱标注、分配关系与洗点草稿
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 px-4 text-[12px] font-medium text-white transition-colors hover:bg-slate-800"
                  >
                    <Download size={13} />
                    <span>下载 JSON</span>
                  </button>
                </div>

                {/* Import JSON Dropzone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleImportFile(file);
                  }}
                  className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-7 text-center transition-colors ${
                    dragging
                      ? 'border-slate-900 bg-slate-900/[0.04]'
                      : 'border-slate-900/18 bg-white/45'
                  }`}
                >
                  <Upload size={18} strokeWidth={1.6} className="text-slate-400" />
                  <p className="mt-2 text-[13px] font-medium text-slate-800">
                    拖入 JSON 备份文件以恢复配置
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    适合跨电脑/同步浏览器数据，恢复后支持 Ctrl+Z 撤销
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportFile(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="mt-3.5 h-8 cursor-pointer rounded-full border border-[var(--glass-border)] bg-white px-4 text-[12px] text-slate-700 transition-colors hover:border-[var(--glass-border-strong)] hover:text-slate-900"
                  >
                    选择 JSON 文件
                  </button>
                  {error && (
                    <p className="mt-3 text-[12px] text-red-600">{error}</p>
                  )}
                </div>

                {/* Subtle Reset */}
                <div className="flex items-center justify-between border-t border-[var(--glass-border)] pt-4 text-[12px]">
                  <span className="text-slate-400">
                    清空本地更改并恢复初始亚服港口数据
                  </span>
                  <button
                    type="button"
                    onClick={() => setResetConfirmOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 text-slate-500 transition-colors hover:text-red-600"
                  >
                    <RotateCcw size={12} />
                    <span>恢复初始数据</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="恢复为初始港口数据？"
        description="这将清除当前浏览器缓存中的本地修改与草稿，建议先点击上方「下载 JSON」做好备份。"
        confirmLabel="确认恢复"
        danger
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={() => void handleReset()}
      />
    </>
  );
}
