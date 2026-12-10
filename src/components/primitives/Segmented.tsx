import { useId } from 'react';
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
}

interface SegmentedProps<T extends string> {
  value: T;
  options: Array<SegmentedOption<T>>;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  equalWidth?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  equalWidth = false,
  className = '',
  ariaLabel,
}: SegmentedProps<T>) {
  const pillId = useId();
  const pad = size === 'sm' ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3.5 text-[12px]';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center rounded-full border border-[var(--glass-border)] bg-slate-900/[0.04] p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-slate-800 ${pad} ${
              equalWidth ? 'w-[84px] px-0' : ''
            } ${
              active
                ? 'font-medium text-slate-900'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-pill-${pillId}`}
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {opt.icon}
              <span>{opt.label}</span>
              {opt.badge !== undefined && opt.badge !== '' && (
                <span
                  className={`font-mono-tech text-[10px] ${
                    active ? 'text-slate-700' : 'text-slate-400'
                  }`}
                >
                  {opt.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
