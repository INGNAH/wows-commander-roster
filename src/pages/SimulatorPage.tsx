import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { NATION_LABEL_MAP, SHIP_CLASSES } from '@shared/constants';
import type { ShipClass, ShipNation } from '@shared/types';
import type { BuildPreset, Captain } from '@/types/domain';
import { cleanCaptainName } from '@/components/CaptainMark';
import { SkillTreeGrid, skills } from '@/components/simulator/SkillTreeGrid';
import { CaptainFormModal } from '@/components/workbench/CaptainFormModal';
import {
  TIER_LABEL,
  formatTieredShipName,
} from '@/components/workbench/ShipDetailDrawer';
import { ConfirmDialog } from '@/components/primitives/ConfirmPopover';
import { getActiveRoster, useRosterStore } from '@/store/useRosterStore';
import { calculateBuildPoints } from '@/engine/skillSimulator';

export interface SimulatorPageProps {
  nation: ShipNation;
  targetCaptainRequest?: {
    captainId: string;
    shipClass: ShipClass;
    nonce: number;
  } | null;
  onJumpToShip: (nation: ShipNation, shipId: string) => void;
  onToast: (message: string, opts?: { undoable?: boolean }) => void;
}

const RANK_ORDER = { legendary: 0, seasoned: 1, collab: 2, normal: 2 } as const;

function QuickLevelInput({
  level,
  onCommit,
}: {
  level: number | null;
  onCommit: (next: number | null) => void;
}) {
  const [val, setVal] = useState(level !== null ? String(level) : '');

  useEffect(() => {
    setVal(level !== null ? String(level) : '');
  }, [level]);

  const commit = () => {
    const trimmed = val.trim();
    if (trimmed === '') {
      if (level !== null) onCommit(null);
      return;
    }
    const parsed = Math.max(0, Math.min(21, Math.floor(Number(trimmed))));
    if (Number.isNaN(parsed)) {
      setVal(level !== null ? String(level) : '');
      return;
    }
    setVal(String(parsed));
    if (parsed !== level) {
      onCommit(parsed);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 text-[12px] text-[var(--sub)]"
    >
      <span className="text-[var(--faint)]">Lv.</span>
      <input
        type="number"
        min={0}
        max={21}
        aria-label="舰长等级"
        value={val}
        placeholder="—"
        onChange={(e) => setVal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        className="tabular-nums w-11 rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 text-[12px] text-[var(--ink)] outline-none transition-colors hover:border-[var(--line)] hover:bg-[var(--panel)] focus:border-[var(--accent)] focus:bg-[var(--panel)]"
      />
    </div>
  );
}

export function SimulatorPage({
  nation,
  targetCaptainRequest,
  onJumpToShip,
  onToast,
}: SimulatorPageProps) {
  const store = useRosterStore();
  const { captains, ships } = getActiveRoster(store);

  const nationCaptains = useMemo(
    () =>
      Object.values(captains)
        .filter((c) => c.nations.includes(nation))
        .sort(
          (a, b) =>
            RANK_ORDER[a.rank] - RANK_ORDER[b.rank] ||
            (b.level ?? -1) - (a.level ?? -1) ||
            cleanCaptainName(a.name).localeCompare(cleanCaptainName(b.name), 'zh-Hans-CN'),
        ),
    [captains, nation],
  );

  const [selectedCapId, setSelectedCapId] = useState<string>(
    () => targetCaptainRequest?.captainId ?? nationCaptains[0]?.id ?? '',
  );
  const [shipClass, setShipClass] = useState<ShipClass>(
    () => targetCaptainRequest?.shipClass ?? 'Battleship',
  );
  const [limitByLevel, setLimitByLevel] = useState(false);
  const [focusedSkillId, setFocusedSkillId] = useState('');
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [creatingPreset, setCreatingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [captainModal, setCaptainModal] = useState<{
    open: boolean;
    captainId?: string;
  }>({ open: false });
  const [pendingDeleteCap, setPendingDeleteCap] = useState<Captain | null>(null);

  const presetMenuRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const dirtyLabelRef = useRef<{
    captainId: string;
    shipClass: ShipClass;
    value: string;
  } | null>(null);

  const flushLabelSave = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (dirtyLabelRef.current) {
      const { captainId, shipClass: cls, value } = dirtyLabelRef.current;
      dirtyLabelRef.current = null;
      useRosterStore.getState().updateCaptainBuild(captainId, cls, {
        label: value,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  // Apply external navigation requests from ShipDetailDrawer ("去设置该舰长 →")
  useEffect(() => {
    if (!targetCaptainRequest) return;
    flushLabelSave();
    setSelectedCapId(targetCaptainRequest.captainId);
    setShipClass(targetCaptainRequest.shipClass);
    setFocusedSkillId('');
  }, [targetCaptainRequest]);

  // Ensure selected captain belongs to current nation
  const captain =
    (selectedCapId && captains[selectedCapId]?.nations.includes(nation)
      ? captains[selectedCapId]
      : nationCaptains[0]) ?? null;

  const currentBuild = captain?.builds[shipClass] ?? {
    label: '',
    note: '',
    skillIds: [],
  };

  const [draftLabel, setDraftLabel] = useState(currentBuild.label ?? '');

  const activeCapId = captain?.id ?? '';
  const storedLabel = currentBuild.label ?? '';

  useEffect(() => {
    setDraftLabel(storedLabel);
    setSaveState('idle');
    return () => {
      flushLabelSave();
    };
  }, [activeCapId, shipClass]);

  useEffect(() => {
    if (!dirtyLabelRef.current) {
      setDraftLabel(storedLabel);
    }
  }, [storedLabel]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!presetMenuOpen) {
      setCreatingPreset(false);
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (
        presetMenuRef.current &&
        !presetMenuRef.current.contains(e.target as Node)
      ) {
        setPresetMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [presetMenuOpen]);

  const markSaved = () => {
    setSaveState('saved');
    if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 2000);
  };

  const handleLabelChange = (nextVal: string) => {
    if (!captain) return;
    setDraftLabel(nextVal);
    dirtyLabelRef.current = {
      captainId: captain.id,
      shipClass,
      value: nextVal,
    };
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetCapId = captain.id;
    const targetCls = shipClass;
    saveTimerRef.current = window.setTimeout(() => {
      dirtyLabelRef.current = null;
      store.updateCaptainBuild(targetCapId, targetCls, {
        label: nextVal,
        updatedAt: new Date().toISOString(),
      });
      markSaved();
    }, 400);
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

  const handleApplyPreset = (preset: BuildPreset) => {
    if (!captain) return;
    flushLabelSave();
    setPresetMenuOpen(false);
    setDraftLabel(preset.label);
    store.updateCaptainBuild(captain.id, shipClass, {
      label: preset.label,
      skillIds: [...preset.skillIds],
      presetId: preset.id,
      updatedAt: new Date().toISOString(),
    });
    markSaved();
    onToast(`已套用预设「${preset.name}」`, { undoable: true });
  };

  const handleStartCreatePreset = () => {
    const clsShort =
      SHIP_CLASSES.find((c) => c.id === shipClass)?.shortLabel ?? shipClass;
    const defaultName = draftLabel.trim() || `${clsShort}通用加点`;
    setNewPresetName(defaultName);
    setCreatingPreset(true);
  };

  const handleSaveCurrentAsPreset = () => {
    if (!captain || currentBuild.skillIds.length === 0) return;
    const trimmedName = newPresetName.trim();
    if (!trimmedName) return;
    flushLabelSave();

    const orderedNodes = skills.skillsByClass[shipClass]
      .filter((n) => currentBuild.skillIds.includes(n.id))
      .sort((a, b) => a.row - b.row || a.col - b.col);
    const pts = calculateBuildPoints(currentBuild.skillIds, skills);
    const summaryText = orderedNodes
      .map((n) => n.shortZh || n.nameZh)
      .join('+');

    const preset: BuildPreset = {
      id: `preset_${shipClass.toLowerCase()}_${Date.now().toString(36)}`,
      name: trimmedName,
      shipClass,
      label: draftLabel.trim() || trimmedName,
      skillIds: [...currentBuild.skillIds],
      description: summaryText ? `${summaryText} (${pts}pt)` : `${pts}pt`,
      builtin: false,
    };

    store.addPreset(preset);
    setCreatingPreset(false);
    setPresetMenuOpen(false);
    onToast(`已保存为预设「${trimmedName}」，全港舰长均可套用`, {
      undoable: true,
    });
  };

  const handleDeletePreset = (preset: BuildPreset) => {
    store.deletePreset(preset.id);
    onToast(`已删除预设「${preset.name}」`, { undoable: true });
  };

  const allShipsList = useMemo(() => Object.values(ships), [ships]);

  // Precompute bound silver ship (with tier prefix) + total ships per captain
  const captainShipSummary = useMemo(() => {
    const map = new Map<string, { silverLabel: string | null; count: number }>();
    for (const s of allShipsList) {
      if (!s.assignedCaptainId) continue;
      const cur = map.get(s.assignedCaptainId) ?? {
        silverLabel: null,
        count: 0,
      };
      cur.count += 1;
      if (s.category === 'silver') {
        cur.silverLabel = formatTieredShipName(s);
      }
      map.set(s.assignedCaptainId, cur);
    }
    return map;
  }, [allShipsList]);

  const classPresets = useMemo(
    () => store.presets.filter((p) => p.shipClass === shipClass),
    [store.presets, shipClass],
  );

  const ledShipsInClass = useMemo(() => {
    if (!captain) return [];
    return allShipsList
      .filter((s) => s.type === shipClass && s.assignedCaptainId === captain.id)
      .sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name, 'zh'));
  }, [allShipsList, captain, shipClass]);

  const limit =
    captain && limitByLevel && captain.level !== null ? captain.level : 21;
  const usedPoints = calculateBuildPoints(currentBuild.skillIds, skills);
  const overflow = usedPoints > limit;

  return (
    <div>
      {/* Header */}
      <header className="page-head">
        <div>
          <h2>{NATION_LABEL_MAP[nation]}</h2>
          <div className="meta">{nationCaptains.length} 位舰长</div>
        </div>

        <button
          type="button"
          className="paper-btn"
          onClick={() => setCaptainModal({ open: true })}
        >
          <Plus size={14} />
          <span>新增舰长</span>
        </button>
      </header>

      {/* Top Section: Nation Captain Roster */}
      <section className="group">
        <h3 className="group-title">
          本国舰长名册 <em>{nationCaptains.length}</em>
        </h3>

        {nationCaptains.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="text-[13px] text-[var(--faint)]">
              {NATION_LABEL_MAP[nation]} 暂无录入舰长
            </p>
            <button
              type="button"
              className="paper-btn mt-4"
              onClick={() => setCaptainModal({ open: true })}
            >
              <Plus size={14} />
              <span>新增首位舰长</span>
            </button>
          </div>
        ) : (
          <div className="card thin-scroll max-h-[300px] overflow-y-auto">
            {nationCaptains.map((cap) => {
              const isSelected = captain?.id === cap.id;
              const summary = captainShipSummary.get(cap.id);
              const fallbackSilverShip = cap.boundSilverShipId
                ? ships[cap.boundSilverShipId]
                : undefined;
              const boundSilver =
                summary?.silverLabel ??
                (fallbackSilverShip
                  ? formatTieredShipName(fallbackSilverShip)
                  : null) ??
                cap.rawBoundShipText?.trim() ??
                null;
              const shipCount = summary?.count ?? 0;

              return (
                <div
                  key={cap.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onClick={() => {
                    flushLabelSave();
                    setSelectedCapId(cap.id);
                    setFocusedSkillId('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      flushLabelSave();
                      setSelectedCapId(cap.id);
                      setFocusedSkillId('');
                    }
                  }}
                  className={`roster-row ${isSelected ? 'is-active' : ''}`}
                >
                  {/* Col 1: Dot + Name + Tags */}
                  <div className="cap-cell">
                    <span
                      className={`cap-dot ${
                        cap.rank === 'legendary' ? 'legendary' : ''
                      }`}
                    />
                    <span className="truncate font-medium text-[var(--ink)]">
                      {cleanCaptainName(cap.name)}
                    </span>
                    {cap.rank === 'legendary' && (
                      <span className="tag gold">传奇</span>
                    )}
                    {cap.rank === 'seasoned' && <span className="tag">老练</span>}
                    {cap.nations.length > 1 && (
                      <span
                        className="tag muted"
                        title={cap.nations.map((n) => NATION_LABEL_MAP[n]).join(' / ')}
                      >
                        双系
                      </span>
                    )}
                  </div>

                  {/* Col 2: Quick-Editable Level */}
                  <QuickLevelInput
                    level={cap.level}
                    onCommit={(nextLevel) => {
                      store.updateCaptain(cap.id, { level: nextLevel });
                      onToast(
                        nextLevel !== null
                          ? `已更新「${cleanCaptainName(cap.name)}」为 Lv.${nextLevel}`
                          : `已清空「${cleanCaptainName(cap.name)}」等级`,
                        { undoable: true },
                      );
                    }}
                  />

                  {/* Col 3: Bound Silver Ship & Total Assigned Count */}
                  <div className="tabular-nums truncate text-[12px] text-[var(--sub)]">
                    {boundSilver ? (
                      <>
                        <span>已绑 {boundSilver}</span>
                        <span className="mx-1.5 text-[var(--faint)]">·</span>
                        <span className={shipCount === 0 ? 'text-[var(--faint)]' : ''}>
                          共 {shipCount} 艘
                        </span>
                      </>
                    ) : shipCount > 0 ? (
                      <>
                        <span className="text-[var(--faint)]">未绑银币</span>
                        <span className="mx-1.5 text-[var(--faint)]">·</span>
                        <span>共 {shipCount} 艘</span>
                      </>
                    ) : (
                      <span className="text-[var(--faint)]">空闲</span>
                    )}
                  </div>

                  {/* Col 4: Inline Actions */}
                  <div
                    className="flex items-center gap-3 text-[12px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCaptainModal({ open: true, captainId: cap.id })
                      }
                      className="text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
                    >
                      编辑档案
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteCap(cap)}
                      className="text-[var(--faint)] transition-colors hover:text-[var(--warn)]"
                    >
                      删除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom Section: Selected Captain 5-Class Skill Tree */}
      {captain && (
        <section className="group">
          <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
            <h3 className="group-title" style={{ padding: 0 }}>
              技能加点 · {cleanCaptainName(captain.name)}
              {captain.nations.length > 1 && (
                <em>
                  {captain.nations.map((n) => NATION_LABEL_MAP[n]).join(' / ')} 同步
                </em>
              )}
            </h3>
            <span className="text-[11px] text-[var(--faint)]">
              {saveState === 'saving' ? (
                '保存中…'
              ) : saveState === 'saved' ? (
                <span className="text-[var(--accent)]">已自动保存</span>
              ) : (
                '更改自动保存'
              )}
            </span>
          </div>

          <div className="card">
            {/* Skill Card Top Controls */}
            <div className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] px-4 py-3.5">
              {/* 5-Class Segmented Switch */}
              <div className="seg" role="tablist" aria-label="选择舰种技能树">
                {SHIP_CLASSES.map((c) => {
                  const pts = calculateBuildPoints(
                    captain.builds[c.id]?.skillIds ?? [],
                    skills,
                  );
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={shipClass === c.id}
                      className={shipClass === c.id ? 'on' : ''}
                      onClick={() => {
                        flushLabelSave();
                        setShipClass(c.id);
                        setFocusedSkillId('');
                        setPresetMenuOpen(false);
                      }}
                    >
                      <span>{c.code}</span>
                      {pts > 0 && (
                        <span className="tabular-nums ml-1 text-[11px] text-[var(--faint)]">
                          {pts}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Build Playstyle Name Input */}
              <input
                type="text"
                aria-label="该舰种流派名称"
                maxLength={24}
                value={draftLabel}
                onChange={(e) => handleLabelChange(e.target.value)}
                onBlur={() => {
                  if (dirtyLabelRef.current) {
                    flushLabelSave();
                    markSaved();
                  }
                }}
                placeholder="该舰种流派名称"
                className="paper-input w-[170px] py-[5px] text-[13px]"
              />

              {/* Preset Apply & Save Dropdown */}
              <div ref={presetMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setPresetMenuOpen((v) => !v)}
                  className="paper-btn py-[5px] text-[13px]"
                >
                  <span>预设套用</span>
                  <ChevronDown size={13} className="text-[var(--faint)]" />
                </button>

                {presetMenuOpen && (
                  <div className="thin-scroll absolute left-0 top-[calc(100%+6px)] z-30 max-h-[340px] w-[280px] overflow-y-auto rounded-[8px] border border-[var(--line)] bg-[var(--panel)] py-1 shadow-[0_10px_28px_rgba(28,28,30,0.1)]">
                    {classPresets.length === 0 ? (
                      <div className="px-3 py-3 text-center text-[12px] text-[var(--faint)]">
                        当前舰种暂无预设模板
                      </div>
                    ) : (
                      classPresets.map((preset) => {
                        const pts = calculateBuildPoints(preset.skillIds, skills);
                        return (
                          <div
                            key={preset.id}
                            className="group/preset flex items-start justify-between gap-1 px-3 py-2 transition-colors hover:bg-[var(--hover)]"
                          >
                            <button
                              type="button"
                              onClick={() => handleApplyPreset(preset)}
                              className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-[13px] font-medium text-[var(--ink)]">
                                  {preset.name}
                                </span>
                                <span className="tabular-nums shrink-0 text-[11px] text-[var(--faint)]">
                                  {pts}pt
                                </span>
                              </div>
                              {preset.description && (
                                <span className="truncate text-[11px] text-[var(--sub)]">
                                  {preset.description}
                                </span>
                              )}
                            </button>

                            <button
                              type="button"
                              title={`删除预设「${preset.name}」`}
                              aria-label={`删除预设 ${preset.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeletePreset(preset);
                              }}
                              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] text-[var(--faint)] opacity-0 transition-all group-hover/preset:opacity-100 hover:bg-[#ececea] hover:text-[var(--warn)] focus:opacity-100"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })
                    )}

                    <div className="my-1 border-t border-[var(--line)]" />

                    {currentBuild.skillIds.length === 0 ? (
                      <div className="px-3 py-2 text-[11px] text-[var(--faint)]">
                        请先在下方点选技能，再保存为预设
                      </div>
                    ) : creatingPreset ? (
                      <form
                        className="flex flex-col gap-2 px-3 py-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveCurrentAsPreset();
                        }}
                      >
                        <input
                          autoFocus
                          type="text"
                          maxLength={24}
                          value={newPresetName}
                          onChange={(e) => setNewPresetName(e.target.value)}
                          placeholder="输入预设名称"
                          className="paper-input w-full px-2.5 py-1 text-[12px]"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCreatingPreset(false)}
                            className="rounded-[6px] px-2.5 py-1 text-[12px] text-[var(--sub)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            disabled={!newPresetName.trim()}
                            className="paper-btn-primary px-2.5 py-1 text-[12px] disabled:opacity-50"
                          >
                            保存
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartCreatePreset}
                        className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[12px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
                      >
                        <Plus size={13} />
                        <span>将当前加点存为预设</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Right: Points Used + Optional Level Limit + Clear */}
              <div className="ml-auto flex items-center gap-3">
                {captain.level !== null && captain.level < 21 && (
                  <button
                    type="button"
                    onClick={() => setLimitByLevel((v) => !v)}
                    className={`rounded-[6px] border px-2 py-1 text-[11px] transition-colors ${
                      limitByLevel
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--line)] text-[var(--sub)] hover:text-[var(--ink)]'
                    }`}
                  >
                    按 Lv.{captain.level} 限点
                  </button>
                )}

                <span className="tabular-nums text-[13px] text-[var(--sub)]">
                  已用点数{' '}
                  <b
                    className={`font-semibold ${
                      overflow ? 'text-[var(--warn)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {usedPoints}
                  </b>{' '}
                  / {limit}
                </span>

                <button
                  type="button"
                  disabled={currentBuild.skillIds.length === 0}
                  onClick={() => setConfirmClearOpen(true)}
                  className="text-[12px] text-[var(--sub)] transition-colors hover:text-[var(--warn)] disabled:opacity-40"
                >
                  清空
                </button>
              </div>
            </div>

            {/* Skill Grid Body */}
            <div className="p-4">
              <SkillTreeGrid
                type={shipClass}
                ids={currentBuild.skillIds}
                limit={limit}
                captain={captain}
                focusedSkillId={focusedSkillId}
                onFocusSkill={setFocusedSkillId}
                onChange={handleSkillIdsChange}
                onToast={onToast}
              />
            </div>

            {/* Footer: Ships Led in This Class */}
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] bg-[var(--hover)] px-4 py-3 text-[12px] text-[var(--sub)]">
              <span className="shrink-0 text-[var(--faint)]">
                当前舰种带领战舰：
              </span>
              {ledShipsInClass.length === 0 ? (
                <span className="text-[var(--faint)]">暂无在港战舰</span>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  {ledShipsInClass.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        flushLabelSave();
                        onJumpToShip(s.nation, s.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5 text-[12px] text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <span className="tabular-nums text-[11px] text-[var(--faint)]">
                        {TIER_LABEL[s.tier] ?? s.tier}
                      </span>
                      <span>{s.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Captain Add/Edit Modal */}
      {captainModal.open && (
        <CaptainFormModal
          nation={nation}
          captain={
            captainModal.captainId ? captains[captainModal.captainId] : undefined
          }
          onClose={() => setCaptainModal({ open: false })}
          onSave={(cap) => {
            store.upsertCaptain(cap);
            setSelectedCapId(cap.id);
            onToast(`已保存舰长「${cleanCaptainName(cap.name)}」`, {
              undoable: true,
            });
          }}
          onDelete={(cid) => {
            const name = cleanCaptainName(captains[cid]?.name ?? '');
            store.deleteCaptain(cid);
            if (selectedCapId === cid) setSelectedCapId('');
            onToast(`已删除舰长「${name}」`, { undoable: true });
          }}
        />
      )}

      {/* Clear Current Class Skills Confirm */}
      <ConfirmDialog
        open={confirmClearOpen}
        title="清空本舰种技能点？"
        description={`将清空「${cleanCaptainName(captain?.name ?? '')}」当前舰种的全部已选技能（流派名称保留，可随时按 Ctrl+Z 撤销）。`}
        confirmLabel="清空技能"
        danger
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          handleSkillIdsChange([]);
          onToast('已清空本舰种技能点', { undoable: true });
        }}
      />

      {/* Quick Delete Captain Confirm */}
      <ConfirmDialog
        open={pendingDeleteCap !== null}
        title={`删除舰长「${cleanCaptainName(pendingDeleteCap?.name ?? '')}」？`}
        description="该舰长名下所有战舰将被解除分配（可随时按 Ctrl+Z 撤销）。"
        confirmLabel="确认删除"
        danger
        onCancel={() => setPendingDeleteCap(null)}
        onConfirm={() => {
          if (pendingDeleteCap) {
            const capName = cleanCaptainName(pendingDeleteCap.name);
            const capId = pendingDeleteCap.id;
            setPendingDeleteCap(null);
            store.deleteCaptain(capId);
            if (selectedCapId === capId) setSelectedCapId('');
            onToast(`已删除舰长「${capName}」`, { undoable: true });
          }
        }}
      />
    </div>
  );
}
