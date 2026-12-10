import { useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { CLASS_LABEL_MAP, NATION_LABEL_MAP } from '@shared/constants';
import type {
  PortAuditData,
  ValidationIssue,
  ValidationSeverity,
} from '@/types/domain';
import { Segmented } from '@/components/primitives/Segmented';
import { Checkbox } from '@/components/primitives/Checkbox';

type TabKey = 'issues' | 'unmatched' | 'updated';

export interface AuditPanelProps {
  audit: PortAuditData;
  issues: ValidationIssue[];
  onToggleUnmatchedResolved: (recordId: string) => void;
  onSelectIssue?: (issue: ValidationIssue) => void;
  defaultCollapsed?: boolean;
}

const SEVERITY_META: Record<
  ValidationSeverity,
  { label: string; dot: string; text: string }
> = {
  error: { label: '错误', dot: 'bg-red-600', text: 'text-red-700' },
  warning: { label: '警告', dot: 'bg-amber-600', text: 'text-amber-800' },
  info: { label: '提示', dot: 'bg-slate-400', text: 'text-slate-600' },
};

export function AuditPanel({
  audit,
  issues,
  onToggleUnmatchedResolved,
  onSelectIssue,
  defaultCollapsed = true,
}: AuditPanelProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [tab, setTab] = useState<TabKey>('issues');
  const [query, setQuery] = useState('');

  const filteredUpdated = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return audit.updatedRecords;
    return audit.updatedRecords.filter((r) =>
      [r.nationLabel, r.oldName, r.clientName, r.oldCaptain, r.changedFields]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [audit.updatedRecords, query]);

  const tabOptions: Array<{ value: TabKey; label: string; badge: number }> = [
    { value: 'issues', label: '规则告警', badge: issues.length },
    { value: 'unmatched', label: '未录入旧记录', badge: audit.unmatchedRecords.length },
    { value: 'updated', label: '港口更新记录', badge: audit.updatedRecords.length },
  ];

  return (
    <section className="glass-panel overflow-hidden rounded-[28px]">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between px-6 py-4 text-left transition-colors hover:bg-slate-900/[0.02]"
      >
        <div className="flex items-baseline gap-3">
          <h2 className="font-editorial text-[18px] text-slate-900">
            导入核对与规则告警
          </h2>
          <span className="font-mono-tech text-[11px] text-slate-400">
            告警 {issues.length} · 未录入 {audit.unmatchedRecords.length} · 更新{' '}
            {audit.updatedRecords.length}
          </span>
        </div>
        <ChevronDown
          size={16}
          className={`text-slate-400 transition-transform duration-200 ${
            collapsed ? '' : 'rotate-180'
          }`}
        />
      </button>

      {!collapsed && (
        <div className="border-t border-[var(--glass-border)] px-6 pb-6 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<TabKey>
              size="sm"
              value={tab}
              options={tabOptions}
              onChange={setTab}
            />

            {tab === 'updated' && (
              <div className="relative w-56">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="过滤舰名或变更字段…"
                  className="h-8 w-full rounded-full bg-white/75 pl-8 pr-7 text-[12px] text-slate-800 ring-1 ring-[var(--glass-border)] outline-none placeholder:text-slate-400 focus:bg-white"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="thin-scroll mt-4 max-h-80 overflow-y-auto">
            {tab === 'issues' && (
              <div className="divide-y divide-[var(--glass-border)]">
                {issues.length === 0 ? (
                  <p className="py-6 text-center text-[12px] text-slate-400">
                    全港口规则校验通过，暂无异常。
                  </p>
                ) : (
                  issues.map((issue) => {
                    const meta = SEVERITY_META[issue.severity];
                    return (
                      <button
                        key={issue.id}
                        type="button"
                        onClick={() => onSelectIssue?.(issue)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-slate-900/[0.025]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`}
                          />
                          <span className={`shrink-0 text-[11px] ${meta.text}`}>
                            {meta.label}
                          </span>
                          <span className="truncate text-[13px] text-slate-800">
                            {issue.message}
                          </span>
                        </div>
                        <span className="font-mono-tech shrink-0 text-[11px] text-slate-400">
                          {NATION_LABEL_MAP[issue.nation]}
                          {issue.shipClass ? ` · ${CLASS_LABEL_MAP[issue.shipClass]}` : ''}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {tab === 'unmatched' && (
              <div className="divide-y divide-[var(--glass-border)]">
                {audit.unmatchedRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className={`flex items-center gap-3 py-2.5 text-[12px] ${
                      rec.resolved ? 'opacity-45' : ''
                    }`}
                  >
                    <Checkbox
                      checked={!!rec.resolved}
                      onChange={() => onToggleUnmatchedResolved(rec.id)}
                    />
                    <span className="w-12 shrink-0 text-slate-500">
                      {rec.nationLabel}
                    </span>
                    <span
                      className={`w-36 shrink-0 font-medium text-slate-900 ${
                        rec.resolved ? 'line-through' : ''
                      }`}
                    >
                      {rec.oldName}
                    </span>
                    <span className="font-mono-tech w-24 shrink-0 text-slate-400">
                      {rec.oldTier} {rec.oldCategory}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-slate-500">
                      {rec.reason}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {tab === 'updated' && (
              <div className="space-y-3">
                {audit.summaryLines.length > 0 && (
                  <div className="rounded-xl bg-slate-900/[0.025] px-3.5 py-2.5 text-[11px] leading-5 text-slate-500">
                    {audit.summaryLines.slice(0, 3).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                )}
                <div className="divide-y divide-[var(--glass-border)]">
                  {filteredUpdated.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex flex-wrap items-center gap-3 py-2 text-[12px]"
                    >
                      <span className="w-12 shrink-0 text-slate-400">
                        {rec.nationLabel}
                      </span>
                      <span className="text-slate-500">{rec.oldName}</span>
                      <span className="text-slate-300">→</span>
                      <span className="font-medium text-slate-900">
                        {rec.clientName}
                      </span>
                      <span className="font-mono-tech text-[11px] text-slate-400">
                        {rec.newTierCategory}
                      </span>
                      <span className="ml-auto text-[11px] text-slate-900">
                        {rec.changedFields}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
