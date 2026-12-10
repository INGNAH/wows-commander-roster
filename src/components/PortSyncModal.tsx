import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CLASS_CODE_MAP,
  NATION_LABEL_MAP,
  SHIP_NATIONS,
} from '@shared/constants';
import type { ShipNation } from '@shared/types';
import type {
  ExcludedShipRecord,
  PortSyncPreferences,
  PortSyncPreview,
  RosterShip,
  ShipCatalogEntry,
} from '@/types/domain';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { cleanCaptainName } from '@/components/CaptainMark';
import { TIER_LABEL } from '@/components/workbench/ShipDetailDrawer';
import {
  getCatalogShipByWgId,
  getShipCatalogMeta,
  searchCatalogShips,
} from '@/engine/shipCatalog';
import {
  buildMergedRosterFromSync,
  computePortSyncPreview,
  createRosterShipFromCatalog,
  DEFAULT_PORT_SYNC_RULES,
  findExistingRosterShip,
  formatPortUpdatedTimestamp,
  readPortSyncPreferences,
  shipMeetsSyncRules,
  writePortSyncPreferences,
} from '@/engine/portSync';
import {
  buildWgAuthUrl,
  fetchWgPortShips,
  getDefaultRedirectUri,
  parseWgAuthCallback,
} from '@/engine/wgApi';

type SyncModalTab = 'sync' | 'rules' | 'excluded';
type SearchScope = 'catalog' | 'garage';

const CAT_SHORT: Record<RosterShip['category'], string> = {
  silver: '银币',
  premium: '金币',
  special: '特种',
};

const TIER_RULE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: '≥ I 级（全部）' },
  { value: 2, label: '≥ II 级' },
  { value: 3, label: '≥ III 级' },
  { value: 4, label: '≥ IV 级' },
  { value: 5, label: '≥ V 级' },
  { value: 6, label: '≥ VI 级' },
  { value: 7, label: '≥ VII 级' },
  { value: 8, label: '≥ VIII 级' },
  { value: 9, label: '≥ IX 级' },
  { value: 10, label: '≥ X 级' },
  { value: 11, label: '仅超级（XI）' },
  { value: 12, label: '不自动收录' },
];

function formatRuleTierShort(minTier: number): string {
  if (minTier >= 12) return '不收录';
  if (minTier === 11) return '仅超级';
  return `≥ ${TIER_LABEL[minTier] ?? minTier}`;
}

function formatExpiry(expiresAt: number | null): { text: string; expired: boolean } | null {
  if (!expiresAt) return null;
  const ms = expiresAt > 1e12 ? expiresAt : expiresAt * 1000;
  const expired = ms <= Date.now();
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return {
    text: expired ? `已于 ${dateStr} 过期` : `有效期至 ${dateStr}`,
    expired,
  };
}

interface PortSyncModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string, opts?: { undoable?: boolean }) => void;
  onSelectNation?: (nation: ShipNation) => void;
}

export function PortSyncModal({
  open,
  onClose,
  onToast,
  onSelectNation,
}: PortSyncModalProps) {
  const store = useRosterStore();
  const { captains, ships } = getActiveRoster(store);
  const excludedShips = store.excludedShips;
  const catalogMeta = useMemo(() => getShipCatalogMeta(), []);

  const [activeTab, setActiveTab] = useState<SyncModalTab>('sync');
  const [prefs, setPrefs] = useState<PortSyncPreferences>(() =>
    readPortSyncPreferences(),
  );
  const [manualAuthOpen, setManualAuthOpen] = useState(false);
  const [callbackPaste, setCallbackPaste] = useState('');

  // WG fetch state
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchedSession, setFetchedSession] = useState<{
    ships: ShipCatalogEntry[];
    fallbackApiCount: number;
    fetchedAt: string;
  } | null>(null);

  // Selection state for diff preview
  const [selectedAddIds, setSelectedAddIds] = useState<Set<number>>(new Set());
  const [selectedRemoveIds, setSelectedRemoveIds] = useState<Set<string>>(new Set());
  const [selectedRestoreIds, setSelectedRestoreIds] = useState<Set<number>>(new Set());
  const [normalizeMatchedNames, setNormalizeMatchedNames] = useState(false);

  // Manual search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchNation, setSearchNation] = useState<ShipNation | 'all'>('all');
  const [searchScope, setSearchScope] = useState<SearchScope>('catalog');

  // Re-read preferences when modal opens (picks up fresh OAuth callback writes)
  useEffect(() => {
    if (!open) return;
    setPrefs(readPortSyncPreferences());
    setFetchError(null);
  }, [open]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const updatePrefs = (updater: (prev: PortSyncPreferences) => PortSyncPreferences) => {
    setPrefs((prev) => {
      const next = updater(prev);
      writePortSyncPreferences(next);
      return next;
    });
  };

  // Live recomputed preview whenever rules, whitelist, roster, or exclusion list change
  const preview: PortSyncPreview | null = useMemo(() => {
    if (!fetchedSession) return null;
    return computePortSyncPreview({
      existingShips: ships,
      wgGarageShips: fetchedSession.ships,
      rules: prefs.rules,
      whitelistWgShipIds: prefs.whitelistWgShipIds,
      excludedShips,
      fallbackApiCount: fetchedSession.fallbackApiCount,
      fetchedAt: fetchedSession.fetchedAt,
    });
  }, [fetchedSession, ships, prefs.rules, prefs.whitelistWgShipIds, excludedShips]);

  // Reset checkboxes to smart defaults whenever a new preview is computed
  useEffect(() => {
    if (!preview) {
      setSelectedAddIds(new Set());
      setSelectedRemoveIds(new Set());
      setSelectedRestoreIds(new Set());
      return;
    }
    setSelectedAddIds(
      new Set(
        preview.added
          .filter((item) => item.defaultSelected)
          .map((item) => item.catalogShip.wgShipId),
      ),
    );
    setSelectedRemoveIds(
      new Set(
        preview.departed
          .filter((item) => item.defaultSelected)
          .map((item) => item.existingShip.id),
      ),
    );
    setSelectedRestoreIds(new Set());
  }, [preview]);

  const whitelistSet = useMemo(
    () => new Set<number>(prefs.whitelistWgShipIds),
    [prefs.whitelistWgShipIds],
  );

  const whitelistEntries = useMemo(() => {
    const garageById = new Map<number, ShipCatalogEntry>(
      (fetchedSession?.ships ?? []).map((s) => [s.wgShipId, s]),
    );
    return prefs.whitelistWgShipIds
      .map((id) => getCatalogShipByWgId(id) ?? garageById.get(id))
      .filter((item): item is ShipCatalogEntry => Boolean(item));
  }, [prefs.whitelistWgShipIds, fetchedSession]);

  const searchResults = useMemo(() => {
    const pool =
      searchScope === 'garage' && fetchedSession
        ? fetchedSession.ships
        : undefined;
    return searchCatalogShips(searchQuery, {
      pool,
      nation: searchNation,
      limit: 30,
    });
  }, [searchQuery, searchNation, searchScope, fetchedSession]);

  if (!open) return null;

  const isAuthorized = Boolean(prefs.accessToken.trim() && prefs.accountId.trim());
  const expiryInfo = formatExpiry(prefs.expiresAt);
  const notInGarageDeparted =
    preview?.departed.filter((item) => item.reason === 'not_in_garage') ?? [];
  const belowRuleHistoricalShips: RosterShip[] = preview
    ? [
        ...preview.belowRuleExisting,
        ...preview.departed
          .filter((item) => item.reason === 'below_rules')
          .map((item) => item.existingShip),
      ]
    : [];

  const handleStartOAuth = () => {
    const appId = prefs.applicationId.trim();
    if (!appId) {
      setFetchError('请先填写 WG application_id 再发起授权登录');
      return;
    }
    writePortSyncPreferences(prefs);
    const authUrl = buildWgAuthUrl(appId, getDefaultRedirectUri());
    window.location.assign(authUrl);
  };

  const handleParsePastedCallback = () => {
    const parsed = parseWgAuthCallback(callbackPaste);
    if (!parsed) {
      setFetchError('未识别到有效的 WG 回调参数（需包含 access_token 与 account_id）');
      return;
    }
    if (!parsed.ok) {
      setFetchError(parsed.error);
      return;
    }
    updatePrefs((prev) => ({
      ...prev,
      accessToken: parsed.accessToken,
      accountId: parsed.accountId,
      nickname: parsed.nickname || prev.nickname,
      expiresAt: parsed.expiresAt,
    }));
    setCallbackPaste('');
    setManualAuthOpen(false);
    setFetchError(null);
    onToast('已解析并保存 WG 授权凭证');
  };

  const handleClearAuth = () => {
    updatePrefs((prev) => ({
      ...prev,
      accessToken: '',
      accountId: '',
      nickname: '',
      expiresAt: null,
    }));
    setFetchedSession(null);
    setFetchError(null);
  };

  const handleFetchPort = async () => {
    setFetching(true);
    setFetchError(null);
    try {
      const result = await fetchWgPortShips({
        applicationId: prefs.applicationId,
        accountId: prefs.accountId,
        accessToken: prefs.accessToken,
      });
      setFetchedSession({
        ships: result.ships,
        fallbackApiCount: result.fallbackApiCount,
        fetchedAt: new Date().toISOString(),
      });
      if (result.ships.length === 0) {
        setFetchError('WG 接口返回 0 艘在港战舰，请确认账号区服与授权范围');
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setFetching(false);
    }
  };

  const handleApplySync = () => {
    if (!preview) return;
    const merged = buildMergedRosterFromSync({
      currentCaptains: captains,
      currentShips: ships,
      currentExcluded: excludedShips,
      preview,
      selection: {
        addedWgIds: selectedAddIds,
        removedShipIds: selectedRemoveIds,
        restoredWgIds: selectedRestoreIds,
        normalizeMatchedNames,
      },
    });

    const ts = formatPortUpdatedTimestamp(new Date());
    store.applyPortSyncMerge(
      merged.nextCaptains,
      merged.nextShips,
      merged.nextExcluded,
      ts,
    );
    updatePrefs((prev) => ({ ...prev, lastSyncedAt: ts }));

    const parts: string[] = [];
    if (merged.summary.addedCount > 0) parts.push(`新增 ${merged.summary.addedCount}`);
    if (merged.summary.restoredCount > 0) parts.push(`恢复 ${merged.summary.restoredCount}`);
    if (merged.summary.removedCount > 0) parts.push(`移除 ${merged.summary.removedCount}`);
    if (merged.summary.backfilledCount > 0) {
      parts.push(`对齐回填 ${merged.summary.backfilledCount} 艘 WG ID`);
    }

    onToast(
      parts.length > 0
        ? `港口同步完成：${parts.join(' · ')}`
        : '港口同步完成（当前港口已与 WG 数据一致）',
      { undoable: true },
    );
    onClose();
  };

  const toggleWhitelist = (wgShipId: number) => {
    updatePrefs((prev) => {
      const exists = prev.whitelistWgShipIds.includes(wgShipId);
      return {
        ...prev,
        whitelistWgShipIds: exists
          ? prev.whitelistWgShipIds.filter((id) => id !== wgShipId)
          : [...prev.whitelistWgShipIds, wgShipId],
      };
    });
  };

  const handleQuickAddShipToPort = (entry: ShipCatalogEntry) => {
    const existing = findExistingRosterShip(ships, entry);
    if (existing) {
      onToast(`「${existing.name}」已在当前港口中`);
      return;
    }

    const created = createRosterShipFromCatalog(entry, ships);
    store.addShip(created, { removeFromExcluded: true });

    // If below current rules, also add to whitelist so future sync retains it automatically
    if (!shipMeetsSyncRules(entry, prefs.rules) && !whitelistSet.has(entry.wgShipId)) {
      updatePrefs((prev) => ({
        ...prev,
        whitelistWgShipIds: [...prev.whitelistWgShipIds, entry.wgShipId],
      }));
    }

    onSelectNation?.(entry.nation);
    onToast(`已将「${entry.nameZhSg}」加入当前港口`, { undoable: true });
  };

  const handleRestoreExcludedImmediately = (record: ExcludedShipRecord) => {
    const catalogShip: ShipCatalogEntry =
      (record.wgShipId !== undefined
        ? getCatalogShipByWgId(record.wgShipId)
        : undefined) ?? {
        wgShipId: record.wgShipId ?? 0,
        nameZhSg: record.name,
        nation: record.nation,
        tier: record.tier,
        type: record.type,
        category: record.category,
      };

    const existing =
      record.wgShipId !== undefined
        ? findExistingRosterShip(ships, catalogShip)
        : Object.values(ships).find(
            (s) =>
              s.nation === record.nation &&
              s.tier === record.tier &&
              s.type === record.type &&
              s.name === record.name,
          );

    if (existing) {
      store.removeExcludedShip(record.key);
      onToast(`已将「${record.name}」移出排除名单`);
      return;
    }

    const created = createRosterShipFromCatalog(catalogShip, ships);
    if (!record.wgShipId) {
      delete created.wgShipId;
    }
    store.addShip(created, { removeFromExcluded: true });
    onSelectNation?.(created.nation);
    onToast(`已恢复「${created.name}」至港口`, { undoable: true });
  };

  const toggleSetValue = <T,>(
    setter: React.Dispatch<React.SetStateAction<Set<T>>>,
    value: T,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const totalPendingChanges =
    selectedAddIds.size +
    selectedRemoveIds.size +
    selectedRestoreIds.size +
    (preview?.backfillWgIdCount ?? 0);

  return (
    <div
      data-modal-dialog="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/25 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="同步 WG 港口"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-[780px] flex-col rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] shadow-[0_12px_36px_rgba(28,28,30,0.12)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-6 py-4">
          <div className="min-w-0">
            <h3 className="text-[17px] font-semibold tracking-[-0.2px] text-[var(--ink)]">
              同步 WG 港口
            </h3>
            <p className="tabular-nums mt-0.5 text-[12px] text-[var(--sub)]">
              亚服（Asia） · 本地 zh_sg 译名库 {catalogMeta.count} 艘
              {prefs.lastSyncedAt ? ` · 上次同步 ${prefs.lastSyncedAt}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭同步窗口"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[var(--faint)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--ink)]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Segmented Tab Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--bg)] px-6 py-2.5">
          <div className="seg" role="tablist" aria-label="同步功能分页">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sync'}
              className={activeTab === 'sync' ? 'on' : ''}
              onClick={() => setActiveTab('sync')}
            >
              WG 港口同步
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rules'}
              className={activeTab === 'rules' ? 'on' : ''}
              onClick={() => setActiveTab('rules')}
            >
              收录规则与手动加船
              {prefs.whitelistWgShipIds.length > 0 && (
                <span className="tabular-nums ml-1 text-[11px] text-[var(--faint)]">
                  +{prefs.whitelistWgShipIds.length}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'excluded'}
              className={activeTab === 'excluded' ? 'on' : ''}
              onClick={() => setActiveTab('excluded')}
            >
              排除名单
              {excludedShips.length > 0 && (
                <span className="tabular-nums ml-1 text-[11px] text-[var(--faint)]">
                  {excludedShips.length}
                </span>
              )}
            </button>
          </div>

          <span className="tabular-nums hidden text-[12px] text-[var(--faint)] sm:inline">
            当前港口 {Object.keys(ships).length} 艘
          </span>
        </div>

        {/* Scrollable Body */}
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {/* ================= TAB 1: WG SYNC ================= */}
          {activeTab === 'sync' && (
            <div className="space-y-5">
              {/* Credentials & Auth Card */}
              <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    WG 亚服 API 授权
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualAuthOpen((v) => !v)}
                    className="text-[12px] text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
                  >
                    {manualAuthOpen ? '收起手动凭证' : '手动填写 token / 回调链接'}
                  </button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <label
                      htmlFor="wg-app-id-input"
                      className="mb-1 block text-[12px] text-[var(--sub)]"
                    >
                      WG Application ID（仅存本机浏览器 localStorage）
                    </label>
                    <input
                      id="wg-app-id-input"
                      type="text"
                      value={prefs.applicationId}
                      onChange={(e) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          applicationId: e.target.value,
                        }))
                      }
                      placeholder="粘贴在 developers.wargaming.net 申请的 application_id"
                      className="paper-input w-full text-[13px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    disabled={!prefs.applicationId.trim()}
                    className="paper-btn h-[36px] shrink-0"
                  >
                    <ExternalLink size={14} />
                    <span>{isAuthorized ? '重新授权登录' : 'WG 授权登录'}</span>
                  </button>
                </div>

                {/* Auth Status Row */}
                {isAuthorized && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-[12px]">
                    <div className="flex flex-wrap items-center gap-2 text-[var(--ink)]">
                      <ShieldCheck size={14} className="text-[var(--accent)]" />
                      <span className="font-medium">
                        {prefs.nickname || '已授权亚服账号'}
                      </span>
                      <span className="tabular-nums text-[var(--sub)]">
                        ID {prefs.accountId}
                      </span>
                      {expiryInfo && (
                        <span
                          className={`tabular-nums ${
                            expiryInfo.expired
                              ? 'text-[var(--warn)]'
                              : 'text-[var(--faint)]'
                          }`}
                        >
                          · {expiryInfo.text}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleClearAuth}
                      className="text-[12px] text-[var(--faint)] transition-colors hover:text-[var(--warn)]"
                    >
                      清除凭证
                    </button>
                  </div>
                )}

                {/* Manual Token / Callback Fallback */}
                {manualAuthOpen && (
                  <div className="mt-3 space-y-3 border-t border-[var(--line)] pt-3">
                    <div>
                      <label
                        htmlFor="wg-callback-paste"
                        className="mb-1 block text-[12px] text-[var(--sub)]"
                      >
                        方式一：粘贴 WG 授权回调完整链接（自动提取 token 与 account_id）
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="wg-callback-paste"
                          type="text"
                          value={callbackPaste}
                          onChange={(e) => setCallbackPaste(e.target.value)}
                          placeholder="https://.../?status=ok&access_token=...&account_id=..."
                          className="paper-input min-w-0 flex-1 text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={handleParsePastedCallback}
                          disabled={!callbackPaste.trim()}
                          className="paper-btn shrink-0"
                        >
                          解析填入
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="wg-account-id-input"
                          className="mb-1 block text-[12px] text-[var(--sub)]"
                        >
                          方式二：手动填写 Account ID
                        </label>
                        <input
                          id="wg-account-id-input"
                          type="text"
                          value={prefs.accountId}
                          onChange={(e) =>
                            updatePrefs((prev) => ({
                              ...prev,
                              accountId: e.target.value.trim(),
                            }))
                          }
                          placeholder="亚服数字 account_id"
                          className="paper-input tabular-nums w-full text-[13px]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="wg-access-token-input"
                          className="mb-1 block text-[12px] text-[var(--sub)]"
                        >
                          Access Token
                        </label>
                        <input
                          id="wg-access-token-input"
                          type="password"
                          value={prefs.accessToken}
                          onChange={(e) =>
                            updatePrefs((prev) => ({
                              ...prev,
                              accessToken: e.target.value.trim(),
                            }))
                          }
                          placeholder="粘贴 WG access_token"
                          className="paper-input w-full text-[13px]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Active Rule Summary + Fetch Button */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-3.5">
                  <div className="tabular-nums text-[12px] text-[var(--sub)]">
                    <span>收录规则：</span>
                    <span className="text-[var(--gold)]">
                      金币 {formatRuleTierShort(prefs.rules.minPremiumTier)}
                    </span>
                    <span className="mx-1.5 text-[var(--faint)]">·</span>
                    <span className="text-[var(--special)]">
                      特种 {formatRuleTierShort(prefs.rules.minSpecialTier)}
                    </span>
                    <span className="mx-1.5 text-[var(--faint)]">·</span>
                    <span className="text-[var(--ink)]">
                      银币 {formatRuleTierShort(prefs.rules.minSilverTier)}
                    </span>
                    {prefs.whitelistWgShipIds.length > 0 && (
                      <>
                        <span className="mx-1.5 text-[var(--faint)]">·</span>
                        <span className="text-[var(--accent)]">
                          白名单 +{prefs.whitelistWgShipIds.length}
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('rules')}
                      className="ml-2 font-medium text-[var(--accent)] hover:underline"
                    >
                      调整规则
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleFetchPort()}
                    disabled={fetching || !prefs.applicationId.trim() || !isAuthorized}
                    className="paper-btn-primary shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={fetching ? 'animate-spin' : ''} />
                    <span>{fetching ? '正在拉取亚服港口…' : '拉取在港战舰并预览'}</span>
                  </button>
                </div>

                {fetchError && (
                  <p className="mt-3 rounded-[8px] border border-[var(--warn)]/25 bg-[var(--warn-soft)] px-3 py-2 text-[12px] text-[var(--warn)]">
                    {fetchError}
                  </p>
                )}
              </section>

              {/* Diff Preview Area */}
              {preview ? (
                <section className="space-y-4">
                  {/* Metrics Strip */}
                  <div className="grid grid-cols-2 gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] p-4 sm:grid-cols-5">
                    <div>
                      <div className="tabular-nums text-[18px] font-semibold text-[var(--ink)]">
                        {preview.totalInGarageCount}
                      </div>
                      <div className="text-[11px] text-[var(--sub)]">WG 在港总数</div>
                    </div>
                    <div>
                      <div className="tabular-nums text-[18px] font-semibold text-[var(--ink)]">
                        {preview.matchedCount}
                      </div>
                      <div className="tabular-nums text-[11px] text-[var(--sub)]">
                        已对齐保留
                        {preview.backfillWgIdCount > 0
                          ? `（回填 ${preview.backfillWgIdCount}）`
                          : ''}
                      </div>
                    </div>
                    <div>
                      <div className="tabular-nums text-[18px] font-semibold text-[var(--accent)]">
                        +{preview.added.length}
                      </div>
                      <div className="text-[11px] text-[var(--sub)]">新增进港</div>
                    </div>
                    <div>
                      <div className="tabular-nums text-[18px] font-semibold text-[var(--warn)]">
                        -{notInGarageDeparted.length}
                      </div>
                      <div className="text-[11px] text-[var(--sub)]">已离港</div>
                    </div>
                    <div>
                      <div className="tabular-nums text-[18px] font-semibold text-[var(--sub)]">
                        {preview.excludedMatches.length}
                      </div>
                      <div className="text-[11px] text-[var(--sub)]">排除名单拦截</div>
                    </div>
                  </div>

                  {preview.fallbackApiCount > 0 && (
                    <p className="tabular-nums text-[12px] text-[var(--sub)]">
                      注：其中 {preview.fallbackApiCount} 艘极新战舰暂未收录于本地 zh_sg 词库，已自动回退至 WG 百科名称。
                    </p>
                  )}

                  {preview.matched.some((m) => m.updatesName) && (
                    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--sub)]">
                      <input
                        type="checkbox"
                        checked={normalizeMatchedNames}
                        onChange={(e) => setNormalizeMatchedNames(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>
                        将已对齐战舰的本地船名同步为最新 zh_sg 译名（不影响舰长分配与备注）
                      </span>
                    </label>
                  )}

                  {/* Section 1: + Added Ships */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="tabular-nums text-[12px] font-medium text-[var(--sub)]">
                        + 新增进港（已选 {selectedAddIds.size}/{preview.added.length}）
                      </h4>
                      {preview.added.length > 0 && (
                        <div className="flex items-center gap-2 text-[12px] text-[var(--sub)]">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedAddIds(
                                new Set(
                                  preview.added.map((i) => i.catalogShip.wgShipId),
                                ),
                              )
                            }
                            className="hover:text-[var(--ink)]"
                          >
                            全选
                          </button>
                          <span className="text-[var(--faint)]">·</span>
                          <button
                            type="button"
                            onClick={() => setSelectedAddIds(new Set())}
                            className="hover:text-[var(--ink)]"
                          >
                            清空
                          </button>
                        </div>
                      )}
                    </div>

                    {preview.added.length === 0 ? (
                      <div className="rounded-[var(--radius)] border border-[var(--line)] px-4 py-3 text-[12px] text-[var(--faint)]">
                        暂无符合规则的新增战舰
                      </div>
                    ) : (
                      <div className="card thin-scroll max-h-[220px] overflow-y-auto">
                        {preview.added.map((item) => {
                          const s = item.catalogShip;
                          const checked = selectedAddIds.has(s.wgShipId);
                          return (
                            <label
                              key={s.wgShipId}
                              className="flex cursor-pointer items-center gap-3 border-t border-[var(--line)] px-3.5 py-2 text-[13px] transition-colors first:border-t-0 hover:bg-[var(--hover)]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleSetValue(setSelectedAddIds, s.wgShipId)
                                }
                                className="accent-[var(--accent)]"
                              />
                              <span className="cls-code w-7 shrink-0">
                                {CLASS_CODE_MAP[s.type]}
                              </span>
                              <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                                {TIER_LABEL[s.tier] ?? s.tier}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                                {s.nameZhSg}
                              </span>
                              {item.viaWhitelist && (
                                <span className="tag">白名单</span>
                              )}
                              <span className="shrink-0 text-[12px] text-[var(--sub)]">
                                {NATION_LABEL_MAP[s.nation]}
                              </span>
                              <span className={`cat-label ${s.category} w-9 shrink-0 text-right`}>
                                {CAT_SHORT[s.category]}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Section 2: - Departed Ships (Not in WG Garage) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="tabular-nums text-[12px] font-medium text-[var(--sub)]">
                        - 已离港战舰（WG 港口中未查到，共 {notInGarageDeparted.length} 艘）
                      </h4>
                      {notInGarageDeparted.length > 0 && (
                        <div className="flex items-center gap-2 text-[12px] text-[var(--sub)]">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedRemoveIds((prev) => {
                                const next = new Set(prev);
                                for (const item of notInGarageDeparted) {
                                  next.add(item.existingShip.id);
                                }
                                return next;
                              })
                            }
                            className="hover:text-[var(--ink)]"
                          >
                            全选
                          </button>
                          <span className="text-[var(--faint)]">·</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedRemoveIds((prev) => {
                                const next = new Set(prev);
                                for (const item of notInGarageDeparted) {
                                  next.delete(item.existingShip.id);
                                }
                                return next;
                              })
                            }
                            className="hover:text-[var(--ink)]"
                          >
                            全部保留
                          </button>
                        </div>
                      )}
                    </div>

                    {notInGarageDeparted.length === 0 ? (
                      <div className="rounded-[var(--radius)] border border-[var(--line)] px-4 py-3 text-[12px] text-[var(--faint)]">
                        本地符合规则的战舰均仍在 WG 港口中
                      </div>
                    ) : (
                      <div className="card thin-scroll max-h-[200px] overflow-y-auto">
                        {notInGarageDeparted.map((item) => {
                          const s = item.existingShip;
                          const checked = selectedRemoveIds.has(s.id);
                          const cap = s.assignedCaptainId
                            ? captains[s.assignedCaptainId]
                            : null;
                          return (
                            <label
                              key={s.id}
                              className="flex cursor-pointer items-center gap-3 border-t border-[var(--line)] px-3.5 py-2 text-[13px] transition-colors first:border-t-0 hover:bg-[var(--hover)]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleSetValue(setSelectedRemoveIds, s.id)
                                }
                                className="accent-[var(--warn)]"
                              />
                              <span className="cls-code w-7 shrink-0">
                                {CLASS_CODE_MAP[s.type]}
                              </span>
                              <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                                {TIER_LABEL[s.tier] ?? s.tier}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                                {s.name}
                              </span>
                              {cap && (
                                <span className="shrink-0 text-[11px] text-[var(--warn)]">
                                  {s.category === 'silver' ? '已绑银币' : '已指派'}{' '}
                                  {cleanCaptainName(cap.name)}
                                </span>
                              )}
                              <span className="shrink-0 text-[12px] text-[var(--sub)]">
                                {NATION_LABEL_MAP[s.nation]}
                              </span>
                              <span className={`cat-label ${s.category} w-9 shrink-0 text-right`}>
                                {CAT_SHORT[s.category]}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Section 3: Excluded List Recovery */}
                  {preview.excludedMatches.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="tabular-nums text-[12px] font-medium text-[var(--sub)]">
                        排除名单恢复（在港但已被手动排除，勾选可恢复入港，共{' '}
                        {preview.excludedMatches.length} 艘）
                      </h4>
                      <div className="card thin-scroll max-h-[180px] overflow-y-auto">
                        {preview.excludedMatches.map((item) => {
                          const s = item.wgShip;
                          const checked = selectedRestoreIds.has(s.wgShipId);
                          return (
                            <label
                              key={item.excluded.key}
                              className="flex cursor-pointer items-center gap-3 border-t border-[var(--line)] px-3.5 py-2 text-[13px] transition-colors first:border-t-0 hover:bg-[var(--hover)]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleSetValue(setSelectedRestoreIds, s.wgShipId)
                                }
                                className="accent-[var(--accent)]"
                              />
                              <span className="cls-code w-7 shrink-0">
                                {CLASS_CODE_MAP[s.type]}
                              </span>
                              <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                                {TIER_LABEL[s.tier] ?? s.tier}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                                {s.nameZhSg}
                              </span>
                              <span className="tag muted">已排除</span>
                              <span className="shrink-0 text-[12px] text-[var(--sub)]">
                                {NATION_LABEL_MAP[s.nation]}
                              </span>
                              <span className={`cat-label ${s.category} w-9 shrink-0 text-right`}>
                                {CAT_SHORT[s.category]}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Section 4: Existing Below-Rule Historical Ships (Preserved by Default) */}
                  {belowRuleHistoricalShips.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="tabular-nums text-[12px] font-medium text-[var(--sub)]">
                        低于当前规则的已有历史战舰（共 {belowRuleHistoricalShips.length}{' '}
                        艘 · 默认保留，勾选后才清理）
                      </h4>
                      <div className="card thin-scroll max-h-[160px] overflow-y-auto">
                        {belowRuleHistoricalShips.map((s) => {
                          const checked = selectedRemoveIds.has(s.id);
                          return (
                            <label
                              key={s.id}
                              className="flex cursor-pointer items-center gap-3 border-t border-[var(--line)] px-3.5 py-2 text-[13px] transition-colors first:border-t-0 hover:bg-[var(--hover)]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleSetValue(setSelectedRemoveIds, s.id)
                                }
                                className="accent-[var(--warn)]"
                              />
                              <span className="cls-code w-7 shrink-0">
                                {CLASS_CODE_MAP[s.type]}
                              </span>
                              <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                                {TIER_LABEL[s.tier] ?? s.tier}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                                {s.name}
                              </span>
                              <span className="tag muted">低于规则</span>
                              <span className="shrink-0 text-[12px] text-[var(--sub)]">
                                {NATION_LABEL_MAP[s.nation]}
                              </span>
                              <span className={`cat-label ${s.category} w-9 shrink-0 text-right`}>
                                {CAT_SHORT[s.category]}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              ) : (
                <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] px-5 py-6 text-[13px] leading-relaxed text-[var(--sub)]">
                  <p className="font-medium text-[var(--ink)]">使用说明</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px]">
                    <li>
                      输入 WG 亚服应用 ID 后点击「WG 授权登录」，跳转授权完成会自动回到本页并填充凭证（同时支持 GitHub Pages 与本地开发地址）。
                    </li>
                    <li>
                      拉取到的在港战舰自动映射为客户端官方 <code className="text-[var(--ink)]">zh_sg</code> 新加坡简中船名，并与现有本地战舰无损对齐。
                    </li>
                    <li>
                      确认合并时 100% 保留已有战舰的舰长分配、备注与舰长技能树，全程支持 <code className="text-[var(--ink)]">Ctrl+Z</code> 一键撤销。
                    </li>
                    <li>
                      无需 WG 授权也可切换到「收录规则与手动加船」分页直接搜索全船目录加入任意战舰。
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 2: RULES & MANUAL SEARCH ADD ================= */}
          {activeTab === 'rules' && (
            <div className="space-y-6">
              {/* Custom Tier Rules */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[13px] font-medium text-[var(--ink)]">
                    自动收录等级规则
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      updatePrefs((prev) => ({
                        ...prev,
                        rules: { ...DEFAULT_PORT_SYNC_RULES },
                      }))
                    }
                    className="inline-flex items-center gap-1 text-[12px] text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
                  >
                    <RotateCcw size={12} />
                    <span>恢复默认（7+ 金/特 · 10-11 银）</span>
                  </button>
                </div>

                <div className="card">
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--gold)]">
                        金币船（Premium）
                      </div>
                      <div className="text-[12px] text-[var(--sub)]">
                        免重训高收益金币战舰，默认收录 VII 级及以上
                      </div>
                    </div>
                    <select
                      aria-label="金币船最低收录等级"
                      value={prefs.rules.minPremiumTier}
                      onChange={(e) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          rules: {
                            ...prev.rules,
                            minPremiumTier: Number(e.target.value),
                          },
                        }))
                      }
                      className="paper-input tabular-nums w-40 text-[13px]"
                    >
                      {TIER_RULE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-[var(--line)] px-4 py-3">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--special)]">
                        特种船（Special）
                      </div>
                      <div className="text-[12px] text-[var(--sub)]">
                        煤炭 / 钢铁 / 研发局 / 活动特种战舰，默认收录 VII 级及以上
                      </div>
                    </div>
                    <select
                      aria-label="特种船最低收录等级"
                      value={prefs.rules.minSpecialTier}
                      onChange={(e) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          rules: {
                            ...prev.rules,
                            minSpecialTier: Number(e.target.value),
                          },
                        }))
                      }
                      className="paper-input tabular-nums w-40 text-[13px]"
                    >
                      {TIER_RULE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-[var(--line)] px-4 py-3">
                    <div>
                      <div className="text-[13px] font-medium text-[var(--ink)]">
                        银币船（Silver）
                      </div>
                      <div className="text-[12px] text-[var(--sub)]">
                        科技树研发船与超级战舰，默认仅收录 X 级与超级船
                      </div>
                    </div>
                    <select
                      aria-label="银币船最低收录等级"
                      value={prefs.rules.minSilverTier}
                      onChange={(e) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          rules: {
                            ...prev.rules,
                            minSilverTier: Number(e.target.value),
                          },
                        }))
                      }
                      className="paper-input tabular-nums w-40 text-[13px]"
                    >
                      {TIER_RULE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* Manual Search & Add Ship / Whitelist */}
              <section className="space-y-3">
                <div>
                  <h4 className="text-[13px] font-medium text-[var(--ink)]">
                    手动搜索加入战舰（额外收录白名单 / 立即入港）
                  </h4>
                  <p className="mt-0.5 text-[12px] text-[var(--sub)]">
                    可搜索任意低级银币船或特定战舰（支持 zh_sg 船名、国家、舰种、等级），加入白名单后同步时永久保留，也可直接一键添加到当前港口。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search
                      size={14}
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--faint)]"
                    />
                    <input
                      type="search"
                      aria-label="搜索全船目录"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="搜索 zh_sg 船名，如 基林、兴登堡、北卡罗来纳、VI DD…"
                      className="paper-input w-full pl-8 text-[13px]"
                    />
                  </div>

                  <select
                    aria-label="按国家筛选目录"
                    value={searchNation}
                    onChange={(e) =>
                      setSearchNation(e.target.value as ShipNation | 'all')
                    }
                    className="paper-input text-[13px]"
                  >
                    <option value="all">全部国家</option>
                    {SHIP_NATIONS.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label}
                      </option>
                    ))}
                  </select>

                  {fetchedSession && (
                    <div className="seg" role="group" aria-label="搜索范围">
                      <button
                        type="button"
                        className={searchScope === 'catalog' ? 'on' : ''}
                        onClick={() => setSearchScope('catalog')}
                      >
                        全目录
                      </button>
                      <button
                        type="button"
                        className={searchScope === 'garage' ? 'on' : ''}
                        onClick={() => setSearchScope('garage')}
                      >
                        仅在港 ({fetchedSession.ships.length})
                      </button>
                    </div>
                  )}
                </div>

                {searchQuery.trim() && (
                  <div className="card thin-scroll max-h-[240px] overflow-y-auto">
                    {searchResults.length === 0 ? (
                      <div className="px-4 py-6 text-center text-[12px] text-[var(--faint)]">
                        未找到匹配的战舰
                      </div>
                    ) : (
                      searchResults.map((entry) => {
                        const alreadyInPort = Boolean(
                          findExistingRosterShip(ships, entry),
                        );
                        const inWhitelist = whitelistSet.has(entry.wgShipId);
                        return (
                          <div
                            key={entry.wgShipId}
                            className="flex flex-wrap items-center gap-2.5 border-t border-[var(--line)] px-3.5 py-2 text-[13px] first:border-t-0 hover:bg-[var(--hover)]"
                          >
                            <span className="cls-code w-7 shrink-0">
                              {CLASS_CODE_MAP[entry.type]}
                            </span>
                            <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                              {TIER_LABEL[entry.tier] ?? entry.tier}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                              {entry.nameZhSg}
                            </span>
                            <span className="shrink-0 text-[12px] text-[var(--sub)]">
                              {NATION_LABEL_MAP[entry.nation]}
                            </span>
                            <span
                              className={`cat-label ${entry.category} w-8 shrink-0 text-right`}
                            >
                              {CAT_SHORT[entry.category]}
                            </span>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleWhitelist(entry.wgShipId)}
                                className={`rounded-[6px] border px-2 py-1 text-[11px] transition-colors ${
                                  inWhitelist
                                    ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                                    : 'border-[var(--line)] bg-[var(--panel)] text-[var(--sub)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {inWhitelist ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Check size={11} />
                                    白名单
                                  </span>
                                ) : (
                                  '加白名单'
                                )}
                              </button>

                              {alreadyInPort ? (
                                <span className="px-1.5 text-[11px] text-[var(--faint)]">
                                  已在港
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleQuickAddShipToPort(entry)}
                                  className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--accent)] bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                                >
                                  <Plus size={11} />
                                  <span>加入港口</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </section>

              {/* Whitelist Management */}
              <section className="space-y-2">
                <h4 className="tabular-nums text-[12px] font-medium text-[var(--sub)]">
                  额外收录白名单（{whitelistEntries.length} 艘 · 同步时不受等级下限过滤）
                </h4>

                {whitelistEntries.length === 0 ? (
                  <div className="rounded-[var(--radius)] border border-[var(--line)] px-4 py-3 text-[12px] text-[var(--faint)]">
                    尚未添加白名单战舰，可通过上方搜索栏加入规则外的低级船或心仪战舰
                  </div>
                ) : (
                  <div className="card thin-scroll max-h-[180px] overflow-y-auto">
                    {whitelistEntries.map((entry) => {
                      const alreadyInPort = Boolean(
                        findExistingRosterShip(ships, entry),
                      );
                      return (
                        <div
                          key={entry.wgShipId}
                          className="flex items-center gap-2.5 border-t border-[var(--line)] px-3.5 py-2 text-[13px] first:border-t-0"
                        >
                          <span className="cls-code w-7 shrink-0">
                            {CLASS_CODE_MAP[entry.type]}
                          </span>
                          <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                            {TIER_LABEL[entry.tier] ?? entry.tier}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                            {entry.nameZhSg}
                          </span>
                          <span className="shrink-0 text-[12px] text-[var(--sub)]">
                            {NATION_LABEL_MAP[entry.nation]}
                          </span>
                          <span
                            className={`cat-label ${entry.category} w-8 shrink-0 text-right`}
                          >
                            {CAT_SHORT[entry.category]}
                          </span>
                          {!alreadyInPort && (
                            <button
                              type="button"
                              onClick={() => handleQuickAddShipToPort(entry)}
                              className="text-[12px] font-medium text-[var(--accent)] hover:underline"
                            >
                              立即入港
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleWhitelist(entry.wgShipId)}
                            className="text-[12px] text-[var(--faint)] transition-colors hover:text-[var(--warn)]"
                          >
                            移出
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================= TAB 3: EXCLUSION LIST ================= */}
          {activeTab === 'excluded' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-[var(--sub)]">
                  在战舰详情抽屉中手动删除的战舰会自动记录于此，后续同步 WG 港口时将被跳过，不会自动加回。
                </p>
                {excludedShips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      store.clearExcludedShips();
                      onToast('已清空同步排除名单', { undoable: true });
                    }}
                    className="text-[12px] text-[var(--faint)] transition-colors hover:text-[var(--warn)]"
                  >
                    清空全部
                  </button>
                )}
              </div>

              {excludedShips.length === 0 ? (
                <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] py-10 text-center text-[13px] text-[var(--faint)]">
                  当前同步排除名单为空
                </div>
              ) : (
                <div className="card thin-scroll max-h-[360px] overflow-y-auto">
                  {excludedShips.map((rec) => (
                    <div
                      key={rec.key}
                      className="flex flex-wrap items-center gap-2.5 border-t border-[var(--line)] px-3.5 py-2.5 text-[13px] first:border-t-0"
                    >
                      <span className="cls-code w-7 shrink-0">
                        {CLASS_CODE_MAP[rec.type]}
                      </span>
                      <span className="tabular-nums w-8 shrink-0 text-[12px] text-[var(--sub)]">
                        {TIER_LABEL[rec.tier] ?? rec.tier}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink)]">
                        {rec.name}
                      </span>
                      <span className="shrink-0 text-[12px] text-[var(--sub)]">
                        {NATION_LABEL_MAP[rec.nation]}
                      </span>
                      <span
                        className={`cat-label ${rec.category} w-8 shrink-0 text-right`}
                      >
                        {CAT_SHORT[rec.category]}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRestoreExcludedImmediately(rec)}
                          className="text-[12px] font-medium text-[var(--accent)] hover:underline"
                        >
                          恢复入港
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            store.removeExcludedShip(rec.key);
                            onToast(`已将「${rec.name}」移出排除名单`, {
                              undoable: true,
                            });
                          }}
                          className="text-[12px] text-[var(--faint)] transition-colors hover:text-[var(--ink)]"
                        >
                          仅移出
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--bg)] px-6 py-3.5">
          {activeTab === 'sync' && preview ? (
            <>
              <span className="tabular-nums text-[12px] text-[var(--sub)]">
                将新增 {selectedAddIds.size} · 恢复 {selectedRestoreIds.size} · 移除{' '}
                {selectedRemoveIds.size}
                {preview.backfillWgIdCount > 0
                  ? ` · 回填 ${preview.backfillWgIdCount} 艘 WG ID`
                  : ''}
                （保留全部舰长与备注）
              </span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={onClose} className="paper-btn">
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleApplySync}
                  disabled={totalPendingChanges === 0 && !normalizeMatchedNames}
                  className="paper-btn-primary disabled:opacity-50"
                >
                  确认合并到港口
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-[12px] text-[var(--faint)]">
                所有更改均保存在本地浏览器，支持 Ctrl+Z 撤销
              </span>
              <button type="button" onClick={onClose} className="paper-btn">
                完成
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
