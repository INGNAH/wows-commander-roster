import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Captain, PortSeedData, RosterShip, ShipCatalogEntry } from '@/types/domain';
import {
  findCatalogShipBySignature,
  getAllCatalogShips,
  getCatalogShipByWgId,
  resolveShipNameZhSg,
  searchCatalogShips,
} from '@/engine/shipCatalog';
import {
  buildMergedRosterFromSync,
  computePortSyncPreview,
  createExcludedShipRecord,
  DEFAULT_PORT_SYNC_RULES,
  readPortSyncPreferences,
  shouldIncludeShip,
  writePortSyncPreferences,
} from '@/engine/portSync';
import {
  buildWgAuthUrl,
  fetchWgPortShips,
  parseWgAuthCallback,
} from '@/engine/wgApi';

const seedPath = resolve(__dirname, '../public/data/port-seed.json');
const seed = JSON.parse(readFileSync(seedPath, 'utf8')) as PortSeedData;

function makeCaptain(id: string, boundSilverShipId: string | null = null): Captain {
  return {
    id,
    name: `★ ${id}`,
    nations: ['usa'],
    level: 21,
    rank: 'legendary',
    boundSilverShipId,
    builds: {
      Battleship: { label: '生存战列', skillIds: ['Battleship:IDS_SKILL_GM_TURN'] },
      Cruiser: { label: '', skillIds: [] },
      Destroyer: { label: '', skillIds: [] },
      AirCarrier: { label: '', skillIds: [] },
      Submarine: { label: '', skillIds: [] },
    },
    priorityWeight: 1000,
    note: '主力舰长',
  };
}

describe('zh_sg ship catalog', () => {
  it('contains full official zh_sg ships and aligns 100% with port-seed.json', () => {
    const all = getAllCatalogShips();
    expect(all.length).toBeGreaterThanOrEqual(1000);

    const seedShips = Object.values(seed.ships);
    let matched = 0;
    for (const s of seedShips) {
      const hit = findCatalogShipBySignature(s);
      if (hit && hit.nameZhSg === s.name && hit.category === s.category) {
        matched += 1;
      }
    }
    expect(matched).toBe(seedShips.length);
  });

  it('supports searching catalog by zh_sg name, nation, tier, and class code', () => {
    const results = searchCatalogShips('蒙大拿');
    expect(results.some((s) => s.nameZhSg === '蒙大拿' && s.nation === 'usa' && s.tier === 10)).toBe(
      true,
    );

    const ddResults = searchCatalogShips('美国 X DD');
    expect(ddResults.length).toBeGreaterThan(0);
    expect(ddResults.every((s) => s.nation === 'usa' && s.tier === 10 && s.type === 'Destroyer')).toBe(
      true,
    );
  });
});

describe('WG API auth & fetch helpers', () => {
  it('builds Asia OpenID URL and parses both query strings and pasted callback URLs', () => {
    const url = buildWgAuthUrl('test_app_id', 'https://example.github.io/roster/');
    expect(url).toContain('https://api.worldoftanks.asia/wot/auth/login/');
    expect(url).toContain('application_id=test_app_id');
    expect(url).toContain('redirect_uri=https%3A%2F%2Fexample.github.io%2Froster%2F');

    const parsed = parseWgAuthCallback(
      'https://example.github.io/roster/?status=ok&access_token=tok_123&account_id=200012345&nickname=AdmiralSG&expires_at=1893456000',
    );
    expect(parsed).toEqual({
      ok: true,
      accessToken: 'tok_123',
      accountId: '200012345',
      nickname: 'AdmiralSG',
      expiresAt: 1893456000,
    });

    const errParsed = parseWgAuthCallback('?status=error&message=AUTH_CANCEL');
    expect(errParsed).toEqual({
      ok: false,
      error: '已取消 WG 账号授权',
    });
  });

  it('resolves in-garage ships with zh_sg dictionary and gracefully falls back to WG API for new ships', async () => {
    const montana = findCatalogShipBySignature({
      nation: 'usa',
      tier: 10,
      type: 'Battleship',
      name: '蒙大拿',
    });
    expect(montana).toBeDefined();
    const unknownBrandNewId = 9999999999;

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/wows/ships/stats/')) {
        expect(url).toContain('in_garage=1');
        expect(url).toContain('fields=ship_id');
        expect(url).not.toContain('in_garage%2C');
        expect(url).not.toContain('%2Cin_garage');
        return new Response(
          JSON.stringify({
            status: 'ok',
            data: {
              '200012345': [
                { ship_id: montana!.wgShipId, in_garage: true },
                { ship_id: unknownBrandNewId, in_garage: true },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/wows/encyclopedia/ships/')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            data: {
              [String(unknownBrandNewId)]: {
                ship_id: unknownBrandNewId,
                ship_id_str: 'PASB999',
                name: '新锐测试战舰',
                nation: 'usa',
                tier: 10,
                type: 'Battleship',
                is_premium: false,
                is_special: true,
              },
            },
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const result = await fetchWgPortShips(
      {
        applicationId: 'mock_app',
        accountId: '200012345',
        accessToken: 'mock_tok',
      },
      mockFetch,
    );

    expect(result.fallbackApiCount).toBe(1);
    expect(result.ships).toHaveLength(2);
    expect(result.ships.find((s) => s.wgShipId === montana!.wgShipId)?.nameZhSg).toBe('蒙大拿');
    expect(resolveShipNameZhSg(montana!.wgShipId, 'Montana')).toBe('蒙大拿');
    expect(result.ships.find((s) => s.wgShipId === unknownBrandNewId)?.nameZhSg).toBe('新锐测试战舰');
  });
});

describe('Port sync rules, whitelist, exclusion list & lossless merge', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('filters ships by default rules (7+ prem/special, 10-11 silver) and honors custom rules & whitelist', () => {
    const premT7 = { wgShipId: 101, tier: 7, category: 'premium' as const };
    const premT6 = { wgShipId: 102, tier: 6, category: 'premium' as const };
    const specT7 = { wgShipId: 103, tier: 7, category: 'special' as const };
    const silverT10 = { wgShipId: 104, tier: 10, category: 'silver' as const };
    const silverT9 = { wgShipId: 105, tier: 9, category: 'silver' as const };
    const silverT11 = { wgShipId: 106, tier: 11, category: 'silver' as const };

    const emptyWl = new Set<number>();
    expect(shouldIncludeShip(premT7, DEFAULT_PORT_SYNC_RULES, emptyWl).included).toBe(true);
    expect(shouldIncludeShip(premT6, DEFAULT_PORT_SYNC_RULES, emptyWl).included).toBe(false);
    expect(shouldIncludeShip(specT7, DEFAULT_PORT_SYNC_RULES, emptyWl).included).toBe(true);
    expect(shouldIncludeShip(silverT10, DEFAULT_PORT_SYNC_RULES, emptyWl).included).toBe(true);
    expect(shouldIncludeShip(silverT11, DEFAULT_PORT_SYNC_RULES, emptyWl).included).toBe(true);
    expect(shouldIncludeShip(silverT9, DEFAULT_PORT_SYNC_RULES, emptyWl).included).toBe(false);

    // Whitelisted T9 silver & T6 premium bypass tier thresholds
    const wl = new Set<number>([102, 105]);
    expect(shouldIncludeShip(premT6, DEFAULT_PORT_SYNC_RULES, wl)).toEqual({
      included: true,
      viaWhitelist: true,
    });
    expect(shouldIncludeShip(silverT9, DEFAULT_PORT_SYNC_RULES, wl)).toEqual({
      included: true,
      viaWhitelist: true,
    });

    // Custom rule lowering silver threshold to 8
    const customRules = { ...DEFAULT_PORT_SYNC_RULES, minSilverTier: 8 };
    expect(shouldIncludeShip(silverT9, customRules, emptyWl)).toEqual({
      included: true,
      viaWhitelist: false,
    });

    // Persists sync preferences cleanly
    const prefs = readPortSyncPreferences();
    writePortSyncPreferences({
      ...prefs,
      rules: customRules,
      whitelistWgShipIds: [105],
    });
    const reloaded = readPortSyncPreferences();
    expect(reloaded.rules.minSilverTier).toBe(8);
    expect(reloaded.whitelistWgShipIds).toEqual([105]);
  });

  it('aligns existing ships without duplicates, backfills wgShipId, preserves assignments/notes, respects exclusions & historical low-tier ships', () => {
    const montanaCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 10,
      type: 'Battleship',
      name: '蒙大拿',
    })!;
    const ohioCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 10,
      type: 'Battleship',
      name: '俄亥俄',
    })!;
    const massCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 8,
      type: 'Battleship',
      name: '马萨诸塞',
    })!;
    const ncCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 8,
      type: 'Battleship',
      name: '北卡罗来纳',
    })!;
    const vermontCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 10,
      type: 'Battleship',
      name: '佛蒙特',
    })!;
    const georgiaCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 9,
      type: 'Battleship',
      name: '佐治亚',
    })!;

    const capMain = makeCaptain('halsey', 'ship_usa_montana');
    const capReserve = makeCaptain('reserve', 'ship_usa_montana');

    const existingShips: Record<string, RosterShip> = {
      // Existing T10 silver WITHOUT wgShipId yet (must align & backfill wgShipId, preserving captain & note!)
      ship_usa_montana: {
        id: 'ship_usa_montana',
        nation: 'usa',
        name: '蒙大拿',
        tier: 10,
        type: 'Battleship',
        category: 'silver',
        assignedCaptainId: capMain.id,
        role: '远程输出',
        upgradeNote: '精度插',
        frequency: '高频',
        note: '保留我的战舰备注',
      },
      // Existing T9 premium that is NO LONGER in WG garage (departed!)
      ship_usa_georgia: {
        id: 'ship_usa_georgia',
        wgShipId: georgiaCat.wgShipId,
        nation: 'usa',
        name: '佐治亚',
        tier: 9,
        type: 'Battleship',
        category: 'premium',
        assignedCaptainId: capMain.id,
        role: '',
        upgradeNote: '',
        frequency: '',
        note: '',
      },
      // Historical T8 silver ship below current silver rule (>=10) — still in WG garage, must NOT be auto-removed
      ship_usa_nc: {
        id: 'ship_usa_nc',
        nation: 'usa',
        name: '北卡罗来纳',
        tier: 8,
        type: 'Battleship',
        category: 'silver',
        assignedCaptainId: null,
        role: '',
        upgradeNote: '',
        frequency: '',
        note: '旧表保留船',
      },
    };

    // Massachusetts was previously deleted manually -> in exclusion list!
    const excludedMass = createExcludedShipRecord({
      id: 'ship_usa_mass',
      nation: 'usa',
      name: '马萨诸塞',
      tier: 8,
      type: 'Battleship',
      category: 'premium',
      assignedCaptainId: null,
      role: '',
      upgradeNote: '',
      frequency: '',
      note: '',
    });
    expect(excludedMass.wgShipId).toBe(massCat.wgShipId);

    const wgGarageShips: ShipCatalogEntry[] = [
      montanaCat, // matched existing (needs wgShipId backfill)
      ncCat, // matched existing historical low-tier silver (below rules, preserved)
      ohioCat, // NEW T10 special -> +added
      vermontCat, // NEW T10 silver -> +added
      massCat, // in exclusion list -> excludedMatches (NOT added!)
    ];

    const preview = computePortSyncPreview({
      existingShips,
      wgGarageShips,
      rules: DEFAULT_PORT_SYNC_RULES,
      whitelistWgShipIds: [],
      excludedShips: [excludedMass],
    });

    expect(preview.matchedCount).toBe(2);
    expect(preview.backfillWgIdCount).toBe(2);
    expect(preview.added.map((a) => a.catalogShip.wgShipId).sort()).toEqual(
      [ohioCat.wgShipId, vermontCat.wgShipId].sort(),
    );
    expect(preview.excludedMatches).toHaveLength(1);
    expect(preview.excludedMatches[0].wgShip.wgShipId).toBe(massCat.wgShipId);
    expect(preview.belowRuleExisting.map((s) => s.id)).toEqual(['ship_usa_nc']);

    const departedNotInGarage = preview.departed.filter((d) => d.reason === 'not_in_garage');
    expect(departedNotInGarage.map((d) => d.existingShip.id)).toEqual(['ship_usa_georgia']);
    expect(departedNotInGarage[0].defaultSelected).toBe(true);

    // Apply merge: add Ohio + Vermont, remove departed Georgia (premium), keep historical NC, restore excluded Mass
    const merged = buildMergedRosterFromSync({
      currentCaptains: { [capMain.id]: capMain, [capReserve.id]: capReserve },
      currentShips: existingShips,
      currentExcluded: [excludedMass],
      preview,
      selection: {
        addedWgIds: new Set([ohioCat.wgShipId, vermontCat.wgShipId]),
        removedShipIds: new Set(['ship_usa_georgia']),
        restoredWgIds: new Set([massCat.wgShipId]),
      },
    });

    // Montana aligned in-place: wgShipId backfilled, captain & note 100% preserved, no duplicate!
    expect(merged.nextShips.ship_usa_montana.wgShipId).toBe(montanaCat.wgShipId);
    expect(merged.nextShips.ship_usa_montana.assignedCaptainId).toBe(capMain.id);
    expect(merged.nextShips.ship_usa_montana.note).toBe('保留我的战舰备注');

    // Historical T8 silver NC preserved untouched
    expect(merged.nextShips.ship_usa_nc).toBeDefined();
    expect(merged.nextShips.ship_usa_nc.note).toBe('旧表保留船');

    // Departed premium Georgia removed, and capMain's silver training binding on Montana is UNTOUCHED!
    expect(merged.nextShips.ship_usa_georgia).toBeUndefined();
    expect(merged.nextCaptains[capMain.id].boundSilverShipId).toBe('ship_usa_montana');
    expect(merged.nextCaptains[capReserve.id].boundSilverShipId).toBe('ship_usa_montana');
    expect(merged.nextCaptains[capMain.id].builds.Battleship.skillIds).toEqual([
      'Battleship:IDS_SKILL_GM_TURN',
    ]);

    // Ohio, Vermont, and restored Massachusetts added with zh_sg names & wgShipId
    const addedNames = Object.values(merged.nextShips).map((s) => s.name);
    expect(addedNames).toContain('俄亥俄');
    expect(addedNames).toContain('佛蒙特');
    expect(addedNames).toContain('马萨诸塞');
    expect(merged.nextExcluded).toHaveLength(0);
    expect(getCatalogShipByWgId(ohioCat.wgShipId)?.nameZhSg).toBe('俄亥俄');
  });

  it('clears captain boundSilverShipId when a departed silver ship is removed in sync', () => {
    const montanaCat = findCatalogShipBySignature({
      nation: 'usa',
      tier: 10,
      type: 'Battleship',
      name: '蒙大拿',
    })!;
    const cap = makeCaptain('halsey', 'ship_usa_montana');
    const existingShips: Record<string, RosterShip> = {
      ship_usa_montana: {
        id: 'ship_usa_montana',
        wgShipId: montanaCat.wgShipId,
        nation: 'usa',
        name: '蒙大拿',
        tier: 10,
        type: 'Battleship',
        category: 'silver',
        assignedCaptainId: cap.id,
        role: '',
        upgradeNote: '',
        frequency: '',
        note: '',
      },
    };

    const preview = computePortSyncPreview({
      existingShips,
      wgGarageShips: [],
      rules: DEFAULT_PORT_SYNC_RULES,
      whitelistWgShipIds: [],
      excludedShips: [],
    });

    const merged = buildMergedRosterFromSync({
      currentCaptains: { [cap.id]: cap },
      currentShips: existingShips,
      currentExcluded: [],
      preview,
      selection: {
        addedWgIds: new Set(),
        removedShipIds: new Set(['ship_usa_montana']),
        restoredWgIds: new Set(),
      },
    });

    expect(merged.nextShips.ship_usa_montana).toBeUndefined();
    expect(merged.nextCaptains[cap.id].boundSilverShipId).toBeNull();
  });
});
