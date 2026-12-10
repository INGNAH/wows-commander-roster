import type { CaptainRank } from '@/types/domain';

/** Strip leading Unicode rank markers (★ / ☆ / ✦) stored in legacy names */
export function cleanCaptainName(rawName: string): string {
  return rawName.replace(/^[★☆✦⭐]\s*/u, '').trim();
}

/**
 * Uniform 13x13 monochrome deep-ink (#0f172a) insignia:
 * - legendary: solid 5-point star
 * - seasoned: solid diamond (菱形)
 * - favorite (optional): solid heart (爱心)
 * Always sits inside a consistent alignment slot so columns never shift.
 */
export function CaptainMark({
  rank,
  favorite = false,
  size = 13,
  className = '',
}: {
  rank: CaptainRank;
  favorite?: boolean;
  size?: number;
  className?: string;
}) {
  const showRank = rank === 'legendary' || rank === 'seasoned';
  if (!showRank && !favorite) return null;

  return (
    <span className={`inline-flex shrink-0 items-center gap-0.5 text-slate-900 ${className}`}>
      {rank === 'legendary' && (
        <svg
          aria-label="传奇舰长"
          width={size}
          height={size}
          viewBox="0 0 16 16"
          fill="currentColor"
          className="block shrink-0"
        >
          <path d="M8 1L10.15 5.36L14.96 6.06L11.48 9.45L12.3 14.24L8 11.98L3.7 14.24L4.52 9.45L1.04 6.06L5.85 5.36L8 1Z" />
        </svg>
      )}
      {rank === 'seasoned' && (
        <svg
          aria-label="老练舰长"
          width={size}
          height={size}
          viewBox="0 0 16 16"
          fill="currentColor"
          className="block shrink-0"
        >
          <path d="M8 1.2L14.8 8L8 14.8L1.2 8L8 1.2Z" />
        </svg>
      )}
      {favorite && (
        <svg
          aria-label="喜爱舰长"
          width={size}
          height={size}
          viewBox="0 0 16 16"
          fill="currentColor"
          className="block shrink-0"
        >
          <path d="M8 14.2S1.5 10.1 1.5 5.6A3.45 3.45 0 0 1 8 3.85A3.45 3.45 0 0 1 14.5 5.6C14.5 10.1 8 14.2 8 14.2Z" />
        </svg>
      )}
    </span>
  );
}
