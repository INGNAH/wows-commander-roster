import { CaptainMark, cleanCaptainName } from '@/components/CaptainMark';
import { Copy, Download } from 'lucide-react';
import type {
  Captain,
  RespecAction,
  RespecDiffReport,
  SkillDataset,
} from '@/types/domain';
import { formatRespecChecklistMarkdown } from '@/engine/respecDiff';
import { ShipClassIcon } from '@/components/ShipClassIcon';
import { Checkbox } from '@/components/primitives/Checkbox';
import { HairlineMeter } from '@/components/primitives/HairlineMeter';
import { BuildTag } from '@/components/primitives/BuildTag';

interface RespecChecklistPanelProps {
  report: RespecDiffReport;
  skills: SkillDataset;
  scenarioCaptains: Record<string, Captain>;
  completedIds: string[];
  onToggleCompleted: (actionId: string) => void;
  onToast: (message: string) => void;
}

export function RespecChecklistPanel({
  report,
  skills,
  scenarioCaptains,
  completedIds,
  onToggleCompleted,
  onToast,
}: RespecChecklistPanelProps) {
  const total = report.allActions.length;
  const doneCount = report.allActions.filter((a) =>
    completedIds.includes(a.id),
  ).length;

  const groups: Array<{ title: string; items: RespecAction[] }> = [
    { title: '阶段一 · 免费洗点重配', items: report.respecBuildActions },
    { title: '阶段二 · 银币船换绑重训', items: report.rebindSilverActions },
    { title: '阶段三 · 金币 / 特种船调岗', items: report.reassignShipActions },
  ].filter((g) => g.items.length > 0);

  const handleCopyMd = async () => {
    const md = formatRespecChecklistMarkdown(report, completedIds, skills);
    try {
      await navigator.clipboard.writeText(md);
      onToast('洗点执行清单（Markdown）已复制');
    } catch {
      onToast('浏览器剪贴板受限，请直接点击下载 .md 文件');
    }
  };

  const handleDownloadMd = () => {
    const md = formatRespecChecklistMarkdown(report, completedIds, skills);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.scenarioName.replace(/[\\/:*?"<>|]/g, '_') || 'respec-checklist'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('已下载洗点清单 .md');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h3 className="font-editorial text-[17px] text-slate-900">
            洗点执行清单
          </h3>
          <span className="font-mono-tech text-[11px] text-slate-400">
            已完成 {doneCount} / {total}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyMd}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-white/70 px-2.5 text-[11px] text-slate-600 ring-1 ring-[var(--glass-border)] hover:bg-white hover:text-slate-900"
          >
            <Copy size={11} />
            <span>复制</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-white/70 px-2.5 text-[11px] text-slate-600 ring-1 ring-[var(--glass-border)] hover:bg-white hover:text-slate-900"
          >
            <Download size={11} />
            <span>导出 .md</span>
          </button>
        </div>
      </div>

      <HairlineMeter value={doneCount} max={total} />

      <div className="thin-scroll max-h-[44vh] space-y-5 overflow-y-auto pr-1">
        {groups.map((grp) => (
          <div key={grp.title}>
            <p className="font-mono-tech mb-2 text-[10px] tracking-[0.18em] text-slate-400 uppercase">
              {grp.title} · {grp.items.length}
            </p>
            <div className="divide-y divide-[var(--glass-border)] rounded-2xl bg-white/45 ring-1 ring-[var(--glass-border)]">
              {grp.items.map((action) => {
                const checked = completedIds.includes(action.id);
                const cap = scenarioCaptains[action.captainId];
                const build =
                  action.shipClass && cap ? cap.builds[action.shipClass] : undefined;

                return (
                  <div
                    key={action.id}
                    onClick={() => onToggleCompleted(action.id)}
                    className={`flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-900/[0.025] ${
                      checked ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="pt-0.5">
                      <Checkbox
                        checked={checked}
                        onChange={() => onToggleCompleted(action.id)}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        {action.shipClass && (
                          <ShipClassIcon
                            type={action.shipClass}
                            size={14}
                            className="text-slate-400"
                          />
                        )}
                        <span
                          className={`inline-flex items-center gap-1 font-medium text-slate-900 ${
                            checked ? 'line-through' : ''
                          }`}
                        >
                          {cap && (
                            <CaptainMark rank={cap.rank} favorite={cap.favorite} size={13} />
                          )}
                          <span className="truncate">{cleanCaptainName(action.captainName)}</span>
                        </span>
                        {action.shipName && (
                          <span className="text-[12px] text-slate-500">
                            · {action.shipName}
                          </span>
                        )}
                      </div>

                      <p className="text-[12px] text-slate-600">{action.summary}</p>

                      {build && (build.label || build.note) && (
                        <BuildTag
                          label={build.label}
                          note={build.note}
                          size="md"
                          className="pt-0.5"
                        />
                      )}

                      {((action.removedSkillIds?.length ?? 0) > 0 ||
                        (action.addedSkillIds?.length ?? 0) > 0) && (
                        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                          {action.removedSkillIds?.map((sid) => (
                            <span
                              key={`rm-${sid}`}
                              className="rounded-full bg-slate-900/[0.04] px-2 py-0.5 text-slate-400 line-through"
                            >
                              {skills.skillsById[sid]?.nameZh ?? sid}
                            </span>
                          ))}
                          {action.addedSkillIds?.map((sid) => (
                            <span
                              key={`add-${sid}`}
                              className="rounded-full bg-slate-900/[0.06] px-2 py-0.5 text-slate-900 font-medium"
                            >
                              + {skills.skillsById[sid]?.nameZh ?? sid}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
