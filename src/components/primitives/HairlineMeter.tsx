interface HairlineMeterProps {
  value: number;
  max: number;
  danger?: boolean;
  className?: string;
}

export function HairlineMeter({
  value,
  max,
  danger = false,
  className = '',
}: HairlineMeterProps) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  return (
    <div
      className={`relative h-[3px] w-full overflow-hidden rounded-full bg-slate-900/[0.08] ${className}`}
    >
      <div
        className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ${
          danger ? 'bg-red-600' : 'bg-slate-800'
        }`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

interface SegmentedPointMeterProps {
  used: number;
  limit: number;
  totalSlots?: number;
  className?: string;
}

export function SegmentedPointMeter({
  used,
  limit,
  totalSlots = 21,
  className = '',
}: SegmentedPointMeterProps) {
  const slots = Array.from({ length: totalSlots }, (_, i) => i + 1);
  return (
    <div
      className={`flex items-center gap-[3px] ${className}`}
      aria-label={`技能点数 ${used} / ${limit}`}
    >
      {slots.map((idx) => {
        const isUsed = idx <= used;
        const isOverflow = idx <= used && idx > limit;
        const isLockedSlot = idx > limit && !isUsed;
        return (
          <span
            key={idx}
            className={`h-2 flex-1 rounded-[2px] transition-colors duration-200 ${
              isOverflow
                ? 'bg-red-600'
                : isUsed
                  ? 'bg-slate-800'
                  : isLockedSlot
                    ? 'border border-slate-900/[0.07] bg-slate-900/[0.025]'
                    : 'bg-slate-900/[0.09]'
            }`}
          />
        );
      })}
    </div>
  );
}
