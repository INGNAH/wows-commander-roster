import type { ShipCategory, ShipClass, ShipNation } from '@shared/types';
import type { ShipCatalogEntry } from '@/types/domain';
import { getCatalogShipByWgId } from '@/engine/shipCatalog';

const WG_WOWS_ASIA_BASE = 'https://api.worldofwarships.asia';
const WG_AUTH_ASIA_BASE = 'https://api.worldoftanks.asia';

const VALID_NATIONS = new Set<ShipNation>([
  'usa',
  'japan',
  'ussr',
  'germany',
  'uk',
  'france',
  'italy',
  'pan_asia',
  'europe',
  'pan_america',
  'netherlands',
  'commonwealth',
  'spain',
]);

const VALID_TYPES = new Set<ShipClass>([
  'Battleship',
  'Cruiser',
  'Destroyer',
  'AirCarrier',
  'Submarine',
]);

export interface WgAuthCallbackSuccess {
  ok: true;
  accessToken: string;
  accountId: string;
  nickname: string;
  expiresAt: number | null;
}

export interface WgAuthCallbackFailure {
  ok: false;
  error: string;
}

export type WgAuthCallbackResult = WgAuthCallbackSuccess | WgAuthCallbackFailure;

interface WgApiEnvelope<T> {
  status: 'ok' | 'error';
  data?: T;
  meta?: {
    count?: number;
    page_total?: number;
  };
  error?: {
    code?: number;
    message?: string;
    field?: string | null;
    value?: string | null;
  };
}

interface WgAccountInfoRow {
  private?: {
    port?: number[] | null;
  } | null;
}

interface WgShipStatsRow {
  ship_id: number;
  in_garage?: boolean | null;
  private?: {
    in_garage?: boolean | null;
  } | null;
}

interface WgEncyclopediaShipRow {
  ship_id: number;
  ship_id_str?: string;
  name?: string;
  nation?: string;
  tier?: number;
  type?: string;
  is_premium?: boolean;
  is_special?: boolean;
}

export interface FetchWgPortResult {
  ships: ShipCatalogEntry[];
  fallbackApiCount: number;
  unknownShipIds: number[];
}

export function getDefaultRedirectUri(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function buildWgAuthUrl(applicationId: string, redirectUri?: string): string {
  const appId = applicationId.trim();
  const target = (redirectUri ?? getDefaultRedirectUri()).trim();
  const params = new URLSearchParams({
    application_id: appId,
    redirect_uri: target,
  });
  return `${WG_AUTH_ASIA_BASE}/wot/auth/login/?${params.toString()}`;
}

export function parseWgAuthCallback(input: string): WgAuthCallbackResult | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let search = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      search = parsed.search || parsed.hash.replace(/^#/, '');
    } catch {
      return null;
    }
  } else if (trimmed.startsWith('?')) {
    search = trimmed.slice(1);
  } else if (trimmed.includes('?')) {
    search = trimmed.slice(trimmed.indexOf('?') + 1);
  }

  const params = new URLSearchParams(search);
  const status = params.get('status');
  const accessToken = params.get('access_token')?.trim() ?? '';
  const accountId = params.get('account_id')?.trim() ?? '';

  if (status === 'error') {
    const msg = params.get('message') || params.get('code') || 'WG 授权未完成或已取消';
    return { ok: false, error: formatWgErrorMessage(msg) };
  }

  if (status === 'ok' || (accessToken && accountId)) {
    if (!accessToken || !accountId) {
      return { ok: false, error: '回调参数不完整，缺少 access_token 或 account_id' };
    }
    const expiresRaw = params.get('expires_at');
    const expiresNum = expiresRaw ? Number.parseInt(expiresRaw, 10) : NaN;
    return {
      ok: true,
      accessToken,
      accountId,
      nickname: params.get('nickname')?.trim() ?? '',
      expiresAt: Number.isFinite(expiresNum) ? expiresNum : null,
    };
  }

  return null;
}

export function cleanWgAuthParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const wgKeys = [
    'status',
    'access_token',
    'account_id',
    'nickname',
    'expires_at',
    'message',
    'code',
  ];
  let changed = false;
  for (const key of wgKeys) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (changed) {
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }
}

export function formatWgErrorMessage(codeOrMsg: string): string {
  const upper = codeOrMsg.toUpperCase();
  if (upper.includes('INVALID_APPLICATION_ID') || upper.includes('APPLICATION_IS_BLOCKED')) {
    return 'WG application_id 无效或不可用，请检查开发者后台填写的 ID';
  }
  if (upper.includes('INVALID_ACCESS_TOKEN') || upper.includes('ACCESS_TOKEN') || upper.includes('EXPIRED')) {
    return 'access_token 无效或已过期，请重新通过 WG 授权登录获取';
  }
  if (upper.includes('ACCOUNT_ID')) {
    return 'account_id 无效或未填写，请核对亚服账号 ID';
  }
  if (upper.includes('AUTH_CANCEL')) {
    return '已取消 WG 账号授权';
  }
  if (upper.includes('REQUEST_LIMIT_EXCEEDED')) {
    return 'WG 接口请求过于频繁，请稍后再试';
  }
  if (upper.includes('SOURCE_NOT_AVAILABLE')) {
    return 'WG 亚服服务器暂时繁忙，请稍后重试';
  }
  return `WG 接口返回错误：${codeOrMsg}`;
}

export async function fetchWgInGarageShipIds(
  params: {
    applicationId: string;
    accountId: string;
    accessToken: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<number[]> {
  const appId = params.applicationId.trim();
  const accountId = params.accountId.trim();
  const accessToken = params.accessToken.trim();

  if (!appId) throw new Error('请先填写 WG application_id');
  if (!accountId) throw new Error('缺少 account_id，请先完成 WG 授权登录或手动填写');
  if (!accessToken) throw new Error('缺少 access_token，请先完成 WG 授权登录或手动粘贴');

  // Prefer /wows/account/info/ private.port: returns ALL in-garage ships including 0-battle ships.
  const accountQuery = new URLSearchParams({
    application_id: appId,
    account_id: accountId,
    access_token: accessToken,
    extra: 'private.port',
    fields: 'private.port',
  });

  const accountUrl = `${WG_WOWS_ASIA_BASE}/wows/account/info/?${accountQuery.toString()}`;
  const accountRes = await fetchImpl(accountUrl);
  if (!accountRes.ok) {
    throw new Error(`拉取 WG 港口接口失败（HTTP ${accountRes.status}）`);
  }

  const accountPayload = (await accountRes.json()) as WgApiEnvelope<
    Record<string, WgAccountInfoRow | null>
  >;
  if (accountPayload.status !== 'ok') {
    throw new Error(formatWgErrorMessage(accountPayload.error?.message ?? 'UNKNOWN_ERROR'));
  }

  const portIds = accountPayload.data?.[accountId]?.private?.port;
  if (Array.isArray(portIds)) {
    const ids = new Set<number>();
    for (const id of portIds) {
      if (typeof id === 'number' && Number.isFinite(id)) {
        ids.add(id);
      }
    }
    return [...ids];
  }

  // Fallback to /wows/ships/stats/?in_garage=1 if private.port is unavailable
  const statsQuery = new URLSearchParams({
    application_id: appId,
    account_id: accountId,
    access_token: accessToken,
    in_garage: '1',
    fields: 'ship_id',
  });

  const statsUrl = `${WG_WOWS_ASIA_BASE}/wows/ships/stats/?${statsQuery.toString()}`;
  const statsRes = await fetchImpl(statsUrl);
  if (!statsRes.ok) {
    throw new Error(`拉取 WG 港口接口失败（HTTP ${statsRes.status}）`);
  }

  const statsPayload = (await statsRes.json()) as WgApiEnvelope<
    Record<string, WgShipStatsRow[] | null>
  >;
  if (statsPayload.status !== 'ok') {
    throw new Error(formatWgErrorMessage(statsPayload.error?.message ?? 'UNKNOWN_ERROR'));
  }

  const rows = statsPayload.data?.[accountId];
  if (!Array.isArray(rows)) {
    throw new Error('未读取到在港战舰列表（请确认账号属于亚服且 access_token 与 account_id 匹配）');
  }

  const ids = new Set<number>();
  for (const row of rows) {
    if (row.in_garage === false || row.private?.in_garage === false) continue;
    if (typeof row.ship_id === 'number' && Number.isFinite(row.ship_id)) {
      ids.add(row.ship_id);
    }
  }
  return [...ids];
}

function mapEncyclopediaRow(row: WgEncyclopediaShipRow): ShipCatalogEntry | null {
  const wgShipId = Number(row.ship_id);
  const nation = row.nation as ShipNation | undefined;
  const type = row.type as ShipClass | undefined;
  const tier = Number(row.tier);
  const name = String(row.name ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    !Number.isFinite(wgShipId) ||
    !nation ||
    !VALID_NATIONS.has(nation) ||
    !type ||
    !VALID_TYPES.has(type) ||
    !Number.isInteger(tier) ||
    tier < 1 ||
    tier > 11 ||
    !name
  ) {
    return null;
  }

  const category: ShipCategory = row.is_premium
    ? 'premium'
    : row.is_special
      ? 'special'
      : 'silver';

  return {
    wgShipId,
    ...(row.ship_id_str ? { shipIdStr: row.ship_id_str } : {}),
    nameZhSg: name,
    nation,
    tier,
    type,
    category,
  };
}

export async function fetchWgEncyclopediaShipsByIds(
  applicationId: string,
  shipIds: number[],
  fetchImpl: typeof fetch = fetch,
): Promise<Map<number, ShipCatalogEntry>> {
  const result = new Map<number, ShipCatalogEntry>();
  if (shipIds.length === 0) return result;

  const appId = applicationId.trim();
  const batchSize = 100;

  for (let i = 0; i < shipIds.length; i += batchSize) {
    const batch = shipIds.slice(i, i + batchSize);
    const query = new URLSearchParams({
      application_id: appId,
      ship_id: batch.join(','),
      language: 'zh-cn',
      fields: 'ship_id,ship_id_str,name,nation,tier,type,is_premium,is_special',
    });
    const url = `${WG_WOWS_ASIA_BASE}/wows/encyclopedia/ships/?${query.toString()}`;
    const res = await fetchImpl(url);
    if (!res.ok) continue;
    const payload = (await res.json()) as WgApiEnvelope<Record<string, WgEncyclopediaShipRow | null>>;
    if (payload.status !== 'ok' || !payload.data) continue;

    for (const row of Object.values(payload.data)) {
      if (!row) continue;
      const mapped = mapEncyclopediaRow(row);
      if (mapped) {
        result.set(mapped.wgShipId, mapped);
      }
    }
  }

  return result;
}

/**
 * Fetch all in-garage ships from WG Asia API and resolve each ship's official zh_sg name
 * via the local global.mo catalog, falling back gracefully to WG Encyclopedia API for brand-new ships.
 */
export async function fetchWgPortShips(
  params: {
    applicationId: string;
    accountId: string;
    accessToken: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<FetchWgPortResult> {
  const inGarageIds = await fetchWgInGarageShipIds(params, fetchImpl);

  const resolved: ShipCatalogEntry[] = [];
  const missingIds: number[] = [];

  for (const wgId of inGarageIds) {
    const localEntry = getCatalogShipByWgId(wgId);
    if (localEntry) {
      resolved.push(localEntry);
    } else {
      missingIds.push(wgId);
    }
  }

  let fallbackApiCount = 0;
  const unknownShipIds: number[] = [];

  if (missingIds.length > 0) {
    const fallbackMap = await fetchWgEncyclopediaShipsByIds(
      params.applicationId,
      missingIds,
      fetchImpl,
    );
    for (const wgId of missingIds) {
      const entry = fallbackMap.get(wgId);
      if (entry) {
        resolved.push(entry);
        fallbackApiCount += 1;
      } else {
        unknownShipIds.push(wgId);
      }
    }
  }

  return {
    ships: resolved,
    fallbackApiCount,
    unknownShipIds,
  };
}
