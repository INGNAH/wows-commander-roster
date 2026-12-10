import type { Captain, SkillDataset, SpecialCaptainsDataset } from '../types/domain';
import type { ShipClass } from '../shared/types';

export interface SkillSelectionResult { valid: boolean; totalPoints: number; maxRowUnlocked: number; errors: string[] }
const getNodes = (ids: string[], data: SkillDataset) => ids.map((id) => data.skillsById[id]).filter((node) => node !== undefined);

export function calculateBuildPoints(skillIds: string[], skillsData: SkillDataset): number {
  return getNodes(skillIds, skillsData).reduce((total, skill) => total + skill.cost, 0);
}

export function validateSkillSelection(shipClass: ShipClass, skillIds: string[], skillsData: SkillDataset, maxPoints = 21): SkillSelectionResult {
  const errors: string[] = [];
  const known = new Set<string>();
  for (const id of skillIds) {
    const node = skillsData.skillsById[id];
    if (!node) errors.push(`未知技能：${id}`);
    else if (node.shipClass !== shipClass) errors.push(`技能 ${id} 不属于 ${shipClass}`);
    else if (known.has(id)) errors.push(`技能重复：${id}`);
    else known.add(id);
  }
  const nodes = getNodes([...known], skillsData).filter((node) => node.shipClass === shipClass);
  const rows = new Set<number>(nodes.map((node) => node.row));
  const maxRowUnlocked = rows.size ? Math.max(...rows) : 0;
  for (let row = 2; row <= 4; row += 1) {
    if (rows.has(row) && !rows.has(row - 1)) errors.push(`${row} 阶技能需要至少一项 ${row - 1} 阶技能`);
  }
  const totalPoints = nodes.reduce((sum, node) => sum + node.cost, 0);
  if (totalPoints > maxPoints) errors.push(`技能点 ${totalPoints} 超出上限 ${maxPoints}`);
  return { valid: errors.length === 0, totalPoints, maxRowUnlocked, errors };
}

export function canToggleSkill(shipClass: ShipClass, selectedIds: string[], targetSkillId: string, skillsData: SkillDataset, maxPoints = 21): { allowed: boolean; nextSkillIds: string[]; cascadeRemovedIds: string[]; reason?: string } {
  const target = skillsData.skillsById[targetSkillId];
  if (!target || target.shipClass !== shipClass) return { allowed: false, nextSkillIds: [...selectedIds], cascadeRemovedIds: [], reason: '技能不存在或舰种不匹配' };
  if (!selectedIds.includes(targetSkillId)) {
    const nextSkillIds = [...selectedIds, targetSkillId];
    const result = validateSkillSelection(shipClass, nextSkillIds, skillsData, maxPoints);
    return result.valid ? { allowed: true, nextSkillIds, cascadeRemovedIds: [] } : { allowed: false, nextSkillIds: [...selectedIds], cascadeRemovedIds: [], reason: result.errors.join('；') };
  }
  let next = selectedIds.filter((id) => id !== targetSkillId);
  const cascadeRemovedIds: string[] = [targetSkillId];
  for (let row = target.row + 1; row <= 4; row += 1) {
    const currentRows = new Set<number>(getNodes(next, skillsData).filter((node) => node.shipClass === shipClass).map((node) => node.row));
    if (!currentRows.has(row)) continue;
    if (!currentRows.has(row - 1)) {
      const remove = getNodes(next, skillsData).filter((node) => node.shipClass === shipClass && node.row === row).map((node) => node.id);
      next = next.filter((id) => !remove.includes(id));
      cascadeRemovedIds.push(...remove);
    }
  }
  return { allowed: true, nextSkillIds: next, cascadeRemovedIds };
}

function normalizeCommanderName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[★☆✦⭐\s]+/, '')
    .replace(/[\u00a0\s]+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

const COLLAB_SEASONED_PROFILE_IDS = new Set([
  'ovechkin_usa',
  'ovechkin_ussr',
  'pan_asia_rabbit',
]);

export function getCaptainSpecialProfile(
  captain: Captain,
  specialsData: SpecialCaptainsDataset,
) {
  if (captain.specialProfileId) {
    const byId = specialsData.profiles.find(
      (profile) => profile.id === captain.specialProfileId,
    );
    if (byId) return byId;
  }

  const normName = normalizeCommanderName(captain.name);
  if (!normName) return null;

  return (
    specialsData.profiles.find((profile) => {
      if (!captain.nations.includes(profile.nation)) return false;
      if (
        captain.rank === 'collab' &&
        !COLLAB_SEASONED_PROFILE_IDS.has(profile.id)
      ) {
        return false;
      }
      return profile.matchPatterns.some((pattern) => {
        const normPattern = normalizeCommanderName(pattern);
        return normPattern.length > 0 && normName.includes(normPattern);
      });
    }) ?? null
  );
}

export function getImprovedBonusForSkill(captain: Captain, shipClass: ShipClass, moKey: string, specialsData: SpecialCaptainsDataset) {
  return getCaptainSpecialProfile(captain, specialsData)?.improvedSkills.find((bonus) => bonus.moKey === moKey && bonus.shipClasses.includes(shipClass)) ?? null;
}

export function encodeBuildCode(shipClass: ShipClass, skillIds: string[], skillsData: SkillDataset): string {
  const ordered = [...new Set(skillIds)].filter((id) => skillsData.skillsById[id]?.shipClass === shipClass).sort((a, b) => {
    const left = skillsData.skillsById[a]; const right = skillsData.skillsById[b];
    return left.row - right.row || left.col - right.col;
  });
  return `portalis-build:v1:${encodeURIComponent(JSON.stringify({ shipClass, skillIds: ordered }))}`;
}

export function decodeBuildCode(code: string, skillsData: SkillDataset): { shipClass: ShipClass; skillIds: string[] } | null {
  try {
    const payload = code.startsWith('portalis-build:v1:') ? code.slice('portalis-build:v1:'.length) : code;
    const value = JSON.parse(decodeURIComponent(payload)) as { shipClass?: ShipClass; skillIds?: unknown };
    if (!value.shipClass || !Array.isArray(value.skillIds)) return null;
    const skillIds = value.skillIds.filter((id): id is string => typeof id === 'string' && skillsData.skillsById[id]?.shipClass === value.shipClass);
    return { shipClass: value.shipClass, skillIds: [...new Set(skillIds)] };
  } catch { return null; }
}

export function formatBuildSummary(shipClass: ShipClass, skillIds: string[], skillsData: SkillDataset): string {
  const nodes = getNodes(skillIds, skillsData).filter((node) => node.shipClass === shipClass).sort((a, b) => a.row - b.row || a.col - b.col);
  return `${shipClass} ${calculateBuildPoints(skillIds, skillsData)}pt：${nodes.map((node) => node.shortZh || node.nameZh).join('、')}`;
}

export function diffSkillBuilds(beforeIds: string[], afterIds: string[]): { added: string[]; removed: string[] } {
  const before = new Set(beforeIds); const after = new Set(afterIds);
  return { added: afterIds.filter((id) => !before.has(id)), removed: beforeIds.filter((id) => !after.has(id)) };
}
