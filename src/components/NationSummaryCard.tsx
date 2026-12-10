import type { KeyboardEvent } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowUpRight, Users } from 'lucide-react';
import { SHIP_CLASSES } from '@shared/constants';
import type { ShipClass, ShipNation } from '@shared/types';
import type { CaptainRank, ValidationSeverity } from '@/types/domain';
import { ShipClassIcon } from '@/components/ShipClassIcon';
import { RANK_META } from '@/components/UI';

/** One 5-class assigned/total slice of a nation's roster. */
export interface NationClassDistribution {
  shipClass: ShipClass;
  assigned: number;
  total: number;
}

/** A legendary / seasoned / collab captain worth surfacing on the card. */
export interface NationFeaturedCaptain {
  id: string;
  name: string;
  rank: CaptainRank;
}

/** Pre-aggregated, pure-data metrics for a single nation. No store dependency. */
export interface NationSummaryMetrics {
  nation: ShipNation;
  /** Chinese nation label, e.g. 美国 */
  label: string;
  /** Abbreviation, e.g. USN */
  code: string;
  shipTotal: number;
  shipAssigned: number;
  captainTotal: number;
  /** May contain fewer than 5 entries; missing classes render as 0/0. */
  classDistribution: NationClassDistribution[];
  featuredCaptains: NationFeaturedCaptain[];
  /** Validation issues (error/warning) belonging to this nation. */
  issueCount: number;
  /** Highest severity among the issues; tints the alert capsule. */
  issueSeverity?: ValidationSeverity;
}

export interface NationSummaryCardProps {
  metrics: NationSummaryMetrics;
  /** Fired with the nation id so the parent can jump to its workbench tab. */
  onClick?: (nation: ShipNation) => void;
  className?: string;
}

const SEVERITY_CHIP: Record<ValidationSeverity, { color: string; chip: string }> = {
  error: { color: '#dc2626', chip: 'border-red-500/30 bg-red-500/10 text-red-700' },
  warning: { color: '#B48A3E', chip: 'border-[#B48A3E]/30 bg-[#B48A3E]/10 text-[#926B24]' },
  info: { color: '#0f172a', chip: 'border-slate-500/30 bg-slate-500/10 text-slate-900' },
};

export function NationSummaryCard({ metrics, onClick, className = '' }: NationSummaryCardProps) {
  const {
    nation,
    label,
    code,
    shipTotal,
    shipAssigned,
    captainTotal,
    classDistribution,
    featuredCaptains,
    issueCount,
    issueSeverity,
  } = metrics;

  const unassigned = Math.max(0, shipTotal - shipAssigned);
  const rate = shipTotal > 0 ? Math.round((shipAssigned / shipTotal) * 100) : 0;
  const distribution = new Map<ShipClass, NationClassDistribution>(
    classDistribution.map((entry) => [entry.shipClass, entry]),
  );
  const visibleCaptains = featuredCaptains.slice(0, 6);
  const extraCaptains = featuredCaptains.length - visibleCaptains.length;
  const tone = SEVERITY_CHIP[issueSeverity ?? 'warning'];

  const activate = () => onClick?.(nation);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={onClick ? { y: -3 } : undefined}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className={`glass-panel rounded-2xl p-4 ${onClick ? 'cursor-pointer' : ''} ${className}`}
      onClick={onClick ? activate : undefined}
      onKeyDown={onClick ? onKeyDown : undefined}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `进入${label}分配工作台` : undefined}
    >
      {/* Nation identity + optional conflict capsule */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-editorial truncate text-lg leading-tight text-slate-900">{label}</h3>
          <p className="font-mono-tech mt-0.5 text-[10px] tracking-[0.2em] text-slate-400">{code}</p>
        </div>
        {issueCount > 0 && (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${tone.chip}`}
            style={{ color: tone.color }}
            title="该系存在规则冲突或告警"
          >
            <AlertTriangle size={11} strokeWidth={2} />
            {issueCount} 告警
          </span>
        )}
        {onClick && <ArrowUpRight size={13} className="shrink-0 text-slate-300" />}
      </div>

      {/* Allocation rate + corner badges */}
      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <p className="font-mono-tech text-[10px] tracking-wider text-slate-400">分配率</p>
          <p className="font-editorial text-3xl leading-none text-[#0f172a]">{rate}%</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <span className="font-mono-tech rounded-md border border-slate-900/8 bg-white/60 px-1.5 py-1 text-[10px] text-slate-600">
            总 <strong className="text-slate-900">{shipTotal}</strong>
          </span>
          <span className="font-mono-tech rounded-md border border-slate-600/20 bg-slate-500/10 px-1.5 py-1 text-[10px] text-slate-800">
            已配 <strong className="text-[#0f172a]">{shipAssigned}</strong>
          </span>
          <span className="font-mono-tech rounded-md border border-slate-900/8 bg-white/60 px-1.5 py-1 text-[10px] text-slate-500">
            未配 <strong className="text-slate-700">{unassigned}</strong>
          </span>
        </div>
      </div>

      {/* Glacier-blue hairline progress */}
      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/[0.07]">
        <motion.div
          className="h-full rounded-full bg-[#0f172a]"
          initial={{ width: 0 }}
          animate={{ width: `${rate}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>

      {/* Captain total + 5-class distribution */}
      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
        <Users size={12} strokeWidth={1.8} />
        <span>舰长</span>
        <strong className="font-mono-tech font-medium text-slate-800">{captainTotal}</strong>
        <span className="mx-1 h-2.5 w-px bg-slate-900/12" />
        <span>5 舰种分布</span>
      </div>
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        {SHIP_CLASSES.map((shipClass) => {
          const slice = distribution.get(shipClass.id);
          const assigned = slice?.assigned ?? 0;
          const total = slice?.total ?? 0;
          return (
            <div
              key={shipClass.id}
              className="glass-panel flex flex-col items-center gap-1 rounded-lg px-1 py-2"
              title={`${shipClass.label} ${assigned}/${total}`}
            >
              <ShipClassIcon type={shipClass.id} size={13} className="text-slate-500" />
              <span className="text-[9px] text-slate-400">{shipClass.shortLabel}</span>
              <span className="font-mono-tech text-[10px] leading-none text-slate-600">
                <strong className={assigned > 0 ? 'text-[#0f172a]' : 'text-slate-400'}>{assigned}</strong>
                <span className="text-slate-300">/</span>
                {total}
              </span>
            </div>
          );
        })}
      </div>

      {/* Legendary / seasoned / collab captain badges */}
      {featuredCaptains.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-900/[0.06] pt-3">
          {visibleCaptains.map((captain) => {
            const meta = RANK_META[captain.rank];
            return (
              <span
                key={captain.id}
                className={`inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] ${meta.badgeClass}`}
                title={`${meta.label}舰长 ${captain.name}`}
              >
                {meta.symbol && <span className="font-mono-tech">{meta.symbol}</span>}
                <span className="truncate">{captain.name}</span>
              </span>
            );
          })}
          {extraCaptains > 0 && (
            <span className="font-mono-tech rounded-full border border-slate-900/8 bg-white/50 px-2 py-0.5 text-[10px] text-slate-400">
              +{extraCaptains}
            </span>
          )}
        </div>
      )}
    </motion.div>
  );
}
