import { CLASS_CODE_MAP, CLASS_LABEL_MAP, NATION_LABEL_MAP } from '@shared/constants';
import type { ShipCategory, ShipClass, ShipNation } from '@shared/types';
import type { ShipCatalogDataset, ShipCatalogEntry } from '@/types/domain';
import rawCatalog from '@/data/ship-catalog.zh-sg.json';

const catalogDataset = rawCatalog as unknown as ShipCatalogDataset;

const CLASS_ORDER: ShipClass[] = [
  'Battleship',
  'Cruiser',
  'Destroyer',
  'AirCarrier',
  'Submarine',
];

const catalogByWgId = new Map<number, ShipCatalogEntry>();
const catalogBySig = new Map<string, ShipCatalogEntry[]>();

export function isRentalCloneName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.startsWith('[') && trimmed.endsWith(']');
}

/**
 * Normalize ship name for resilient alignment between existing Excel/seed names and
 * WG / global.mo zh_sg names (e.g., whitespace, middot variants, full-width symbols, casing).
 * Intentionally preserves `[` and `]` so Clan Battle rental clones like `[蒙大拿]`
 * never collide with the real tech-tree ship `蒙大拿`.
 */
export function normalizeShipNameForMatch(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/[\u00a0\s]+/g, '')
    .replace(/[·•・∙‧．.]/g, '')
    .replace(/[–—－-]/g, '')
    .replace(/[‘’'“”"()（）]/g, '')
    .toLowerCase();
}

export function buildShipMatchSignature(ship: {
  nation: ShipNation;
  tier: number;
  type: ShipClass;
  name: string;
}): string {
  return `${ship.nation}|${ship.tier}|${ship.type}|${normalizeShipNameForMatch(ship.name)}`;
}

for (const ship of catalogDataset.ships) {
  catalogByWgId.set(ship.wgShipId, ship);
  const sig = buildShipMatchSignature({
    nation: ship.nation,
    tier: ship.tier,
    type: ship.type,
    name: ship.nameZhSg,
  });
  const list = catalogBySig.get(sig);
  if (list) {
    list.push(ship);
  } else {
    catalogBySig.set(sig, [ship]);
  }
}

export function getShipCatalogMeta(): Pick<
  ShipCatalogDataset,
  'generatedAt' | 'moSource' | 'source' | 'count'
> {
  return {
    generatedAt: catalogDataset.generatedAt,
    moSource: catalogDataset.moSource,
    source: catalogDataset.source,
    count: catalogDataset.count,
  };
}

export function getAllCatalogShips(): ShipCatalogEntry[] {
  return catalogDataset.ships;
}

export function getCatalogShipByWgId(wgShipId: number): ShipCatalogEntry | undefined {
  return catalogByWgId.get(wgShipId);
}

export function findCatalogShipBySignature(ship: {
  nation: ShipNation;
  tier: number;
  type: ShipClass;
  name: string;
  category?: ShipCategory;
}): ShipCatalogEntry | undefined {
  const sig = buildShipMatchSignature(ship);
  const list = catalogBySig.get(sig);
  if (!list || list.length === 0) return undefined;
  if (list.length === 1) return list[0];

  return (
    list.find(
      (item) =>
        item.nameZhSg === ship.name &&
        (!ship.category || item.category === ship.category),
    ) ??
    list.find((item) => ship.category && item.category === ship.category) ??
    list.find((item) => !isRentalCloneName(item.nameZhSg)) ??
    list[0]
  );
}

export function resolveShipNameZhSg(wgShipId: number, fallbackName: string): string {
  return catalogByWgId.get(wgShipId)?.nameZhSg ?? fallbackName;
}

const TIER_EXACT_TOKENS: Record<number, string[]> = {
  11: ['11', 'xi', '★', '超级', '超级船'],
  10: ['10', 'x'],
  9: ['9', 'ix'],
  8: ['8', 'viii'],
  7: ['7', 'vii'],
  6: ['6', 'vi'],
  5: ['5', 'v'],
  4: ['4', 'iv'],
  3: ['3', 'iii'],
  2: ['2', 'ii'],
  1: ['1', 'i'],
};

const ALL_EXACT_META_TOKENS = new Set<string>([
  ...Object.values(TIER_EXACT_TOKENS).flat(),
  'bb',
  'ca',
  'cl',
  'dd',
  'cv',
  'ss',
]);

/**
 * Search ships across a given pool (defaults to full zh_sg ship catalog).
 * Supports zh_sg name, shipIdStr, nation name, class code/label, and tier.
 */
export function searchCatalogShips(
  query: string,
  options?: {
    pool?: ShipCatalogEntry[];
    nation?: ShipNation | 'all';
    limit?: number;
  },
): ShipCatalogEntry[] {
  const pool = options?.pool ?? catalogDataset.ships;
  const limit = options?.limit ?? 30;
  const nationFilter = options?.nation ?? 'all';
  const trimmed = query.trim();

  if (!trimmed) {
    return [];
  }

  const tokens = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const normalizedWhole = normalizeShipNameForMatch(trimmed);

  const scored: Array<{ ship: ShipCatalogEntry; score: number }> = [];

  for (const ship of pool) {
    if (nationFilter !== 'all' && ship.nation !== nationFilter) continue;

    const normName = normalizeShipNameForMatch(ship.nameZhSg);
    const classCode = CLASS_CODE_MAP[ship.type].toLowerCase();
    const metaTokens = new Set<string>([
      ...(TIER_EXACT_TOKENS[ship.tier] ?? [String(ship.tier)]),
      classCode,
      ...(ship.type === 'Cruiser' ? ['cl'] : []),
      ship.nation.toLowerCase(),
      NATION_LABEL_MAP[ship.nation].toLowerCase(),
    ]);

    const textHaystack = [
      ship.nameZhSg.toLowerCase(),
      normName,
      (ship.shipIdStr ?? '').toLowerCase(),
      NATION_LABEL_MAP[ship.nation].toLowerCase(),
      ship.nation.toLowerCase(),
      CLASS_LABEL_MAP[ship.type].toLowerCase(),
    ].join(' ');

    const allTokensMatch = tokens.every((tok) => {
      if (ALL_EXACT_META_TOKENS.has(tok)) {
        return metaTokens.has(tok) || normName === tok;
      }
      const normTok = normalizeShipNameForMatch(tok);
      return (
        metaTokens.has(tok) ||
        textHaystack.includes(tok) ||
        (normTok.length > 0 && normName.includes(normTok))
      );
    });
    if (!allTokensMatch) continue;

    let score = 0;
    if (normName === normalizedWhole) score += 1000;
    else if (normName.startsWith(normalizedWhole)) score += 500;
    else if (normName.includes(normalizedWhole)) score += 250;
    if (isRentalCloneName(ship.nameZhSg)) score -= 400;
    score += ship.tier * 5;
    if (ship.category === 'premium' || ship.category === 'special') score += 3;

    scored.push({ ship, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.ship.tier - a.ship.tier ||
      CLASS_ORDER.indexOf(a.ship.type) - CLASS_ORDER.indexOf(b.ship.type) ||
      a.ship.nameZhSg.localeCompare(b.ship.nameZhSg, 'zh-Hans-CN'),
  );

  return scored.slice(0, limit).map((item) => item.ship);
}
