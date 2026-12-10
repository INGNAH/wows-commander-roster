import type { ButtonHTMLAttributes } from 'react';

export function Button({
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`pointer-events-auto cursor-pointer rounded-full border border-slate-900/10 px-3 py-2 text-xs transition hover:bg-slate-900/5 focus-visible:outline-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      {...props}
    />
  );
}

export const selected = (value: boolean) =>
  value ? '!bg-slate-900 !text-white !border-slate-900' : 'text-slate-600';

export const RANK_META = {
  legendary: {
    symbol: '★',
    label: '传奇',
    color: '#B48A3E',
    badgeClass: 'border-[#B48A3E]/30 bg-[#B48A3E]/10 text-[#926B24]',
  },
  seasoned: {
    symbol: '☆',
    label: '老练',
    color: '#7E5A22',
    badgeClass: 'border-[#7E5A22]/30 bg-[#7E5A22]/10 text-[#7E5A22]',
  },
  collab: {
    symbol: '✦',
    label: '联动',
    color: '#64748b',
    badgeClass: 'border-slate-600/25 bg-slate-500/10 text-slate-700',
  },
  normal: {
    symbol: '',
    label: '常规',
    color: '#64748b',
    badgeClass: 'border-slate-900/12 bg-slate-900/[0.04] text-slate-600',
  },
} as const;
