import type { ShipClass } from '@shared/types';

/**
 * Authentic World of Warships in-game solid silhouette class icons.
 * - Destroyer (DD): sharp filled delta pennant pointing right
 * - Cruiser (CA/CL): filled warship chevron with 1 diagonal hull cut
 * - Battleship (BB): filled warship chevron with 2 diagonal hull cuts
 * - AirCarrier (CV): filled flat-top flight deck silhouette with island
 * - Submarine (SS): filled streamlined submarine silhouette with conning tower
 */
export function ShipClassIcon({
  type,
  size = 18,
  className = '',
}: {
  type: ShipClass;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
    >
      {type === 'Destroyer' && (
        <path d="M3 7.5H15.2L21.5 12L15.2 16.5H3L5.6 12L3 7.5Z" />
      )}
      {type === 'Cruiser' && (
        <path
          fillRule="evenodd"
          d="M2.5 7.5H11.2L8.3 16.5H2.5V7.5ZM12.9 7.5H15.8L21.8 12L15.8 16.5H10L12.9 7.5Z"
        />
      )}
      {type === 'Battleship' && (
        <path
          fillRule="evenodd"
          d="M2 7.5H7.2L4.7 16.5H2V7.5ZM8.9 7.5H12.2L9.7 16.5H6.4L8.9 7.5ZM13.9 7.5H16.2L22 12L16.2 16.5H11.4L13.9 7.5Z"
        />
      )}
      {type === 'AirCarrier' && (
        <path d="M2 10.5H17.5L22 12.6L18.2 16H2.8L2 10.5ZM6.5 7.2H11.5V9.5H6.5V7.2Z" />
      )}
      {type === 'Submarine' && (
        <path d="M2 13.5C2 11.4 4.2 10.2 7.4 10.2H10.2V7.4H13.2V10.2H16.8C19.6 10.2 22 11.6 22 13.5C22 15.2 19.6 16.4 16.8 16.4H6.5C4.1 16.4 2 15.2 2 13.5ZM11.1 5.4H12.3V7.4H11.1V5.4Z" />
      )}
    </svg>
  );
}
