import type { ExcludedShipRecord, PortSeedData } from '../types/domain';

export const ROSTER_STORAGE_KEY = 'portalis_commander_roster_v2';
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
