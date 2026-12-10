import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronRight, Search, X } from 'lucide-react';
import {
  CLASS_LABEL_MAP,
  NATION_LABEL_MAP,
  ROMAN_TIERS,
  SHIP_CLASSES,
  SHIP_NATIONS,
} from '@shared/constants';
import type { ShipClass, ShipNation } from '@shared/types';
import type { Captain, RosterShip, SkillDataset } from '@/types/domain';
import skillsRaw from '@/data/skills.zh-sg.json';
import { CaptainMark, cleanCaptainName } from '@/components/CaptainMark';
import { HairlineMeter } from '@/components/primitives/HairlineMeter';
import { validateRoster } from '@/engine/validator';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';

const skillsData = skillsRaw as unknown as SkillDataset;
const BIG_UNASSIGNED_NATIONS: ShipNation[] = ['usa', 'japan', 'germany', 'ussr'];

export interface OverviewPageProps {
  onSelectNation: (
    nation: ShipNation,
    opts?: { shipId?: string; captainId?: string },
  ) => void;
  onOpenSimulator: (captainId: string, shipClass: ShipClass) => void;
  onOpenPlanner: (nation?: ShipNation) => void;
  onOpenDataCenter: () => void;
}

interface SearchHit {
  kind: 'ship' | 'captain';
  id: string;
  nation: ShipNation;
  title: string;
  subtitle: string;
  ship?: RosterShip;
  captain?: Captain;
  matchedClass?: ShipClass;
}

export function OverviewPage({
  onSelectNation,
  onOpenSimulator,
  onOpenPlanner,
}: OverviewPageProps) {
  const store = useRosterStore();
  const { captains, ships } = getActiveRoster(store);

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const shipList = useMemo(() => Object.values(ships), [ships]);
  const capList = useMemo(() => Object.values(captains), [captains]);
  const issues = useMemo(
    () => validateRoster(captains, ships, skillsData),
    [captains, ships],
  );

  const assignedShips = useMemo(
    () => shipList.filter((s) => s.assignedCaptainId !== null).length,
    [shipList],
  );
  const unassignedShips = shipList.length - assignedShips;
  const assignedPct =
    shipList.length > 0 ? Math.round((assignedShips / shipList.length) * 100) : 0;

  const rankCounts = useMemo(() => {
    let legendary = 0;
    let seasoned = 0;
    let favorite = 0;
    for (const c of capList) {
      if (c.rank === 'legendary') legendary += 1;
      else if (c.rank === 'seasoned') seasoned += 1;
      if (c.favorite) favorite += 1;
    }
    return { legendary, seasoned, favorite };
  }, [capList]);

  const seriousIssues = useMemo(
    () => issues.filter((i) => i.severity === 'error' || i.severity === 'warning'),
    [issues],
  );

  const nationRows = useMemo(() => {
    return SHIP_NATIONS.map((n) => {
      const nShips = shipList.filter((s) => s.nation === n.id);
      const nCaps = capList.filter((c) => c.nations.includes(n.id));
      const nAssigned = nShips.filter((s) => s.assignedCaptainId !== null).length;
      const nUnassigned = nShips.length - nAssigned;
      const pct = nShips.length > 0 ? Math.round((nAssigned / nShips.length) * 100) : 0;
      const nIssues = issues.filter((i) => i.nation === n.id);
      const errCount = nIssues.filter((i) => i.severity === 'error').length;
      const warnCount = nIssues.filter((i) => i.severity === 'warning').length;
      const legendaryCount = nCaps.filter((c) => c.rank === 'legendary').length;
      const seasonedCount = nCaps.filter((c) => c.rank === 'seasoned').length;
      return {
        nation: n,
        totalShips: nShips.length,
        assigned: nAssigned,
        unassigned: nUnassigned,
        pct,
        captainCount: nCaps.length,
        legendaryCount,
        seasonedCount,
        errCount,
        warnCount,
      };
    });
  }, [shipList, capList, issues]);

  const searchHits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: SearchHit[] = [];

    for (const cap of capList) {
      const cleanName = cleanCaptainName(cap.name);
      const matchedClass = SHIP_CLASSES.find((cls) => {
        const b = cap.builds[cls.id];
        return (
          b?.label?.toLowerCase().includes(q) ||
          b?.note?.toLowerCase().includes(q)
        );
      })?.id;
      const textHit =
        cleanName.toLowerCase().includes(q) ||
        cap.name.toLowerCase().includes(q) ||
        cap.note.toLowerCase().includes(q) ||
        !!matchedClass;
      if (textHit) {
        const activeBuild = matchedClass
          ? cap.builds[matchedClass]
          : SHIP_CLASSES.map((c) => cap.builds[c.id]).find((b) => b.label || b.note);
        results.push({
          kind: 'captain',
          id: cap.id,
          nation: cap.nations[0],
          title: cleanName,
          subtitle: [
            NATION_LABEL_MAP[cap.nations[0]],
            cap.level !== null ? `Lv.${cap.level}` : '未定级',
            activeBuild?.label || activeBuild?.note?.slice(0, 24),
          ]
            .filter(Boolean)
            .join(' · '),
          captain: cap,
          matchedClass,
        });
      }
      if (results.length >= 10) break;
    }

    for (const ship of shipList) {
      const cap = ship.assignedCaptainId ? captains[ship.assignedCaptainId] : null;
      const cleanOwner = cap ? cleanCaptainName(cap.name) : '';
      const build = cap?.builds[ship.type];
      const hit =
        ship.name.toLowerCase().includes(q) ||
        ship.note.toLowerCase().includes(q) ||
        (ship.desiredBuildTag || '').toLowerCase().includes(q) ||
        cleanOwner.toLowerCase().includes(q) ||
        (build?.label?.toLowerCase().includes(q) ?? false) ||
        (build?.note?.toLowerCase().includes(q) ?? false);
      if (hit) {
        results.push({
          kind: 'ship',
          id: ship.id,
          nation: ship.nation,
          title: ship.name,
          subtitle: [
            NATION_LABEL_MAP[ship.nation],
            ROMAN_TIERS[ship.tier],
            CLASS_LABEL_MAP[ship.type],
            cleanOwner || '未分配',
          ].join(' · '),
          ship,
        });
      }
      if (results.length >= 20) break;
    }

    return results;
  }, [query, capList, shipList, captains]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      {/* Hero Summary Panel */}
      <section className="glass-panel rounded-[26px] p-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
          <div>
            <p className="font-mono-tech text-[10px] tracking-[0.22em] text-slate-400 uppercase">
              PORT COMMAND · 亚服港口
            </p>
            <h1 className="font-editorial mt-1 text-[26px] leading-tight text-slate-900">
              港口总览
            </h1>
          </div>

          {/* Global Instant Search */}
          <div ref={searchBoxRef} className="relative w-full max-w-sm">
            <Search
              size={14}
              strokeWidth={1.7}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              aria-label="全港口跨系瞬搜"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="搜战舰、舰长、流派或加点备注…"
              className="h-9 w-full rounded-full border border-[var(--glass-border)] bg-white/80 pl-9 pr-8 text-[12px] text-slate-800 outline-none transition-colors placeholder:text-slate-400 focus:border-[var(--glass-border-strong)] focus:bg-white"
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X size={13} />
              </button>
            )}

            {searchFocused && query.trim() && (
              <div className="glass-panel-strong thin-scroll absolute right-0 top-[calc(100%+8px)] z-40 max-h-80 w-full overflow-y-auto rounded-2xl p-1.5">
                {searchHits.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[12px] text-slate-400">
                    未找到匹配「{query.trim()}」的战舰或舰长
                  </p>
                ) : (
                  searchHits.map((hit) => (
                    <div
                      key={`${hit.kind}-${hit.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-900/[0.04]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          onSelectNation(hit.nation, {
                            shipId: hit.ship?.id,
                            captainId: hit.captain?.id,
                          });
                        }}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                      >
                        <span className="font-mono-tech w-8 shrink-0 text-[10px] text-slate-400">
                          {hit.kind === 'captain' ? '舰长' : '战舰'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 truncate text-[13px] font-medium text-slate-900">
                            {hit.captain && (
                              <CaptainMark
                                rank={hit.captain.rank}
                                favorite={hit.captain.favorite}
                                size={12}
                              />
                            )}
                            <span className="truncate">{hit.title}</span>
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {hit.subtitle}
                          </div>
                        </div>
                      </button>
                      {hit.kind === 'captain' && hit.captain && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchFocused(false);
                            onOpenSimulator(
                              hit.captain!.id,
                              hit.matchedClass ?? 'Battleship',
                            );
                          }}
                          className="shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11px] text-slate-600 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-900"
                        >
                          加点
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* 4 Clean Hairline-Separated KPI Columns */}
        <div className="grid grid-cols-2 gap-y-5 border-t border-[var(--glass-border)] pt-5 lg:grid-cols-4 lg:divide-x lg:divide-[var(--glass-border)]">
          <div className="lg:pr-6">
            <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              在港战舰
            </p>
            <div className="mt-1.5 flex items-baseline gap-2.5">
              <span className="font-mono-tech text-[30px] font-light leading-none text-slate-900">
                {shipList.length}
              </span>
              <span className="font-mono-tech text-[12px] text-slate-400">
                已配 {assignedShips} · {assignedPct}%
              </span>
            </div>
            <HairlineMeter value={assignedShips} max={shipList.length} className="mt-3" />
          </div>

          <div className="lg:px-6">
            <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              舰长总数
            </p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono-tech text-[30px] font-light leading-none text-slate-900">
                {capList.length}
              </span>
            </div>
            <p className="font-mono-tech mt-2.5 flex items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <CaptainMark rank="legendary" size={11} />
                传奇 {rankCounts.legendary}
              </span>
              <span className="inline-flex items-center gap-1">
                <CaptainMark rank="seasoned" size={11} />
                老练 {rankCounts.seasoned}
              </span>
              {rankCounts.favorite > 0 && (
                <span className="inline-flex items-center gap-1">
                  <CaptainMark rank="normal" favorite size={11} />
                  {rankCounts.favorite}
                </span>
              )}
            </p>
          </div>

          <div className="lg:px-6">
            <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              待分配战舰
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[30px] font-light leading-none text-slate-900">
                {unassignedShips}
              </span>
              <button
                type="button"
                onClick={() => onOpenPlanner('usa')}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-slate-800"
              >
                <span>智能分配</span>
                <ArrowRight size={13} />
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400">
              {BIG_UNASSIGNED_NATIONS.map((nid) => {
                const row = nationRows.find((r) => r.nation.id === nid);
                if (!row || row.unassigned === 0) return null;
                return (
                  <button
                    key={nid}
                    type="button"
                    onClick={() => onSelectNation(nid)}
                    className="font-mono-tech cursor-pointer transition-colors hover:text-slate-900"
                  >
                    {row.nation.label} {row.unassigned}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:pl-6">
            <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              银币绑定检查
            </p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="font-mono-tech text-[30px] font-light leading-none text-slate-900">
                {seriousIssues.length}
              </span>
              {seriousIssues[0] && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectNation(seriousIssues[0].nation, {
                      shipId: seriousIssues[0].shipId,
                      captainId: seriousIssues[0].captainId,
                    })
                  }
                  className="cursor-pointer text-[12px] text-slate-600 transition-colors hover:text-slate-900"
                >
                  去查看 →
                </button>
              )}
            </div>
            <p className="mt-2.5 text-[11px] text-slate-400">
              {seriousIssues.length === 0
                ? '全部绑定关系正常'
                : `${seriousIssues.length} 处银币船绑定需核对`}
            </p>
          </div>
        </div>
      </section>

      {/* Spacious 4-Column 13-Nation List (No dense 5-class matrix clutter) */}
      <section className="glass-panel overflow-hidden rounded-[26px]">
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-7 py-4">
          <div className="flex items-baseline gap-3">
            <h2 className="font-editorial text-[18px] text-slate-900">全系分配清单</h2>
            <span className="font-mono-tech text-[11px] text-slate-400">
              13 NATIONS
            </span>
          </div>
          <span className="text-[12px] text-slate-400">点击系别进入分配台</span>
        </div>

        {/* Fixed 4-Column Grid Header */}
        <div className="font-mono-tech grid grid-cols-[180px_minmax(220px,1fr)_220px_130px] items-center gap-8 border-b border-[var(--glass-border)] px-7 py-2.5 text-[10px] tracking-[0.18em] text-slate-400 uppercase max-md:grid-cols-[120px_1fr_90px]">
          <span>系别</span>
          <span>分配进度</span>
          <span className="max-md:hidden">舰长配置</span>
          <span className="text-right">状态</span>
        </div>

        {/* 13 Spacious Rows (h-14) */}
        <div className="divide-y divide-[var(--glass-border)]">
          {nationRows.map((row) => (
            <div
              key={row.nation.id}
              onClick={() => onSelectNation(row.nation.id)}
              className="group grid h-14 cursor-pointer grid-cols-[180px_minmax(220px,1fr)_220px_130px] items-center gap-8 px-7 transition-colors duration-150 hover:bg-slate-900/[0.025] max-md:grid-cols-[120px_1fr_90px]"
            >
              {/* Col 1: Nation */}
              <div className="flex items-baseline gap-2.5">
                <span className="text-[14px] font-medium text-slate-900">
                  {row.nation.label}
                </span>
                <span className="font-mono-tech text-[11px] text-slate-400">
                  {row.nation.shortCode}
                </span>
              </div>

              {/* Col 2: Progress Track + Clean Percentage */}
              <div className="grid grid-cols-[1fr_108px] items-center gap-4">
                <HairlineMeter value={row.assigned} max={row.totalShips} />
                <div className="font-mono-tech text-right text-[12px]">
                  <span
                    className={
                      row.pct === 100
                        ? 'font-medium text-slate-900'
                        : row.pct === 0
                          ? 'text-slate-400'
                          : 'font-medium text-slate-700'
                    }
                  >
                    {row.pct}%
                  </span>
                  <span className="ml-2 text-[11px] text-slate-400">
                    {row.assigned}/{row.totalShips}
                  </span>
                </div>
              </div>

              {/* Col 3: Captains with monochrome black icons */}
              <div className="font-mono-tech flex items-center gap-4 text-[12px] text-slate-500 max-md:hidden">
                <span className="w-12 text-slate-700">{row.captainCount} 名</span>
                <span className="inline-flex items-center gap-1">
                  <CaptainMark rank="legendary" size={12} />
                  <span>{row.legendaryCount}</span>
                </span>
                {row.seasonedCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <CaptainMark rank="seasoned" size={12} />
                    <span>{row.seasonedCount}</span>
                  </span>
                )}
              </div>

              {/* Col 4: Status */}
              <div className="flex items-center justify-end gap-2">
                {row.errCount > 0 ? (
                  <span className="font-mono-tech text-[12px] text-red-600">
                    {row.errCount} 冲突
                  </span>
                ) : row.warnCount > 0 ? (
                  <span className="font-mono-tech text-[12px] text-amber-700">
                    {row.warnCount} 警告
                  </span>
                ) : row.unassigned > 0 ? (
                  <span className="font-mono-tech text-[12px] text-slate-400">
                    待配 {row.unassigned}
                  </span>
                ) : (
                  <span className="font-mono-tech text-[12px] font-medium text-slate-800">
                    已齐备
                  </span>
                )}
                <ChevronRight
                  size={14}
                  className="text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-slate-700"
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
