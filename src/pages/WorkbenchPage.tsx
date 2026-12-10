import { useEffect, useMemo, useState } from 'react';
import { NATION_LABEL_MAP } from '@shared/constants';
import type { ShipClass, ShipNation } from '@shared/types';
import type { Captain, RosterShip } from '@/types/domain';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { cleanCaptainName } from '@/components/CaptainMark';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';
import { ShipListPane } from '@/components/workbench/ShipListPane';
import {
  formatTieredShipName,
  getEffectiveShipNote,
  ShipDetailDrawer,
} from '@/components/workbench/ShipDetailDrawer';

export interface WorkbenchPageProps {
  nation: ShipNation;
  targetShipRequest?: { shipId: string; nonce: number } | null;
  onOpenCaptainSettings: (captainId: string, shipClass: ShipClass) => void;
  onToast: (message: string, opts?: { undoable?: boolean }) => void;
}

type ClassFilter = 'all' | ShipClass;
type StatusFilter = 'all' | 'assigned' | 'open';

const CLASS_ITEMS: Array<{ value: ClassFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'Battleship', label: 'BB' },
  { value: 'Cruiser', label: 'CA' },
  { value: 'Destroyer', label: 'DD' },
  { value: 'AirCarrier', label: 'CV' },
  { value: 'Submarine', label: 'SS' },
];

const STATUS_ITEMS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'assigned', label: '已分配' },
  { value: 'open', label: '待分配' },
];

export function WorkbenchPage({
  nation,
  targetShipRequest,
  onOpenCaptainSettings,
  onToast,
}: WorkbenchPageProps) {
  const store = useRosterStore();
  const { captains, ships } = getActiveRoster(store);

  const [classFilter, setClassFilter] = useState<ClassFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedShipId, setSelectedShipId] = useState<string | null>(null);

  const [pendingSilverRebind, setPendingSilverRebind] = useState<{
    ship: RosterShip;
    captain: Captain;
    previousNames: string[];
    oldSilverShips: RosterShip[];
  } | null>(null);

  const [pendingDeleteShip, setPendingDeleteShip] = useState<RosterShip | null>(null);

  // Close drawer when switching nation unless targetShipRequest points to a ship in this nation
  useEffect(() => {
    if (selectedShipId && ships[selectedShipId]?.nation !== nation) {
      setSelectedShipId(null);
    }
  }, [nation, selectedShipId, ships]);

  // Handle cross-view jump-to-ship requests from Captain Settings
  useEffect(() => {
    if (!targetShipRequest) return;
    const target = ships[targetShipRequest.shipId];
    if (!target || target.nation !== nation) return;
    setClassFilter('all');
    setStatusFilter('all');
    setQuery('');
    setSelectedShipId(target.id);
    const timer = window.setTimeout(() => {
      document
        .getElementById(`ship-row-${target.id}`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [targetShipRequest, nation, ships]);

  const allShipsList = useMemo(() => Object.values(ships), [ships]);

  const inNation = useMemo(
    () => allShipsList.filter((s) => s.nation === nation),
    [allShipsList, nation],
  );

  const nationCaptains = useMemo(
    () => Object.values(captains).filter((c) => c.nations.includes(nation)),
    [captains, nation],
  );

  const stats = useMemo(() => {
    const total = inNation.length;
    const assigned = inNation.filter((s) => Boolean(s.assignedCaptainId)).length;
    const open = total - assigned;
    const rate = total > 0 ? Math.round((assigned / total) * 100) : 0;
    const usedCapIds = new Set(
      inNation.map((s) => s.assignedCaptainId).filter((id): id is string => Boolean(id)),
    );
    const idleCaptains = Math.max(0, nationCaptains.length - usedCapIds.size);
    return { total, assigned, open, rate, idleCaptains };
  }, [inNation, nationCaptains]);

  const filteredShips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inNation.filter((s) => {
      if (classFilter !== 'all' && s.type !== classFilter) return false;
      if (statusFilter === 'assigned' && !s.assignedCaptainId) return false;
      if (statusFilter === 'open' && s.assignedCaptainId) return false;
      if (q) {
        const capName = s.assignedCaptainId
          ? cleanCaptainName(captains[s.assignedCaptainId]?.name ?? '')
          : '';
        const noteText = getEffectiveShipNote(s);
        const matched =
          s.name.toLowerCase().includes(q) ||
          capName.toLowerCase().includes(q) ||
          noteText.toLowerCase().includes(q);
        if (!matched) return false;
      }
      return true;
    });
  }, [inNation, classFilter, statusFilter, query, captains]);

  const commitSilverAssign = (
    ship: RosterShip,
    captain: Captain,
    oldSilverShips: RosterShip[],
  ) => {
    const nextShips = { ...ships };
    for (const old of oldSilverShips) {
      nextShips[old.id] = { ...old, assignedCaptainId: null };
    }
    nextShips[ship.id] = { ...ship, assignedCaptainId: captain.id };
    store.replaceActiveRoster(
      {
        ...captains,
        [captain.id]: { ...captain, rawBoundShipText: undefined },
      },
      nextShips,
    );
    onToast(`已将「${ship.name}」指派给 ${cleanCaptainName(captain.name)}`, {
      undoable: true,
    });
  };

  const handleSelectCaptain = (ship: RosterShip, captainId: string | null) => {
    if (!captainId) {
      store.assignShipsToCaptain([ship.id], null);
      onToast(`已卸下「${ship.name}」的舰长`, { undoable: true });
      return;
    }

    const captain = captains[captainId];
    if (!captain) return;

    if (ship.category === 'silver') {
      const oldSilverShips = allShipsList.filter(
        (s) =>
          s.category === 'silver' &&
          s.id !== ship.id &&
          (s.assignedCaptainId === captain.id || s.id === captain.boundSilverShipId),
      );
      const prevNames = oldSilverShips.map((s) => s.name);
      if (oldSilverShips.length === 0 && !captain.boundSilverShipId && captain.rawBoundShipText) {
        prevNames.push(captain.rawBoundShipText);
      }
      if (prevNames.length > 0) {
        setPendingSilverRebind({
          ship,
          captain,
          previousNames: prevNames,
          oldSilverShips,
        });
        return;
      }
      commitSilverAssign(ship, captain, []);
      return;
    }

    store.assignShipsToCaptain([ship.id], captain.id);
    onToast(`已将「${ship.name}」指派给 ${cleanCaptainName(captain.name)}`, {
      undoable: true,
    });
  };

  const handleSaveNote = (shipId: string, note: string) => {
    store.updateShip(shipId, {
      note,
      desiredBuildTag: undefined,
      role: '',
      upgradeNote: '',
    });
  };

  const selectedShip = selectedShipId ? ships[selectedShipId] ?? null : null;

  const deleteShipDialogDescription = useMemo(() => {
    if (!pendingDeleteShip) return '';
    const assignedCap = pendingDeleteShip.assignedCaptainId
      ? captains[pendingDeleteShip.assignedCaptainId] ?? null
      : null;
    const isSilver = pendingDeleteShip.category === 'silver';
    const boundCap = isSilver
      ? Object.values(captains).find(
          (c) => c.boundSilverShipId === pendingDeleteShip.id,
        ) ?? null
      : null;
    const affectedCap = boundCap ?? assignedCap;

    if (affectedCap) {
      const capName = cleanCaptainName(affectedCap.name);
      const relationText = isSilver ? '银币船训练绑定' : '舰长指派关联';
      return `删除后将自动解除与舰长「${capName}」的${relationText}，并将该战舰记入同步排除名单（避免下次 WG 同步自动加回，可随时按 Ctrl+Z 撤销或在同步弹窗中移出）。`;
    }
    return `确认将「${formatTieredShipName(pendingDeleteShip)}」从港口移除？该战舰将记入同步排除名单，避免下次同步 WG 港口时自动加回（可随时按 Ctrl+Z 撤销）。`;
  }, [pendingDeleteShip, captains]);

  return (
    <div
      className={`transition-[padding] duration-200 ease-out ${
        selectedShip ? 'xl:pr-[396px]' : ''
      }`}
    >
      {/* Header */}
      <header className="page-head">
        <div>
          <h2>{NATION_LABEL_MAP[nation]}</h2>
          <div className="meta">
            {stats.total} 艘在港战舰 · {nationCaptains.length} 位舰长
          </div>
        </div>

        <div className="stats">
          <div className="stat">
            <b>{stats.rate}%</b>
            <span>分配率</span>
          </div>
          <div className="stat">
            <b>{stats.assigned}</b>
            <span>已分配</span>
          </div>
          <div className={`stat ${stats.open > 0 ? 'warn' : ''}`}>
            <b>{stats.open}</b>
            <span>待分配</span>
          </div>
          <div className="stat">
            <b>{stats.idleCaptains}</b>
            <span>空闲舰长</span>
          </div>
        </div>
      </header>

      {/* Toolbar */}
      <div className="toolbar">
        <div className="seg" role="group" aria-label="按舰种筛选">
          {CLASS_ITEMS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={classFilter === item.value ? 'on' : ''}
              onClick={() => setClassFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="seg" role="group" aria-label="按分配状态筛选">
          {STATUS_ITEMS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={statusFilter === item.value ? 'on' : ''}
              onClick={() => setStatusFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          aria-label="搜索舰船、舰长或备注"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索舰船、舰长或备注"
          className="paper-input search-input"
        />
      </div>

      {/* Tier-Grouped Ship List */}
      <ShipListPane
        ships={filteredShips}
        captains={captains}
        selectedShipId={selectedShip?.id ?? null}
        onSelectShip={(sid) => setSelectedShipId(sid)}
      />

      {/* Right Slide-Out 3-Section Ship Detail Drawer */}
      <ShipDetailDrawer
        ship={selectedShip}
        nationCaptains={nationCaptains}
        allShips={ships}
        hasActiveModal={pendingSilverRebind !== null || pendingDeleteShip !== null}
        onClose={() => setSelectedShipId(null)}
        onSelectCaptain={handleSelectCaptain}
        onSaveNote={handleSaveNote}
        onOpenCaptainSettings={(cid, cls) => {
          setSelectedShipId(null);
          onOpenCaptainSettings(cid, cls);
        }}
        onRequestDeleteShip={(ship) => setPendingDeleteShip(ship)}
      />

      {/* Silver Ship Rebind Confirm Dialog */}
      <ConfirmDialog
        open={pendingSilverRebind !== null}
        title={`换绑银币船至「${pendingSilverRebind?.ship.name ?? ''}」？`}
        description={`「${cleanCaptainName(pendingSilverRebind?.captain.name ?? '')}」当前已绑定银币船「${pendingSilverRebind?.previousNames.join('、') ?? ''}」。每名舰长只能绑定 1 艘银币船，确认后原银币船将自动解绑（可随时按 Ctrl+Z 撤销）。`}
        confirmLabel="确认换绑"
        onCancel={() => setPendingSilverRebind(null)}
        onConfirm={() => {
          if (pendingSilverRebind) {
            commitSilverAssign(
              pendingSilverRebind.ship,
              pendingSilverRebind.captain,
              pendingSilverRebind.oldSilverShips,
            );
            setPendingSilverRebind(null);
          }
        }}
      />

      {/* Delete Ship Confirm Dialog */}
      <ConfirmDialog
        open={pendingDeleteShip !== null}
        title={`删除战舰「${pendingDeleteShip ? formatTieredShipName(pendingDeleteShip) : ''}」？`}
        description={deleteShipDialogDescription}
        confirmLabel="确认删除"
        danger
        onCancel={() => setPendingDeleteShip(null)}
        onConfirm={() => {
          if (!pendingDeleteShip) return;
          const targetName = pendingDeleteShip.name;
          store.deleteShip(pendingDeleteShip.id);
          setPendingDeleteShip(null);
          setSelectedShipId(null);
          onToast(`已删除「${targetName}」并加入同步排除名单`, { undoable: true });
        }}
      />
    </div>
  );
}
