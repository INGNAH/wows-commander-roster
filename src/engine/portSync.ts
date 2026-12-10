import { SHIP_NATIONS } from '@shared/constants';
import type { ShipClass, ShipNation } from '@shared/types';
import type {
  Captain,
  ExcludedShipRecord,
  PortSyncAddedItem,
  PortSyncDepartedItem,
  PortSyncExcludedMatchItem,
  PortSyncMatchedItem,
  PortSyncPreferences,
  PortSyncPreview,
  PortSyncRules,
  RosterShip,
  ShipCatalogEntry,
} from '@/types/domain';
import {
  buildShipMatchSignature,
  findCatalogShipBySignature,
  normalizeShipNameForMatch,
} from '@/engine/shipCatalog';

export const PORT_SYNC_PREFS_KEY = 'portalis_wg_sync_prefs_v1';

export const DEFAULT_PORT_SYNC_RULES: PortSyncRules = {
  minPremiumTier: 7,
  minSpecialTier: 7,
  minSilverTier: 10,
};

const NATION_ORDER = new Map<ShipNation, number>(
  SHIP_NATIONS.map((n, idx) => [n.id, idx]),
);

const CLASS_ORDER: ShipClass[] = [
  'Battleship',
  'Cruiser',
  'Destroyer',
  'AirCarrier',
  'Submarine',
];

function clampTierRule(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? Math.floor(value) : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(12, num));
}

export function createDefaultSyncPreferences(): PortSyncPreferences {
  return {
    applicationId: '',
    accessToken: '',
    accountId: '',
    nickname: '',
    expiresAt: null,
    rules: { ...DEFAULT_PORT_SYNC_RULES },
    whitelistWgShipIds: [],
  };
}

export function readPortSyncPreferences(): PortSyncPreferences {
  const defaults = createDefaultSyncPreferences();
  try {
    const raw = globalThis.localStorage?.getItem(PORT_SYNC_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PortSyncPreferences>;
    if (!parsed || typeof parsed !== 'object') return defaults;
    const rawRules = parsed.rules ?? ({} as Partial<PortSyncRules>);
    const whitelist = Array.isArray(parsed.whitelistWgShipIds)
      ? [...new Set(parsed.whitelistWgShipIds.map(Number).filter((id) => Number.isFinite(id)))]
      : [];
    return {
      applicationId: typeof parsed.applicationId === 'string' ? parsed.applicationId : '',
      accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : '',
      accountId: typeof parsed.accountId === 'string' ? parsed.accountId : '',
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname : '',
      expiresAt: typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt) ? parsed.expiresAt : null,
      rules: {
        minPremiumTier: clampTierRule(rawRules.minPremiumTier, DEFAULT_PORT_SYNC_RULES.minPremiumTier),
        minSpecialTier: clampTierRule(rawRules.minSpecialTier, DEFAULT_PORT_SYNC_RULES.minSpecialTier),
        minSilverTier: clampTierRule(rawRules.minSilverTier, DEFAULT_PORT_SYNC_RULES.minSilverTier),
      },
      whitelistWgShipIds: whitelist,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
    };
  } catch {
    return defaults;
  }
}

export function writePortSyncPreferences(prefs: PortSyncPreferences): void {
  try {
    globalThis.localStorage?.setItem(PORT_SYNC_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota or privacy mode errors
  }
}

export function makeExcludedShipKey(ship: {
  wgShipId?: number;
  nation: ShipNation;
  tier: number;
  type: ShipClass;
  name: string;
}): string {
  if (typeof ship.wgShipId === 'number' && Number.isFinite(ship.wgShipId)) {
    return `wg:${ship.wgShipId}`;
  }
  return `sig:${buildShipMatchSignature(ship)}`;
}

export function createExcludedShipRecord(
  ship: RosterShip,
  excludedAt = new Date().toISOString(),
): ExcludedShipRecord {
  const catalogMatch =
    ship.wgShipId !== undefined ? undefined : findCatalogShipBySignature(ship);
  const wgShipId = ship.wgShipId ?? catalogMatch?.wgShipId;
  return {
    key: makeExcludedShipKey({
      wgShipId,
      nation: ship.nation,
      tier: ship.tier,
      type: ship.type,
      name: ship.name,
    }),
    ...(wgShipId !== undefined ? { wgShipId } : {}),
    nation: ship.nation,
    name: ship.name,
    tier: ship.tier,
    type: ship.type,
    category: ship.category,
    excludedAt,
  };
}

export function isShipExcluded(
  candidate: {
    wgShipId?: number;
    nation: ShipNation;
    tier: number;
    type: ShipClass;
    name: string;
  },
  excludedShips: readonly ExcludedShipRecord[],
): ExcludedShipRecord | undefined {
  const candSig = buildShipMatchSignature(candidate);
  for (const record of excludedShips) {
    if (
      candidate.wgShipId !== undefined &&
      record.wgShipId !== undefined &&
      candidate.wgShipId === record.wgShipId
    ) {
      return record;
    }
    const recSig = buildShipMatchSignature(record);
    if (recSig === candSig) {
      return record;
    }
  }
  return undefined;
}

export function shipMeetsSyncRules(
  ship: Pick<ShipCatalogEntry, 'tier' | 'category'>,
  rules: PortSyncRules,
): boolean {
  if (ship.category === 'premium') return ship.tier >= rules.minPremiumTier;
  if (ship.category === 'special') return ship.tier >= rules.minSpecialTier;
  return ship.tier >= rules.minSilverTier;
}

export function shouldIncludeShip(
  ship: Pick<ShipCatalogEntry, 'wgShipId' | 'tier' | 'category'>,
  rules: PortSyncRules,
  whitelistWgShipIds: ReadonlySet<number>,
): { included: boolean; viaWhitelist: boolean } {
  if (shipMeetsSyncRules(ship, rules)) {
    return { included: true, viaWhitelist: false };
  }
  if (whitelistWgShipIds.has(ship.wgShipId)) {
    return { included: true, viaWhitelist: true };
  }
  return { included: false, viaWhitelist: false };
}

function slugifyShipName(name: string): string {
  const slug = name
    .trim()
    .replace(/[^a-zA-Z0-9\u4e00-\u9fff]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return slug || 'ship';
}

export function findExistingRosterShip(
  existingShips: Record<string, RosterShip>,
  catalogShip: Pick<ShipCatalogEntry, 'wgShipId' | 'nation' | 'tier' | 'type' | 'nameZhSg'>,
): RosterShip | undefined {
  const ships = Object.values(existingShips);
  const byId = ships.find((s) => s.wgShipId !== undefined && s.wgShipId === catalogShip.wgShipId);
  if (byId) return byId;

  const targetSig = buildShipMatchSignature({
    nation: catalogShip.nation,
    tier: catalogShip.tier,
    type: catalogShip.type,
    name: catalogShip.nameZhSg,
  });
  return ships.find((s) => buildShipMatchSignature(s) === targetSig);
}

export function createRosterShipFromCatalog(
  entry: ShipCatalogEntry,
  existingShips: Record<string, RosterShip>,
): RosterShip {
  const baseId = `ship_${entry.nation}_${slugifyShipName(entry.nameZhSg)}`;
  let id = baseId;
  if (existingShips[id]) {
    id = `${baseId}_${entry.wgShipId}`;
  }
  let counter = 2;
  while (existingShips[id]) {
    id = `${baseId}_${entry.wgShipId}_${counter}`;
    counter += 1;
  }

  return {
    id,
    wgShipId: entry.wgShipId,
    nation: entry.nation,
    name: entry.nameZhSg,
    tier: entry.tier,
    type: entry.type,
    category: entry.category,
    assignedCaptainId: null,
    role: '',
    upgradeNote: '',
    frequency: '',
    note: '',
  };
}

function compareShipOrder(
  a: { nation: ShipNation; tier: number; type: ShipClass; name: string },
  b: { nation: ShipNation; tier: number; type: ShipClass; name: string },
): number {
  return (
    (NATION_ORDER.get(a.nation) ?? 99) - (NATION_ORDER.get(b.nation) ?? 99) ||
    b.tier - a.tier ||
    CLASS_ORDER.indexOf(a.type) - CLASS_ORDER.indexOf(b.type) ||
    a.name.localeCompare(b.name, 'zh-Hans-CN')
  );
}

export function computePortSyncPreview(params: {
  existingShips: Record<string, RosterShip>;
  wgGarageShips: ShipCatalogEntry[];
  rules: PortSyncRules;
  whitelistWgShipIds: readonly number[];
  excludedShips: readonly ExcludedShipRecord[];
  fallbackApiCount?: number;
  fetchedAt?: string;
}): PortSyncPreview {
  const {
    existingShips,
    wgGarageShips,
    rules,
    whitelistWgShipIds,
    excludedShips,
    fallbackApiCount = 0,
    fetchedAt = new Date().toISOString(),
  } = params;

  const whitelistSet = new Set<number>(whitelistWgShipIds);

  // Deduplicate WG garage ships by wgShipId
  const uniqueWgMap = new Map<number, ShipCatalogEntry>();
  for (const s of wgGarageShips) {
    if (!uniqueWgMap.has(s.wgShipId)) {
      uniqueWgMap.set(s.wgShipId, s);
    }
  }
  const uniqueWgShips = [...uniqueWgMap.values()];

  const claimedWgIds = new Set<number>();
  const matchedExistingIds = new Set<string>();
  const matched: PortSyncMatchedItem[] = [];
  const belowRuleExisting: RosterShip[] = [];

  const existingList = Object.values(existingShips);

  // Pass 1: Match by wgShipId
  for (const existing of existingList) {
    if (existing.wgShipId === undefined) continue;
    const wgShip = uniqueWgMap.get(existing.wgShipId);
    if (!wgShip || claimedWgIds.has(wgShip.wgShipId)) continue;

    claimedWgIds.add(wgShip.wgShipId);
    matchedExistingIds.add(existing.id);

    const inc = shouldIncludeShip(wgShip, rules, whitelistSet);
    const belowCurrentRules = !inc.included;
    matched.push({
      existingShip: existing,
      wgShip,
      backfillsWgShipId: false,
      updatesName:
        normalizeShipNameForMatch(existing.name) !==
          normalizeShipNameForMatch(wgShip.nameZhSg) ||
        existing.name !== wgShip.nameZhSg,
      belowCurrentRules,
    });
    if (belowCurrentRules) {
      belowRuleExisting.push(existing);
    }
  }

  // Pass 2: Match remaining existing ships by nation + tier + type + normalized name
  const unclaimedBySig = new Map<string, ShipCatalogEntry[]>();
  for (const wgShip of uniqueWgShips) {
    if (claimedWgIds.has(wgShip.wgShipId)) continue;
    const sig = buildShipMatchSignature({
      nation: wgShip.nation,
      tier: wgShip.tier,
      type: wgShip.type,
      name: wgShip.nameZhSg,
    });
    const bucket = unclaimedBySig.get(sig);
    if (bucket) {
      bucket.push(wgShip);
    } else {
      unclaimedBySig.set(sig, [wgShip]);
    }
  }

  for (const existing of existingList) {
    if (matchedExistingIds.has(existing.id)) continue;
    const sig = buildShipMatchSignature(existing);
    const bucket = unclaimedBySig.get(sig);
    if (!bucket || bucket.length === 0) continue;

    // Prefer exact category match when multiple candidates share signature
    let pickIdx = bucket.findIndex(
      (w) => !claimedWgIds.has(w.wgShipId) && w.category === existing.category,
    );
    if (pickIdx < 0) {
      pickIdx = bucket.findIndex((w) => !claimedWgIds.has(w.wgShipId));
    }
    if (pickIdx < 0) continue;

    const wgShip = bucket[pickIdx];
    claimedWgIds.add(wgShip.wgShipId);
    matchedExistingIds.add(existing.id);

    const inc = shouldIncludeShip(wgShip, rules, whitelistSet);
    const belowCurrentRules = !inc.included;
    matched.push({
      existingShip: existing,
      wgShip,
      backfillsWgShipId: existing.wgShipId !== wgShip.wgShipId,
      updatesName: existing.name !== wgShip.nameZhSg,
      belowCurrentRules,
    });
    if (belowCurrentRules) {
      belowRuleExisting.push(existing);
    }
  }

  // Departed ships: in local roster, not matched in WG in_garage=1
  const departed: PortSyncDepartedItem[] = [];
  for (const existing of existingList) {
    if (matchedExistingIds.has(existing.id)) continue;
    const meetsRules =
      shipMeetsSyncRules(existing, rules) ||
      (existing.wgShipId !== undefined && whitelistSet.has(existing.wgShipId));
    if (meetsRules) {
      departed.push({
        existingShip: existing,
        reason: 'not_in_garage',
        defaultSelected: true,
      });
    } else {
      // Historical low-tier ship (e.g. old T7-9 silver ship) — preserved by default!
      departed.push({
        existingShip: existing,
        reason: 'below_rules',
        defaultSelected: false,
      });
    }
  }

  // Newly added ships & excluded matches from unclaimed WG garage ships
  const added: PortSyncAddedItem[] = [];
  const excludedMatches: PortSyncExcludedMatchItem[] = [];

  for (const wgShip of uniqueWgShips) {
    if (claimedWgIds.has(wgShip.wgShipId)) continue;
    const inc = shouldIncludeShip(wgShip, rules, whitelistSet);
    if (!inc.included) continue;

    const excluded = isShipExcluded(
      {
        wgShipId: wgShip.wgShipId,
        nation: wgShip.nation,
        tier: wgShip.tier,
        type: wgShip.type,
        name: wgShip.nameZhSg,
      },
      excludedShips,
    );

    if (excluded) {
      excludedMatches.push({ excluded, wgShip });
    } else {
      added.push({
        catalogShip: wgShip,
        viaWhitelist: inc.viaWhitelist,
        defaultSelected: true,
      });
    }
  }

  added.sort((a, b) =>
    compareShipOrder(
      { ...a.catalogShip, name: a.catalogShip.nameZhSg },
      { ...b.catalogShip, name: b.catalogShip.nameZhSg },
    ),
  );
  departed.sort((a, b) => compareShipOrder(a.existingShip, b.existingShip));
  belowRuleExisting.sort((a, b) => compareShipOrder(a, b));
  excludedMatches.sort((a, b) =>
    compareShipOrder(
      { ...a.wgShip, name: a.wgShip.nameZhSg },
      { ...b.wgShip, name: b.wgShip.nameZhSg },
    ),
  );

  const backfillWgIdCount = matched.filter((m) => m.backfillsWgShipId).length;

  return {
    fetchedAt,
    totalInGarageCount: uniqueWgShips.length,
    matchedCount: matched.length,
    backfillWgIdCount,
    added,
    matched,
    departed,
    belowRuleExisting,
    excludedMatches,
    fallbackApiCount,
    inGarageShips: uniqueWgShips,
  };
}

export interface PortSyncApplySelection {
  addedWgIds: ReadonlySet<number>;
  removedShipIds: ReadonlySet<string>;
  restoredWgIds: ReadonlySet<number>;
  normalizeMatchedNames?: boolean;
}

export interface PortSyncMergeResult {
  nextCaptains: Record<string, Captain>;
  nextShips: Record<string, RosterShip>;
  nextExcluded: ExcludedShipRecord[];
  summary: {
    addedCount: number;
    removedCount: number;
    restoredCount: number;
    backfilledCount: number;
  };
}

export function buildMergedRosterFromSync(params: {
  currentCaptains: Record<string, Captain>;
  currentShips: Record<string, RosterShip>;
  currentExcluded: readonly ExcludedShipRecord[];
  preview: PortSyncPreview;
  selection: PortSyncApplySelection;
}): PortSyncMergeResult {
  const { currentCaptains, currentShips, currentExcluded, preview, selection } = params;
  const nextCaptains = structuredClone(currentCaptains);
  const nextShips = structuredClone(currentShips);
  let nextExcluded = structuredClone([...currentExcluded]);

  let backfilledCount = 0;
  let addedCount = 0;
  let removedCount = 0;
  let restoredCount = 0;

  // 1. Backfill wgShipId (and optionally official zh_sg name) on matched ships without touching user assignments/notes
  for (const m of preview.matched) {
    const existing = nextShips[m.existingShip.id];
    if (!existing) continue;
    if (selection.removedShipIds.has(existing.id)) continue;

    if (existing.wgShipId !== m.wgShip.wgShipId) {
      existing.wgShipId = m.wgShip.wgShipId;
      backfilledCount += 1;
    }
    if (selection.normalizeMatchedNames && existing.name !== m.wgShip.nameZhSg) {
      existing.name = m.wgShip.nameZhSg;
    }
  }

  // 2. Remove selected departed / below-rule ships and cleanly clear captain silver bindings (silver ships only)
  for (const shipId of selection.removedShipIds) {
    const removed = nextShips[shipId];
    if (!removed) continue;
    delete nextShips[shipId];
    removedCount += 1;
    if (removed.category === 'silver') {
      for (const captain of Object.values(nextCaptains)) {
        if (captain.boundSilverShipId === shipId) {
          captain.boundSilverShipId = null;
        }
      }
    }
  }

  // 3. Add selected new ships
  for (const item of preview.added) {
    if (!selection.addedWgIds.has(item.catalogShip.wgShipId)) continue;
    if (findExistingRosterShip(nextShips, item.catalogShip)) continue;
    const created = createRosterShipFromCatalog(item.catalogShip, nextShips);
    nextShips[created.id] = created;
    addedCount += 1;
  }

  // 4. Restore selected excluded ships and remove them from exclusion list
  const restoredExcludedKeys = new Set<string>();
  for (const item of preview.excludedMatches) {
    if (!selection.restoredWgIds.has(item.wgShip.wgShipId)) continue;
    restoredExcludedKeys.add(item.excluded.key);
    if (!findExistingRosterShip(nextShips, item.wgShip)) {
      const created = createRosterShipFromCatalog(item.wgShip, nextShips);
      nextShips[created.id] = created;
      restoredCount += 1;
    }
  }

  if (restoredExcludedKeys.size > 0) {
    nextExcluded = nextExcluded.filter((rec) => !restoredExcludedKeys.has(rec.key));
  }

  return {
    nextCaptains,
    nextShips,
    nextExcluded,
    summary: {
      addedCount,
      removedCount,
      restoredCount,
      backfilledCount,
    },
  };
}

export function formatPortUpdatedTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
