import type { Captain, ExcludedShipRecord, PortSeedData } from '../types/domain';
import type { ShipClass } from '../shared/types';

export const ROSTER_STORAGE_KEY = 'portalis_commander_roster_v3';
export interface RosterBackup {
  schemaVersion: number;
  exportedAt: string;
  portUpdatedAt: string;
  captains: PortSeedData['captains'];
  ships: PortSeedData['ships'];
  presets: PortSeedData['presets'];
  audit: PortSeedData['audit'];
  scenarios?: Record<string, unknown>;
  excludedShips?: ExcludedShipRecord[];
}

export interface CaptainsMergePayload {
  kind: 'merge-captains';
  captains: Record<string, Captain>;
}

export interface FullBackupPayload {
  kind: 'full-backup';
  backup: RosterBackup;
}

export type ParsedImportPayload = CaptainsMergePayload | FullBackupPayload;

const ALL_SHIP_CLASSES: ShipClass[] = [
  'Battleship',
  'Cruiser',
  'Destroyer',
  'AirCarrier',
  'Submarine',
];

function normalizeCaptainRecord(raw: unknown): Captain | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<Captain>;
  if (
    typeof obj.id !== 'string' ||
    !obj.id.trim() ||
    typeof obj.name !== 'string' ||
    !obj.name.trim() ||
    !Array.isArray(obj.nations) ||
    obj.nations.length === 0
  ) {
    return null;
  }

  const rawBuilds = (obj.builds ?? {}) as Partial<Captain['builds']>;
  const builds = {} as Captain['builds'];
  for (const cls of ALL_SHIP_CLASSES) {
    const b = rawBuilds[cls];
    builds[cls] = {
      label: typeof b?.label === 'string' ? b.label : '',
      ...(typeof b?.note === 'string' && b.note ? { note: b.note } : {}),
      skillIds: Array.isArray(b?.skillIds)
        ? b.skillIds.filter((s): s is string => typeof s === 'string')
        : [],
      ...(typeof b?.presetId === 'string' && b.presetId ? { presetId: b.presetId } : {}),
      ...(typeof b?.updatedAt === 'string' && b.updatedAt ? { updatedAt: b.updatedAt } : {}),
    };
  }

  const level =
    typeof obj.level === 'number' && Number.isFinite(obj.level)
      ? Math.max(0, Math.min(21, Math.floor(obj.level)))
      : null;

  const rank: Captain['rank'] =
    obj.rank === 'legendary' ||
    obj.rank === 'seasoned' ||
    obj.rank === 'collab' ||
    obj.rank === 'normal'
      ? obj.rank
      : 'normal';

  const normalized: Captain = {
    id: obj.id.trim(),
    name: obj.name.trim(),
    ...(typeof obj.excelName === 'string' && obj.excelName ? { excelName: obj.excelName } : {}),
    nations: [...obj.nations],
    level,
    rank,
    boundSilverShipId:
      typeof obj.boundSilverShipId === 'string' && obj.boundSilverShipId.trim()
        ? obj.boundSilverShipId.trim()
        : null,
    builds,
    priorityWeight:
      typeof obj.priorityWeight === 'number' && Number.isFinite(obj.priorityWeight)
        ? obj.priorityWeight
        : rank === 'legendary'
          ? 1000
          : rank === 'seasoned'
            ? 700
            : rank === 'collab'
              ? 400
              : 200,
    ...(typeof obj.pinned === 'boolean' ? { pinned: obj.pinned } : {}),
    ...(typeof obj.favorite === 'boolean' ? { favorite: obj.favorite } : {}),
    ...(typeof obj.specialProfileId === 'string' && obj.specialProfileId
      ? { specialProfileId: obj.specialProfileId }
      : {}),
    note: typeof obj.note === 'string' ? obj.note : '',
  };

  return normalized;
}

function normalizeCaptainsCollection(raw: unknown): Record<string, Captain> | null {
  if (!raw || typeof raw !== 'object') return null;
  const entries: unknown[] = Array.isArray(raw) ? raw : Object.values(raw);
  const out: Record<string, Captain> = {};
  for (const item of entries) {
    const cap = normalizeCaptainRecord(item);
    if (cap) out[cap.id] = cap;
  }
  return out;
}

export function parseImportPayload(
  raw: string,
  options?: { hasExistingShips?: boolean },
): ParsedImportPayload {
  const value = JSON.parse(raw) as Record<string, unknown>;
  if (!value || typeof value !== 'object') {
    throw new Error('备份文件结构无效');
  }

  const isExplicitCaptainMerge =
    value.importMode === 'merge-captains' || value.mode === 'merge-captains';
  const hasCaptainsField = 'captains' in value && value.captains !== undefined;
  const hasShipsField = 'ships' in value && value.ships !== undefined;

  if (isExplicitCaptainMerge || (hasCaptainsField && !hasShipsField)) {
    const captains = normalizeCaptainsCollection(value.captains);
    if (!captains || Object.keys(captains).length === 0) {
      throw new Error('未在文件中找到有效的舰长数据');
    }
    return { kind: 'merge-captains', captains };
  }

  // Safety guard: if importing a seed/backup whose ships is empty while the user already has ships
  // synced in browser, treat it as a captain-merge so synced ships are never wiped out by accident.
  if (
    hasCaptainsField &&
    hasShipsField &&
    typeof value.ships === 'object' &&
    value.ships !== null &&
    !Array.isArray(value.ships) &&
    Object.keys(value.ships as Record<string, unknown>).length === 0 &&
    options?.hasExistingShips
  ) {
    const captains = normalizeCaptainsCollection(value.captains);
    if (captains && Object.keys(captains).length > 0) {
      return { kind: 'merge-captains', captains };
    }
  }

  return { kind: 'full-backup', backup: parseBackup(raw) };
}
let writeTimer: ReturnType<typeof setTimeout> | undefined;

export function readStoredRoster<T = unknown>(): T | null {
  try {
    const raw = globalThis.localStorage?.getItem(ROSTER_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { schemaVersion?: number; data?: T };
    if (value.schemaVersion !== 1 || !value.data || typeof value.data !== 'object') return null;
    return value.data as T;
  } catch { return null; }
}

export function writeStoredRoster(data: unknown, delayMs = 250): void {
  if (!globalThis.localStorage) return;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    try { globalThis.localStorage.setItem(ROSTER_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, savedAt: new Date().toISOString(), data })); } catch { /* quota or privacy mode */ }
  }, delayMs);
}

export function clearStoredRoster(): void {
  if (writeTimer) clearTimeout(writeTimer);
  try { globalThis.localStorage?.removeItem(ROSTER_STORAGE_KEY); } catch { /* unavailable storage */ }
}

export function makeBackup(data: RosterBackup): string { return JSON.stringify(data, null, 2); }

export function parseBackup(raw: string): RosterBackup {
  const value = JSON.parse(raw) as Partial<RosterBackup>;
  if (!value || typeof value !== 'object' || !value.captains || !value.ships || !Array.isArray(value.presets) || !value.audit) throw new Error('备份文件结构无效');
  return {
    schemaVersion: 1,
    exportedAt: value.exportedAt ?? new Date().toISOString(),
    portUpdatedAt: value.portUpdatedAt ?? '',
    captains: value.captains,
    ships: value.ships,
    presets: value.presets,
    audit: value.audit,
    scenarios: value.scenarios,
    excludedShips: Array.isArray(value.excludedShips) ? value.excludedShips : [],
  };
}
