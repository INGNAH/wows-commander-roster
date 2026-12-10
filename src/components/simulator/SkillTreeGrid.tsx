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
  SpecialCaptainsDataset,
} from '@/types/domain';
import type { ShipClass } from '@shared/types';

export const skills = rawSkills as SkillDataset;
export const specials = rawSpecials as SpecialCaptainsDataset;

interface SkillTreeGridProps {
  type: ShipClass;
  ids: string[];
  limit: number;
  captain?: Captain;
  focusedSkillId: string;
  onFocusSkill: (skillId: string) => void;
  onChange: (ids: string[]) => void;
  onToast: (message: string, opts?: { undoable?: boolean }) => void;
}

export function SkillTreeGrid({
  type,
  ids,
  limit,
  captain,
  focusedSkillId,
  onFocusSkill,
  onChange,
  onToast,
}: SkillTreeGridProps) {
  const nodes = skills.skillsByClass[type];
  const validation = validateSkillSelection(type, ids, skills, limit);
  const overflow = validation.totalPoints > limit;
  const rows: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];
  const maxCols = nodes.reduce((max, n) => Math.max(max, n.col), 5);
  const cols = Array.from({ length: maxCols }, (_, idx) => idx + 1);

  const getBonus = (moKey: string) =>
    captain ? getImprovedBonusForSkill(captain, type, moKey, specials) : undefined;

  const detailNode =
    nodes.find((n) => n.id === focusedSkillId) ?? nodes[0] ?? null;
  const detailImproved =
    captain && detailNode
      ? getImprovedBonusForSkill(captain, type, detailNode.moKey, specials)
      : undefined;
  const detailToggle = detailNode
    ? canToggleSkill(type, ids, detailNode.id, skills, limit)
    : null;

  const specialProfile = captain ? getCaptainSpecialProfile(captain, specials) : null;

  return (
    <div className="space-y-4">
      {validation.errors.length > 0 && (
        <div
          role="status"
          className="rounded-[8px] border border-[var(--warn)]/30 bg-[var(--warn-soft)] px-3 py-2 text-[12px] text-[var(--warn)]"
        >
          {validation.errors.join(' · ')}
        </div>
      )}

      {/* Flat 4x6 / 4x5 (Submarine) Skill Matrix */}
      <div className="thin-scroll overflow-x-auto p-0.5">
        <div className={`${maxCols <= 5 ? 'min-w-[500px]' : 'min-w-[600px]'} space-y-2`}>
          {rows.map((rowNum) => {
            const rowNodes = nodes.filter((n) => n.row === rowNum);
            const selectedInRow = rowNodes.filter((n) => ids.includes(n.id)).length;

            return (
              <div
                key={rowNum}
                style={{ gridTemplateColumns: `40px repeat(${maxCols}, minmax(0, 1fr))` }}
                className="grid items-stretch gap-2"
              >
                <div className="flex flex-col justify-center pr-1">
                  <span className="tabular-nums text-[11px] font-medium text-[var(--faint)]">
                    {rowNum} PT
                  </span>
                  {selectedInRow > 0 && (
                    <span className="tabular-nums text-[10px] text-[var(--accent)]">
                      已选 {selectedInRow}
                    </span>
                  )}
                </div>

                {cols.map((colNum) => {
                  const node = rowNodes.find((n) => n.col === colNum);
                  if (!node) {
                    return <div key={`${rowNum}-${colNum}`} aria-hidden="true" />;
                  }

                  const toggle = canToggleSkill(type, ids, node.id, skills, limit);
                  const active = ids.includes(node.id);
                  const improved = getBonus(node.moKey);
                  const isFocused = detailNode?.id === node.id;

                  let tileClass: string;
                  if (active && overflow) {
                    tileClass =
                      'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--ink)] font-medium';
                  } else if (active) {
                    tileClass =
                      'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] font-medium';
                  } else if (toggle.allowed) {
                    tileClass =
                      'border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[#c8c8c4] hover:bg-[var(--hover)]';
                  } else {
                    tileClass =
                      'border-[var(--line)] bg-[#fafaf9] text-[var(--faint)] cursor-not-allowed';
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
                          onToast(`已联动取消高层技能：${removedNames}`, {
                            undoable: true,
                          });
                        }
                      }}
                      className={`relative flex min-h-[68px] flex-col justify-between rounded-[8px] border p-2.5 text-left transition-colors duration-120 ${tileClass} ${
                        isFocused && !active && toggle.allowed
                          ? 'border-[#bdbdb8]'
                          : ''
                      }`}
                    >
                      <div className="flex min-h-[18px] items-center justify-between gap-1">
                        {improved ? (
                          <span className="tag gold">强化</span>
                        ) : (
                          <span className="tabular-nums text-[10px] text-[var(--faint)]">
                            {node.cost}pt
                          </span>
                        )}
                        {active && (
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              overflow ? 'bg-[var(--warn)]' : 'bg-[var(--accent)]'
                            }`}
                          />
                        )}
                      </div>

                      <span className="line-clamp-2 text-[12px] leading-[1.35]">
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

      {/* Skill Detail Strip (global.mo description + effect summary) */}
      {detailNode && (
        <div className="border-t border-[var(--line)] pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-semibold text-[var(--ink)]">
                {detailNode.nameZh}
              </span>
              <span className="tabular-nums text-[12px] text-[var(--faint)]">
                {detailNode.cost} PT
              </span>
              {detailImproved && <span className="tag gold">舰长强化</span>}
            </div>
            {detailToggle && !detailToggle.allowed && detailToggle.reason && (
              <span className="text-[12px] text-[var(--faint)]">
                暂不可选：{detailToggle.reason}
              </span>
            )}
          </div>

          {detailNode.moDesc &&
            detailNode.moDesc.replace(/\s+/g, '') !==
              detailNode.effectSummary.replace(/\s+/g, '') && (
              <p className="mt-1.5 whitespace-pre-line text-[12px] leading-[1.6] text-[var(--sub)]">
                {detailNode.moDesc}
              </p>
            )}
          <p className="mt-1 whitespace-pre-line text-[12px] leading-[1.6] text-[var(--ink)]">
            {detailNode.effectSummary}
          </p>
          {detailImproved && (
            <p className="mt-1 text-[12px] font-medium text-[var(--gold)]">
              强化效果：{detailImproved.bonusSummary}
            </p>
          )}
        </div>
      )}

      {/* Special Captain Talents Strip */}
      {specialProfile && specialProfile.talents.length > 0 && (
        <div className="border-t border-[var(--line)] pt-4">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="text-[12px] font-medium text-[var(--sub)]">
              特殊舰长天赋
            </span>
            <span className="tag gold">{specialProfile.talents.length} 项</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {specialProfile.talents.map((t) => (
              <div
                key={t.code}
                className="rounded-[8px] border border-[var(--line)] bg-[var(--hover)] px-3.5 py-2.5"
              >
                <div className="text-[13px] font-medium text-[var(--ink)]">
                  {t.nameZh}
                </div>
                {t.triggerRegular && (
                  <p className="mt-1 text-[12px] leading-[1.55] text-[var(--sub)]">
                    随机战：{t.triggerRegular}
                  </p>
                )}
                {t.triggerOperations && t.triggerOperations !== t.triggerRegular && (
                  <p className="mt-0.5 text-[12px] leading-[1.55] text-[var(--faint)]">
                    行动：{t.triggerOperations}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
