import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Trash2, X } from 'lucide-react';
import {
  CLASS_CODE_MAP,
  CLASS_LABEL_MAP,
  NATION_LABEL_MAP,
} from '@shared/constants';
import type { ShipClass } from '@shared/types';
import type { Captain, RosterShip, SkillDataset } from '@/types/domain';
import { cleanCaptainName } from '@/components/CaptainMark';
import { calculateBuildPoints } from '@/engine/skillSimulator';
import rawSkills from '@/data/skills.zh-sg.json';

const skillsData = rawSkills as unknown as SkillDataset;

export const TIER_LABEL: Record<number, string> = {
  11: '超级',
  10: 'X',
  9: 'IX',
  8: 'VIII',
  7: 'VII',
  6: 'VI',
  5: 'V',
  4: 'IV',
  3: 'III',
  2: 'II',
  1: 'I',
};

export function formatTieredShipName(ship: Pick<RosterShip, 'tier' | 'name'>): string {
  return `${TIER_LABEL[ship.tier] ?? ship.tier} ${ship.name}`;
}

const CAT_FULL_LABEL: Record<RosterShip['category'], string> = {
  silver: '银币船',
  premium: '金币船',
  special: '特种船',
};

const RANK_ORDER = { legendary: 0, seasoned: 1, collab: 2, normal: 2 } as const;

/** Combine legacy fields if `note` is empty so old records are never silently lost */
export function getEffectiveShipNote(ship: RosterShip): string {
  if (ship.note && ship.note.trim().length > 0) {
    return ship.note;
  }
  const legacyParts = [ship.desiredBuildTag, ship.role, ship.upgradeNote]
    .map((v) => v?.trim())
    .filter((v): v is string => Boolean(v));
  return legacyParts.join(' · ');
}

interface ShipDetailDrawerProps {
  ship: RosterShip | null;
  nationCaptains: Captain[];
  allShips: Record<string, RosterShip>;
  hasActiveModal?: boolean;
  onClose: () => void;
  onSelectCaptain: (ship: RosterShip, captainId: string | null) => void;
  onSaveNote: (shipId: string, note: string) => void;
  onOpenCaptainSettings: (captainId: string, shipClass: ShipClass) => void;
  onRequestDeleteShip?: (ship: RosterShip) => void;
}

export function ShipDetailDrawer({
  ship,
  nationCaptains,
  allShips,
  hasActiveModal = false,
  onClose,
  onSelectCaptain,
  onSaveNote,
  onOpenCaptainSettings,
  onRequestDeleteShip,
}: ShipDetailDrawerProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const drawerRef = useRef<HTMLElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef<{ shipId: string; value: string } | null>(null);
  const onSaveNoteRef = useRef(onSaveNote);
  onSaveNoteRef.current = onSaveNote;

  const flushPendingNote = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (dirtyRef.current) {
      const { shipId, value } = dirtyRef.current;
      dirtyRef.current = null;
      onSaveNoteRef.current(shipId, value);
    }
  };

  // Sync draft when switching ships (flushing any unsaved edit for previous ship first)
  const currentShipId = ship?.id ?? null;
  const effectiveNote = ship ? getEffectiveShipNote(ship) : '';

  useEffect(() => {
    setDropdownOpen(false);
    setSaveState('idle');
    setNoteDraft(effectiveNote);
    return () => {
      flushPendingNote();
    };
  }, [currentShipId]);

  // Keep draft aligned if undo/redo externally updates the note while not actively editing
  useEffect(() => {
    if (!dirtyRef.current && currentShipId) {
      setNoteDraft(effectiveNote);
    }
  }, [effectiveNote, currentShipId]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    };
  }, []);

  // Close dropdown on click outside dropdown
  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [dropdownOpen]);

  // Close drawer on Esc or clicking outside drawer / ship rows / modal dialogs
  useEffect(() => {
    if (!ship) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || hasActiveModal) return;
      if (dropdownOpen) {
        setDropdownOpen(false);
        return;
      }
      flushPendingNote();
      onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (hasActiveModal) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (drawerRef.current?.contains(target)) return;
      if (target.closest('[data-ship-row]')) return;
      if (target.closest('[data-modal-dialog]')) return;
      flushPendingNote();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [ship, dropdownOpen, hasActiveModal, onClose]);

  const sortedCaptains = useMemo(
    () =>
      [...nationCaptains].sort(
        (a, b) =>
          RANK_ORDER[a.rank] - RANK_ORDER[b.rank] ||
          (b.level ?? -1) - (a.level ?? -1) ||
          cleanCaptainName(a.name).localeCompare(cleanCaptainName(b.name), 'zh-Hans-CN'),
      ),
    [nationCaptains],
  );

  const assignedCaptain = useMemo(
    () =>
      ship?.assignedCaptainId
        ? nationCaptains.find((c) => c.id === ship.assignedCaptainId) ?? null
        : null,
    [ship, nationCaptains],
  );

  const getCaptainOtherSilverName = (cap: Captain, targetShip: RosterShip): string | null => {
    if (targetShip.category !== 'silver') return null;
    const bound = Object.values(allShips).find(
      (s) =>
        s.category === 'silver' &&
        s.id !== targetShip.id &&
        (s.assignedCaptainId === cap.id || s.id === cap.boundSilverShipId),
    );
    if (bound) return formatTieredShipName(bound);
    if (!cap.boundSilverShipId && cap.rawBoundShipText) {
      return cap.rawBoundShipText;
    }
    return null;
  };

  const handleNoteChange = (nextVal: string) => {
    if (!ship) return;
    setNoteDraft(nextVal);
    dirtyRef.current = { shipId: ship.id, value: nextVal };
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetId = ship.id;
    saveTimerRef.current = window.setTimeout(() => {
      dirtyRef.current = null;
      onSaveNoteRef.current(targetId, nextVal);
      setSaveState('saved');
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 2000);
    }, 400);
  };

  const handleNoteBlur = () => {
    if (!dirtyRef.current) return;
    flushPendingNote();
    setSaveState('saved');
    if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = window.setTimeout(() => setSaveState('idle'), 2000);
  };

  const assignedBuild = ship && assignedCaptain ? assignedCaptain.builds[ship.type] : null;
  const assignedPts = assignedBuild
    ? calculateBuildPoints(assignedBuild.skillIds, skillsData)
    : 0;

  return (
    <>
      {/* Subtle backdrop on compact screens */}
      {ship && (
        <div
          aria-hidden="true"
          onClick={() => {
            flushPendingNote();
            onClose();
          }}
          className="fixed inset-0 z-30 bg-[#1c1c1e]/15 lg:hidden"
        />
      )}

      <aside
        ref={drawerRef}
        data-ship-drawer="true"
        aria-hidden={!ship}
        className={`fixed top-0 right-0 bottom-0 z-40 flex w-[410px] max-w-[92vw] flex-col border-l border-[var(--line)] bg-[var(--panel)] shadow-[-10px_0_30px_rgba(28,28,30,0.06)] transition-transform duration-200 ease-out ${
          ship ? 'translate-x-0' : 'pointer-events-none translate-x-full'
        }`}
      >
        {ship && (
          <>
            {/* 1. Top: Ship Basics */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-6 py-5">
              <div className="min-w-0">
                <p className="text-[12px] text-[var(--sub)]">
                  <span>{NATION_LABEL_MAP[ship.nation]}</span>
                  <span className="mx-1.5 text-[var(--faint)]">·</span>
                  <span>{TIER_LABEL[ship.tier] ?? ship.tier} 级</span>
                  <span className="mx-1.5 text-[var(--faint)]">·</span>
                  <span>{CLASS_LABEL_MAP[ship.type]}</span>
                  <span className="mx-1.5 text-[var(--faint)]">·</span>
                  <span className={`cat-label ${ship.category}`}>
                    {CAT_FULL_LABEL[ship.category]}
                  </span>
                </p>
                <h3 className="mt-1 truncate text-[22px] font-semibold tracking-[-0.2px] text-[var(--ink)]">
                  {ship.name}
                </h3>
              </div>

              <button
                type="button"
                aria-label="关闭抽屉"
                onClick={() => {
                  flushPendingNote();
                  onClose();
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[var(--faint)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--ink)]"
              >
                <X size={16} />
              </button>
            </div>

            {/* 2. Middle: Captain Selector */}
            <div className="border-b border-[var(--line)] px-6 py-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[var(--sub)]">
                  指派舰长
                </span>
                {assignedCaptain && (
                  <button
                    type="button"
                    onClick={() => {
                      flushPendingNote();
                      onOpenCaptainSettings(assignedCaptain.id, ship.type);
                    }}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                  >
                    <span>去设置该舰长</span>
                    <ArrowRight size={12} />
                  </button>
                )}
              </div>

              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  aria-expanded={dropdownOpen}
                  aria-haspopup="listbox"
                  onClick={() => setDropdownOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-left transition-colors hover:border-[#d2d2ce] focus:border-[var(--accent)] focus:outline-none"
                >
                  {assignedCaptain ? (
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`cap-dot ${
                          assignedCaptain.rank === 'legendary' ? 'legendary' : ''
                        }`}
                      />
                      <span className="truncate font-medium text-[var(--ink)]">
                        {cleanCaptainName(assignedCaptain.name)}
                      </span>
                      {assignedCaptain.rank === 'legendary' && (
                        <span className="tag gold">传奇</span>
                      )}
                      {assignedCaptain.rank === 'seasoned' && (
                        <span className="tag">老练</span>
                      )}
                      {assignedCaptain.level !== null && (
                        <span className="tabular-nums shrink-0 text-[12px] text-[var(--faint)]">
                          Lv.{assignedCaptain.level}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2 text-[var(--faint)]">
                      <span className="cap-dot none" />
                      <span>未分配（点击选择舰长）</span>
                    </span>
                  )}

                  <ChevronDown
                    size={15}
                    className={`shrink-0 text-[var(--faint)] transition-transform duration-150 ${
                      dropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {dropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="选择本国舰长"
                    className="thin-scroll absolute right-0 left-0 top-[calc(100%+6px)] z-50 max-h-[300px] overflow-y-auto rounded-[8px] border border-[var(--line)] bg-[var(--panel)] py-1 shadow-[0_10px_28px_rgba(28,28,30,0.1)]"
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={!assignedCaptain}
                      onClick={() => {
                        setDropdownOpen(false);
                        if (ship.assignedCaptainId !== null) {
                          onSelectCaptain(ship, null);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-[var(--hover)] ${
                        !assignedCaptain ? 'bg-[var(--accent-soft)]' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2 text-[var(--sub)]">
                        <span className="cap-dot none" />
                        <span>未分配（卸下舰长）</span>
                      </span>
                      {!assignedCaptain && (
                        <Check size={14} className="shrink-0 text-[var(--accent)]" />
                      )}
                    </button>

                    <div className="my-1 border-t border-[var(--line)]" />

                    {sortedCaptains.length === 0 ? (
                      <div className="px-3 py-4 text-center text-[12px] text-[var(--faint)]">
                        当前国家暂无舰长，可前往「舰长设置」新增
                      </div>
                    ) : (
                      sortedCaptains.map((cap) => {
                        const isSelected = cap.id === ship.assignedCaptainId;
                        const build = cap.builds[ship.type];
                        const pts = build
                          ? calculateBuildPoints(build.skillIds, skillsData)
                          : 0;
                        const otherSilver = getCaptainOtherSilverName(cap, ship);

                        return (
                          <button
                            key={cap.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setDropdownOpen(false);
                              if (!isSelected) {
                                onSelectCaptain(ship, cap.id);
                              }
                            }}
                            className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-[var(--hover)] ${
                              isSelected ? 'bg-[var(--accent-soft)]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  className={`cap-dot ${
                                    cap.rank === 'legendary' ? 'legendary' : ''
                                  }`}
                                />
                                <span className="truncate text-[13px] font-medium text-[var(--ink)]">
                                  {cleanCaptainName(cap.name)}
                                </span>
                                {cap.rank === 'legendary' && (
                                  <span className="tag gold">传奇</span>
                                )}
                                {cap.rank === 'seasoned' && (
                                  <span className="tag">老练</span>
                                )}
                              </span>
                              <span className="tabular-nums flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--faint)]">
                                {cap.level !== null ? `Lv.${cap.level}` : ''}
                                {isSelected && (
                                  <Check size={14} className="text-[var(--accent)]" />
                                )}
                              </span>
                            </div>

                            {(build?.label || pts > 0 || otherSilver) && (
                              <div className="flex items-center justify-between gap-2 pl-[14px] text-[11px] text-[var(--faint)]">
                                <span className="truncate">
                                  {build?.label ? build.label : ''}
                                  {build?.label && pts > 0 ? ' · ' : ''}
                                  {pts > 0 ? `${pts}pt` : ''}
                                </span>
                                {otherSilver && (
                                  <span className="shrink-0 text-[var(--sub)]">
                                    已绑 {otherSilver}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {assignedCaptain && (assignedBuild?.label || assignedPts > 0) && (
                <p className="mt-2.5 text-[12px] text-[var(--sub)]">
                  <span>{CLASS_CODE_MAP[ship.type]} 加点：</span>
                  <span className="text-[var(--ink)]">
                    {assignedBuild?.label || '已配置技能'}
                  </span>
                  {assignedPts > 0 && (
                    <span className="tabular-nums text-[var(--faint)]">
                      {' '}
                      · {assignedPts} / 21 pt
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* 3. Bottom: Tall Freeform Notes */}
            <div className="flex min-h-0 flex-1 flex-col px-6 py-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label
                  htmlFor="ship-drawer-note"
                  className="text-[12px] font-medium text-[var(--sub)]"
                >
                  战舰备注
                </label>
                <span className="text-[11px] text-[var(--faint)]">
                  {saveState === 'saving' ? (
                    '保存中…'
                  ) : saveState === 'saved' ? (
                    <span className="text-[var(--accent)]">已保存</span>
                  ) : (
                    '输入自动保存'
                  )}
                </span>
              </div>

              <textarea
                id="ship-drawer-note"
                value={noteDraft}
                onChange={(e) => handleNoteChange(e.target.value)}
                onBlur={handleNoteBlur}
                placeholder="自由记录打法思路、升级品配件、加点偏好或任意备注…"
                className="paper-input thin-scroll min-h-[220px] w-full flex-1 resize-none p-3 text-[13px] leading-[1.65]"
              />
            </div>

            {onRequestDeleteShip && (
              <div className="flex items-center justify-between border-t border-[var(--line)] px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => {
                    flushPendingNote();
                    onRequestDeleteShip(ship);
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] text-[var(--faint)] transition-colors hover:text-[var(--warn)]"
                >
                  <Trash2 size={13} />
                  <span>删除该战舰</span>
                </button>
              </div>
            )}
          </>
        )}
      </aside>
    </>
  );
}
