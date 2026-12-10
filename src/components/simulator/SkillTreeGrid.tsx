import { Crosshair, Plane, Radar, Shield, Waves, Wind } from 'lucide-react';
import {
  canToggleSkill,
  getCaptainSpecialProfile,
  getImprovedBonusForSkill,
  validateSkillSelection,
} from '@/engine/skillSimulator';
import rawSkills from '@/data/skills.zh-sg.json';
import rawSpecials from '@/data/special-captains.json';
import type {
  Captain,
  SkillDataset,
  SkillNode,
  SpecialCaptainsDataset,
} from '@/types/domain';
import type { ShipClass } from '@shared/types';
import { Checkbox } from '@/components/primitives/Checkbox';
import { SegmentedPointMeter } from '@/components/primitives/HairlineMeter';

export const skills = rawSkills as SkillDataset;
export const specials = rawSpecials as SpecialCaptainsDataset;

const CATEGORY_ICON: Record<SkillNode['category'], typeof Crosshair> = {
  offense: Crosshair,
  defense: Shield,
  utility: Radar,
  mobility: Wind,
  air: Plane,
  sonar: Waves,
};

interface SkillTreeGridProps {
  type: ShipClass;
  ids: string[];
  limit: number;
  captain?: Captain;
  limitByLevel: boolean;
  onToggleLimitByLevel: (checked: boolean) => void;
  focusedSkillId: string;
  onFocusSkill: (skillId: string) => void;
  onChange: (ids: string[]) => void;
  onToast: (message: string) => void;
}

export function SkillTreeGrid({
  type,
  ids,
  limit,
  captain,
  limitByLevel,
  onToggleLimitByLevel,
  focusedSkillId,
  onFocusSkill,
  onChange,
  onToast,
}: SkillTreeGridProps) {
  const nodes = skills.skillsByClass[type];
  const validation = validateSkillSelection(type, ids, skills, limit);
  const overflow = validation.totalPoints > limit;
  const rows: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];
  const canLimitByLevel = captain !== undefined && captain.level !== null;

  const getBonus = (moKey: string) =>
    captain ? getImprovedBonusForSkill(captain, type, moKey, specials) : undefined;

  return (
    <div className="space-y-5">
      {/* Points Meter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <span
              className={`font-mono-tech text-[26px] font-light leading-none ${
                overflow ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {validation.totalPoints}
            </span>
            <span className="font-mono-tech text-[13px] text-slate-400">
              / {limit} PT
            </span>
            {captain && captain.level !== null && !limitByLevel && captain.level < 21 && (
              <span className="text-[11px] text-slate-400">
                (舰长当前 Lv.{captain.level})
              </span>
            )}
          </div>

          <Checkbox
            checked={canLimitByLevel && limitByLevel}
            disabled={!canLimitByLevel}
            onChange={onToggleLimitByLevel}
            label={
              canLimitByLevel
                ? `按舰长等级限制 (${captain?.level} PT)`
                : '满级 21 点配置（舰长未定级）'
            }
          />
        </div>

        <SegmentedPointMeter
          used={validation.totalPoints}
          limit={limit}
          totalSlots={21}
        />

        {validation.errors.length > 0 && (
          <p role="status" className="text-[12px] text-red-600">
            {validation.errors.join(' · ')}
          </p>
        )}
      </div>

      {/* 4x6 Architectural Skill Matrix */}
      <div className="thin-scroll overflow-x-auto p-1">
        <div className="min-w-[600px] space-y-2">
          {rows.map((rowNum) => {
            const rowNodes = nodes.filter((n) => n.row === rowNum);
            const selectedInRow = rowNodes.filter((n) => ids.includes(n.id)).length;
            return (
              <div
                key={rowNum}
                className="grid grid-cols-[44px_repeat(6,minmax(0,1fr))] items-stretch gap-2"
              >
                {/* Row Cost Label */}
                <div className="flex flex-col items-start justify-center pr-1">
                  <span className="font-mono-tech text-[11px] text-slate-400">
                    {rowNum} PT
                  </span>
                  {selectedInRow > 0 && (
                    <span className="font-mono-tech text-[10px] text-slate-900">
                      · {selectedInRow}
                    </span>
                  )}
                </div>

                {[1, 2, 3, 4, 5, 6].map((colNum) => {
                  const node = rowNodes.find((n) => n.col === colNum);
                  if (!node) {
                    return <div key={`${rowNum}-${colNum}`} aria-hidden="true" />;
                  }
                  const toggle = canToggleSkill(type, ids, node.id, skills, limit);
                  const active = ids.includes(node.id);
                  const improved = getBonus(node.moKey);
                  const isFocused = focusedSkillId === node.id;
                  const CatIcon = CATEGORY_ICON[node.category];

                  let stateClass: string;
                  if (active && overflow) {
                    stateClass =
                      'border border-red-500/70 bg-red-50/70 text-slate-900 font-medium';
                  } else if (active) {
                    stateClass =
                      'border border-slate-900/60 bg-slate-900/[0.05] text-slate-900 font-medium';
                  } else if (toggle.allowed) {
                    stateClass =
                      'border border-slate-900/12 bg-white/75 text-slate-700 hover:border-slate-900/30 hover:bg-white';
                  } else {
                    stateClass =
                      'bg-white/40 border border-slate-900/[0.07] text-slate-500 cursor-not-allowed';
                  }

                  return (
                    <button
                      key={node.id}
                      type="button"
                      aria-pressed={active}
                      aria-disabled={!toggle.allowed}
                      onMouseEnter={() => onFocusSkill(node.id)}
                      onFocus={() => onFocusSkill(node.id)}
                      onClick={() => {
                        onFocusSkill(node.id);
                        if (!toggle.allowed) {
                          if (toggle.reason) onToast(toggle.reason);
                          return;
                        }
                        onChange(toggle.nextSkillIds);
                        if (toggle.cascadeRemovedIds.length > 1) {
                          const removedNames = toggle.cascadeRemovedIds
                            .slice(1)
                            .map((rid) => skills.skillsById[rid]?.nameZh ?? rid)
                            .join('、');
                          onToast(`已联动取消高层技能：${removedNames}`);
                        }
                      }}
                      className={`relative flex h-[74px] flex-col justify-between rounded-xl p-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-slate-900 ${
                        toggle.allowed ? 'cursor-pointer' : ''
                      } ${stateClass} ${
                        isFocused && !active && toggle.allowed
                          ? 'border-slate-900/30'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1">
                          <CatIcon
                            size={13}
                            strokeWidth={1.6}
                            className={
                              active
                                ? 'text-slate-900'
                                : toggle.allowed
                                  ? 'text-slate-400'
                                  : 'text-slate-400/75'
                            }
                          />
                          {improved && (
                            <span className="text-[10px] font-medium text-[var(--champagne-gold)]">
                              ◆ 强化
                            </span>
                          )}
                        </span>

                        {active && (
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              overflow ? 'bg-red-600' : 'bg-slate-900'
                            }`}
                          />
                        )}
                      </div>

                      <span className="line-clamp-2 text-[12px] leading-[1.3]">
                        {node.nameZh}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legendary Talents Strip (only when captain has talents) */}
      {captain && (() => {
        const profile = getCaptainSpecialProfile(captain, specials);
        if (!profile || profile.talents.length === 0) return null;
        return (
          <section className="border-t border-[var(--glass-border)] pt-4">
            <p className="font-mono-tech text-[10px] tracking-[0.2em] text-[var(--champagne-gold)] uppercase">
              LEGENDARY TALENTS · 传奇天赋 ({profile.talents.length})
            </p>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              {profile.talents.map((t) => (
                <div
                  key={t.code}
                  className="rounded-xl bg-white/45 p-3 ring-1 ring-[var(--glass-border)]"
                >
                  <div className="text-[13px] font-medium text-slate-900">
                    {t.nameZh}
                  </div>
                  {t.triggerRegular && (
                    <p className="mt-1 text-[11px] leading-5 text-slate-500">
                      随机战：{t.triggerRegular}
                    </p>
                  )}
                  {t.triggerOperations && t.triggerOperations !== t.triggerRegular && (
                    <p className="mt-0.5 text-[11px] leading-5 text-slate-400">
                      行动：{t.triggerOperations}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })()}
    </div>
  );
}
