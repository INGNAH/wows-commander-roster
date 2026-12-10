import { useState } from 'react';
import { FileText } from 'lucide-react';

interface BuildTagProps {
  label?: string;
  note?: string;
  points?: number;
  maxPoints?: number;
  size?: 'sm' | 'md';
  className?: string;
}

export function BuildTag({
  label,
  note,
  points,
  maxPoints,
  size = 'sm',
  className = '',
}: BuildTagProps) {
  const [expanded, setExpanded] = useState(false);
  const cleanLabel = label?.trim() || '';
  const cleanNote = note?.trim() || '';
  const hasPts = points !== undefined;

  if (size === 'sm') {
    return (
      <span
        className={`group/btag relative inline-flex max-w-full items-center gap-1.5 ${className}`}
        title={cleanNote || undefined}
      >
        <span
          className={`inline-flex h-5 max-w-[140px] items-center gap-1 truncate rounded-full px-2 text-[11px] ${
            cleanLabel
              ? 'bg-slate-900/[0.045] text-slate-700'
              : 'text-slate-400'
          }`}
        >
          <span className="truncate">{cleanLabel || '未定流派'}</span>
          {cleanNote && (
            <FileText
              size={10}
              strokeWidth={1.8}
              className="shrink-0 text-slate-500"
            />
          )}
        </span>
        {hasPts && (
          <span className="font-mono-tech shrink-0 text-[11px] text-slate-400">
            {points}
            {maxPoints !== undefined ? `/${maxPoints}` : ''}
          </span>
        )}
        {cleanNote && (
          <span
            role="tooltip"
            className="glass-panel-strong pointer-events-none invisible absolute bottom-[calc(100%+6px)] left-0 z-40 w-60 rounded-xl px-3 py-2 text-[11px] leading-5 text-slate-700 opacity-0 transition-opacity duration-150 group-hover/btag:visible group-hover/btag:opacity-100"
          >
            {cleanLabel && (
              <span className="mb-0.5 block font-medium text-slate-900">
                {cleanLabel}
              </span>
            )}
            <span className="whitespace-pre-wrap text-slate-600">{cleanNote}</span>
          </span>
        )}
      </span>
    );
  }

  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex h-5 items-center rounded-full px-2.5 text-[11px] font-medium ${
            cleanLabel
              ? 'bg-slate-900/[0.05] text-slate-800'
              : 'bg-slate-900/[0.03] text-slate-400'
          }`}
        >
          {cleanLabel || '未定流派'}
        </span>
        {hasPts && (
          <span className="font-mono-tech text-[11px] text-slate-400">
            {points}
            {maxPoints !== undefined ? ` / ${maxPoints} PT` : ' PT'}
          </span>
        )}
      </div>
      {cleanNote && (
        <p
          onClick={() => setExpanded((v) => !v)}
          title={expanded ? '点击收起备注' : '点击展开完整备注'}
          className={`cursor-pointer text-[12px] leading-5 text-slate-500 ${
            expanded ? 'whitespace-pre-wrap' : 'line-clamp-1'
          }`}
        >
          {cleanNote}
        </p>
      )}
    </div>
  );
}
