import { cleanCaptainName } from '@/components/CaptainMark';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { NATION_LABEL_MAP, ROMAN_TIERS, SHIP_CLASSES, SHIP_NATIONS } from '@shared/constants';
import type { ShipClass, ShipNation } from '@shared/types';
import { RANK_META } from '@/components/UI';
import { ShipClassIcon } from '@/components/ShipClassIcon';
import { SkillTreeGrid, skills, specials } from '@/components/simulator/SkillTreeGrid';
import { Segmented } from '@/components/primitives/Segmented';
import { SelectPill } from '@/components/primitives/SelectPill';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import {
  calculateBuildPoints,
  canToggleSkill,
  getImprovedBonusForSkill,
} from '@/engine/skillSimulator';

export interface SimulatorPageProps {
  initialNation?: ShipNation;
  initialCaptainId?: string | null;
  initialShipClass?: ShipClass;
  onJumpToShip?: (nation: ShipNation, shipId: string) => void;
  onToast: (message: string) => void;
}

const RANK_ORDER = { legendary: 0, seasoned: 1, collab: 2, normal: 2 } as const;

export function SimulatorPage({
  initialNation,
  initialCaptainId,
  initialShipClass,
  onJumpToShip,
  onToast,
}: SimulatorPageProps) {
  const store = useRosterStore();
  const { captains, ships } = getActiveRoster(store);

  const initialCap = initialCaptainId ? captains[initialCaptainId] : undefined;
  const [nation, setNation] = useState<ShipNation>(
    initialNation ?? initialCap?.nations[0] ?? 'usa',
  );

  const nationCaptains = useMemo(
    () =>
      Object.values(captains)
        .filter((c) => c.nations.includes(nation))
        .sort(
          (a, b) =>
            RANK_ORDER[a.rank] - RANK_ORDER[b.rank] ||
            (b.level ?? -1) - (a.level ?? -1) ||
            a.name.localeCompare(b.name, 'zh-Hans-CN'),
        ),
    [captains, nation],
  );

  const [selectedCapId, setSelectedCapId] = useState<string>(
    initialCap?.id ?? nationCaptains[0]?.id ?? '',
  );
  const [shipClass, setShipClass] = useState<ShipClass>(
    initialShipClass ?? 'Battleship',
  );
  const [limitByLevel, setLimitByLevel] = useState(false);
  const [focusedSkillId, setFocusedSkillId] = useState<string>('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Ensure a valid captain is always selected when switching nation
  const captain =
    (selectedCapId &&
    captains[selectedCapId]?.nations.includes(nation)
      ? captains[selectedCapId]
      : nationCaptains[0]) ?? undefined;

  const currentBuild = captain?.builds[shipClass] ?? {
    label: '',
    note: '',
    skillIds: [],
  };

  // Local buffered text inputs for smooth typing + debounced auto-save (keeps undo stack clean)
  const [draftLabel, setDraftLabel] = useState(currentBuild.label ?? '');
  const [draftNote, setDraftNote] = useState(currentBuild.note ?? '');
  const saveTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);

  const captainIdForEffect = captain?.id ?? '';
  const buildLabelFromStore = currentBuild.label ?? '';
  const buildNoteFromStore = currentBuild.note ?? '';

  useEffect(() => {
    setDraftLabel(buildLabelFromStore);
    setDraftNote(buildNoteFromStore);
  }, [captainIdForEffect, shipClass, buildLabelFromStore, buildNoteFromStore]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    };
  }, []);

  const markSaved = () => {
    setSaveState('saved');
    if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 2200);
  };

  const scheduleTextSave = (nextLabel: string, nextNote: string) => {
    if (!captain) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetCapId = captain.id;
    const targetClass = shipClass;
    saveTimerRef.current = window.setTimeout(() => {
      store.updateCaptainBuild(targetCapId, targetClass, {
        label: nextLabel,
        note: nextNote,
        updatedAt: new Date().toISOString(),
      });
      markSaved();
    }, 450);
  };

  const flushTextSaveNow = () => {
    if (!captain) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      store.updateCaptainBuild(captain.id, shipClass, {
        label: draftLabel,
        note: draftNote,
        updatedAt: new Date().toISOString(),
      });
      markSaved();
    }
  };

  const handleSkillIdsChange = (skillIds: string[]) => {
    if (!captain) return;
    store.updateCaptainBuild(captain.id, shipClass, {
      skillIds,
      presetId: undefined,
      updatedAt: new Date().toISOString(),
    });
    markSaved();
  };

  const limit =
    captain && limitByLevel && captain.level !== null ? captain.level : 21;

  const classNodes = skills.skillsByClass[shipClass];
  const detailNode =
    classNodes.find((n) => n.id === focusedSkillId) ?? classNodes[0];
  const detailImproved =
    captain && detailNode
      ? getImprovedBonusForSkill(captain, shipClass, detailNode.moKey, specials)
      : undefined;
  const detailToggle = detailNode
    ? canToggleSkill(shipClass, currentBuild.skillIds, detailNode.id, skills, limit)
    : null;

  const affectedShips = useMemo(() => {
    if (!captain) return [];
    return Object.values(ships)
      .filter((s) => s.type === shipClass && s.assignedCaptainId === captain.id)
      .sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name, 'zh-Hans-CN'));
  }, [ships, captain, shipClass]);

  const nationOptions = useMemo(
    () =>
      SHIP_NATIONS.map((n) => ({
        value: n.id,
        label: n.label,
        meta: `${Object.values(captains).filter((c) => c.nations.includes(n.id)).length}人`,
      })),
    [captains],
  );

  const captainOptions = useMemo(
    () =>
      nationCaptains.map((c) => ({
        value: c.id,
        label: cleanCaptainName(c.name),
        meta: c.level !== null ? `Lv.${c.level}` : '未定级',
        group: RANK_META[c.rank === 'collab' ? 'normal' : c.rank].label,
        badgeColor: RANK_META[c.rank].color,
      })),
    [nationCaptains],
  );

  const classSegments = useMemo(
    () =>
      SHIP_CLASSES.map((c) => {
        const pts = captain
          ? calculateBuildPoints(captain.builds[c.id]?.skillIds ?? [], skills)
          : 0;
        return {
          value: c.id,
          label: c.shortLabel,
          icon: <ShipClassIcon type={c.id} size={14} />,
          badge: pts > 0 ? pts : undefined,
        };
      }),
    [captain],
  );

  return (
    <div className="mx-auto max-w-[1280px] space-y-4">
      {/* Compact Header Row (No oversized Hero box) */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="font-mono-tech text-[10px] tracking-[0.22em] text-slate-400 uppercase">
              CAPTAIN BUILD
            </p>
            <h1 className="font-editorial text-[26px] leading-tight text-slate-900">
              舰长加点
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pl-2">
            <SelectPill
              ariaLabel="选择系别"
              prefixLabel="系别"
              value={nation}
              options={nationOptions}
              onChange={(nextNation) => {
                flushTextSaveNow();
                setNation(nextNation);
                const first = Object.values(captains)
                  .filter((c) => c.nations.includes(nextNation))
                  .sort(
                    (a, b) =>
                      RANK_ORDER[a.rank] - RANK_ORDER[b.rank] ||
                      (b.level ?? -1) - (a.level ?? -1),
                  )[0];
                setSelectedCapId(first?.id ?? '');
              }}
            />

            <SelectPill
              ariaLabel="选择舰长"
              prefixLabel="舰长"
              value={captain?.id ?? ''}
              options={captainOptions}
              placeholder="该系暂无舰长"
              menuClassName="min-w-[260px]"
              onChange={(nextId) => {
                flushTextSaveNow();
                setSelectedCapId(nextId);
              }}
            />

            {captain && captain.nations.length > 1 && (
              <span className="text-[11px] text-slate-400">
                双系同步 ({captain.nations.map((n) => NATION_LABEL_MAP[n]).join(' / ')})
              </span>
            )}
          </div>
        </div>

        {/* Auto-save indicator + Class Segmented */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono-tech inline-flex items-center gap-1 text-[11px] text-slate-400">
            {saveState === 'saving' ? (
              '保存中…'
            ) : saveState === 'saved' ? (
              <span className="inline-flex items-center gap-1 text-slate-900">
                <Check size={12} /> 已自动保存至该舰长
              </span>
            ) : captain ? (
              '更改自动保存'
            ) : (
              '请先在分配台新增舰长'
            )}
          </span>

          <Segmented<ShipClass>
            ariaLabel="舰种加点页签"
            value={shipClass}
            options={classSegments}
            onChange={(nextClass) => {
              flushTextSaveNow();
              setShipClass(nextClass);
              setFocusedSkillId('');
            }}
          />
        </div>
      </header>

      {/* Main 2-Column Workspace: Left 8 cols Skill Matrix, Right 4 cols Single Hairline Panel */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        <section className="glass-panel rounded-[28px] p-6 lg:col-span-8">
          <SkillTreeGrid
            type={shipClass}
            ids={currentBuild.skillIds}
            limit={limit}
            captain={captain}
            limitByLevel={limitByLevel}
            onToggleLimitByLevel={setLimitByLevel}
            focusedSkillId={detailNode?.id ?? ''}
            onFocusSkill={setFocusedSkillId}
            onChange={handleSkillIdsChange}
            onToast={onToast}
          />
        </section>

        {/* Right Panel: Single glass-panel divided by hairlines into 3 clean sections */}
        <aside className="glass-panel divide-y divide-[var(--glass-border)] rounded-[28px] lg:col-span-4">
          {/* Section 1: Playstyle Label + Personal Custom Note */}
          <div className="space-y-3.5 p-6">
            <div>
              <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                BUILD IDENTITY · 定位与备注
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                自动同步显示在分配台与洗点清单中
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="build-label-input"
                className="block text-[11px] text-slate-500"
              >
                流派短名
              </label>
              <input
                id="build-label-input"
                type="text"
                disabled={!captain}
                value={draftLabel}
                maxLength={24}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftLabel(val);
                  scheduleTextSave(val, draftNote);
                }}
                onBlur={flushTextSaveNow}
                placeholder="如：副炮战列、常规生存、rpf炮驱"
                className="h-9 w-full rounded-xl bg-white/75 px-3 text-[13px] text-slate-900 ring-1 ring-[var(--glass-border)] outline-none transition-colors placeholder:text-slate-400 focus:bg-white focus:ring-[var(--glass-border-strong)] disabled:opacity-50"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="build-note-input"
                className="block text-[11px] text-slate-500"
              >
                自定义加点备注
              </label>
              <textarea
                id="build-note-input"
                rows={3}
                disabled={!captain}
                value={draftNote}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftNote(val);
                  scheduleTextSave(draftLabel, val);
                }}
                onBlur={flushTextSaveNow}
                placeholder="写给自己看的加点思路、适用船型、升级补点顺序…"
                className="thin-scroll w-full resize-none rounded-xl bg-white/75 px-3 py-2 text-[12px] leading-5 text-slate-800 ring-1 ring-[var(--glass-border)] outline-none transition-colors placeholder:text-slate-400 focus:bg-white focus:ring-[var(--glass-border-strong)] disabled:opacity-50"
              />
            </div>
          </div>

          {/* Section 2: Hover-Following Skill Details */}
          <div className="min-h-[150px] space-y-2 p-6">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                SKILL DETAIL
              </p>
              {detailNode && (
                <span className="font-mono-tech text-[11px] text-slate-400">
                  {detailNode.cost} PT
                </span>
              )}
            </div>

            {detailNode && (
              <>
                <h3 className="font-editorial text-[18px] text-slate-900">
                  {detailNode.nameZh}
                </h3>
                {detailNode.moDesc && (
                  <p className="text-[12px] leading-5 text-slate-500">
                    {detailNode.moDesc}
                  </p>
                )}
                <p className="text-[12px] leading-5 text-slate-700">
                  {detailNode.effectSummary}
                </p>
                {detailImproved && (
                  <p className="pt-0.5 text-[12px] leading-5 font-medium text-[var(--champagne-gold)]">
                    ◆ 舰长强化：{detailImproved.bonusSummary}
                  </p>
                )}
                {detailToggle && !detailToggle.allowed && detailToggle.reason && (
                  <p className="pt-0.5 text-[11px] text-slate-400">
                    暂不可选：{detailToggle.reason}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Section 3: Ships Using This Build + Subtle Reset */}
          <div className="space-y-3 p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                应用战舰 · {affectedShips.length}
              </p>
              {captain && currentBuild.skillIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-red-600"
                >
                  <RotateCcw size={11} />
                  <span>重置本舰种</span>
                </button>
              )}
            </div>

            {affectedShips.length === 0 ? (
              <p className="text-[12px] text-slate-400">
                该舰长在此舰种下暂未指派战舰
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {affectedShips.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onJumpToShip?.(s.nation, s.id)}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full bg-white/70 px-2.5 text-[12px] text-slate-700 ring-1 ring-[var(--glass-border)] transition-colors hover:bg-white hover:text-slate-900 hover:ring-[var(--glass-border-strong)]"
                  >
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      {ROMAN_TIERS[s.tier]}
                    </span>
                    <span>{s.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="重置本舰种加点？"
        description={`将清空「${cleanCaptainName(captain?.name ?? '')}」当前舰种的所有已选技能点（流派名与备注会保留，可随时 Ctrl+Z 撤销）。`}
        confirmLabel="清空技能点"
        danger
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          handleSkillIdsChange([]);
          onToast('已清空本舰种技能点');
        }}
      />
    </div>
  );
}
