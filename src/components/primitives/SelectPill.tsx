import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  meta?: string;
  group?: string;
  badgeColor?: string;
}

interface SelectPillProps<T extends string> {
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  prefixLabel?: string;
  placeholder?: string;
  icon?: ReactNode;
  align?: 'left' | 'right';
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
}

export function SelectPill<T extends string>({
  value,
  options,
  onChange,
  prefixLabel,
  placeholder = '请选择',
  icon,
  align = 'left',
  className = '',
  menuClassName = '',
  ariaLabel,
}: SelectPillProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);

  // Group options while keeping insertion order
  const groups: Array<{ name: string | null; items: Array<SelectOption<T>> }> = [];
  for (const opt of options) {
    const g = opt.group ?? null;
    const last = groups[groups.length - 1];
    if (last && last.name === g) last.items.push(opt);
    else groups.push({ name: g, items: [opt] });
  }

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel || prefixLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border bg-white/75 px-3 text-[12px] text-slate-700 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-slate-800 ${
          open
            ? 'border-slate-900/25 bg-white'
            : 'border-[var(--glass-border)] hover:border-[var(--glass-border-strong)] hover:bg-white'
        }`}
      >
        {icon}
        {prefixLabel && (
          <span className="text-[11px] text-slate-400">{prefixLabel}</span>
        )}
        <span className="max-w-[180px] truncate font-medium text-slate-900">
          {current ? current.label : placeholder}
        </span>
        {current?.meta && (
          <span className="font-mono-tech text-[11px] text-slate-400">
            {current.meta}
          </span>
        )}
        <ChevronDown
          size={13}
          strokeWidth={1.7}
          className={`ml-0.5 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`glass-panel-strong thin-scroll absolute top-[calc(100%+6px)] z-50 max-h-72 min-w-[200px] overflow-y-auto rounded-2xl p-1.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuClassName}`}
        >
          {groups.map((grp, gi) => (
            <div key={grp.name ?? gi} className={gi > 0 ? 'mt-1 border-t border-slate-900/[0.06] pt-1' : ''}>
              {grp.name && (
                <div className="font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.16em] text-slate-400">
                  {grp.name}
                </div>
              )}
              {grp.items.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex h-8 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 text-left text-[12px] transition-colors ${
                      isSelected
                        ? 'bg-slate-900/[0.06] font-medium text-slate-900'
                        : 'text-slate-700 hover:bg-slate-900/[0.04]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 truncate">
                      {opt.badgeColor && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: opt.badgeColor }}
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {opt.meta && (
                        <span className="font-mono-tech text-[11px] text-slate-400">
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && <Check size={13} className="text-slate-900" />}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {options.length === 0 && (
            <div className="px-3 py-2 text-[12px] text-slate-400">暂无可选项</div>
          )}
        </div>
      )}
    </div>
  );
}
