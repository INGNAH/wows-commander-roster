import { useMemo } from 'react';
import { CLASS_CODE_MAP } from '@shared/constants';
import type { ShipClass } from '@shared/types';
import type { Captain, RosterShip } from '@/types/domain';
import { cleanCaptainName } from '@/components/CaptainMark';
import { getEffectiveShipNote, TIER_LABEL } from './ShipDetailDrawer';

const CLASS_ORDER: ShipClass[] = [
  'Battleship',
  'Cruiser',
  'Destroyer',
  'AirCarrier',
  'Submarine',
];

const CAT_SHORT: Record<RosterShip['category'], string> = {
  silver: '银币',
  premium: '金币',
  special: '特种',
};

interface ShipListPaneProps {
  ships: RosterShip[];
  captains: Record<string, Captain>;
  selectedShipId: string | null;
  onSelectShip: (shipId: string) => void;
}

export function ShipListPane({
  ships,
  captains,
  selectedShipId,
  onSelectShip,
}: ShipListPaneProps) {
  const tierGroups = useMemo(() => {
    const tiers = [...new Set(ships.map((s) => s.tier))].sort((a, b) => b - a);
    return tiers.map((tier) => {
      const rows = ships
        .filter((s) => s.tier === tier)
        .sort(
          (a, b) =>
            CLASS_ORDER.indexOf(a.type) - CLASS_ORDER.indexOf(b.type) ||
            a.name.localeCompare(b.name, 'zh'),
        );
      const done = rows.filter((s) => Boolean(s.assignedCaptainId)).length;
      return { tier, rows, done };
    });
  }, [ships]);

  if (ships.length === 0) {
    return <div className="empty-state">没有符合条件的战舰</div>;
  }

  return (
    <div>
      {tierGroups.map(({ tier, rows, done }) => (
        <section key={tier} className="group">
          <h3 className="group-title">
            {TIER_LABEL[tier] ?? tier} 级{' '}
            <em>
              {done}/{rows.length}
            </em>
          </h3>
          <div className="card">
            {rows.map((ship) => {
              const captain = ship.assignedCaptainId
                ? captains[ship.assignedCaptainId]
                : null;
              const isSelected = selectedShipId === ship.id;
              const noteLine = getEffectiveShipNote(ship).split(/\r?\n/)[0]?.trim() ?? '';

              return (
                <button
                  key={ship.id}
                  id={`ship-row-${ship.id}`}
                  data-ship-row={ship.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectShip(ship.id)}
                  className={`ship-row ${isSelected ? 'is-active' : ''}`}
                >
                  <span className="cls-code">{CLASS_CODE_MAP[ship.type]}</span>

                  <span className="flex min-w-0 items-baseline gap-2.5 pr-3">
                    <span className="shrink-0 font-medium text-[var(--ink)]">
                      {ship.name}
                    </span>
                    {noteLine && (
                      <span className="truncate text-[12px] text-[var(--faint)]">
                        {noteLine}
                      </span>
                    )}
                  </span>

                  <span className={`cat-label ${ship.category}`}>
                    {CAT_SHORT[ship.category]}
                  </span>

                  {captain ? (
                    <span className="cap-cell">
                      <span
                        className={`cap-dot ${
                          captain.rank === 'legendary' ? 'legendary' : ''
                        }`}
                      />
                      <span className="truncate text-[var(--ink)]">
                        {cleanCaptainName(captain.name)}
                      </span>
                      {captain.rank === 'legendary' && (
                        <span className="tag gold">传奇</span>
                      )}
                      {captain.rank === 'seasoned' && (
                        <span className="tag">老练</span>
                      )}
                    </span>
                  ) : (
                    <span className="cap-cell none">
                      <span className="cap-dot none" />
                      <span>未分配</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
