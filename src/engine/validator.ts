import type { Captain, RosterShip, SkillDataset, ValidationIssue } from '../types/domain';
import { calculateBuildPoints, validateSkillSelection } from './skillSimulator';

export function validateRoster(captains: Record<string, Captain>, ships: Record<string, RosterShip>, skillsData: SkillDataset): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const assignments = new Map<string, RosterShip[]>();
  for (const ship of Object.values(ships)) {
    if (!ship.assignedCaptainId || !captains[ship.assignedCaptainId]) continue;
    const current = assignments.get(ship.assignedCaptainId) ?? [];
    current.push(ship); assignments.set(ship.assignedCaptainId, current);
  }
  const add = (issue: Omit<ValidationIssue, 'id'>) => issues.push({ ...issue, id: `${issue.code}:${issue.captainId ?? issue.shipId ?? 'roster'}:${issue.shipClass ?? ''}` });
  for (const [captainId, captain] of Object.entries(captains)) {
    const assigned = assignments.get(captainId) ?? [];
    const silverShips = assigned.filter((ship) => ship.category === 'silver');
    const base = { nation: captain.nations[0] };
    if (new Set(silverShips.map((ship) => ship.id)).size > 1) add({ ...base, captainId, code: 'SILVER_BIND_CONFLICT', severity: 'error', message: `${captain.name} 被分配给多艘银币船` });
    if (captain.boundSilverShipId && !silverShips.some((ship) => ship.id === captain.boundSilverShipId)) add({ ...base, captainId, code: 'BOUND_MISMATCH', severity: 'warning', message: `${captain.name} 的银币绑定与实际分配不一致` });
    if (assigned.length && captain.level === null) add({ ...base, captainId, code: 'MISSING_LEVEL', severity: 'info', message: `${captain.name} 尚未填写舰长等级` });
    for (const shipClass of new Set(assigned.map((ship) => ship.type))) {
      const build = captain.builds[shipClass];
      if (!build?.label.trim() && !build?.skillIds.length) add({ ...base, captainId, code: 'MISSING_BUILD', severity: 'info', shipClass, message: `${captain.name} 的${shipClass}加点尚未填写` });
      const points = calculateBuildPoints(build?.skillIds ?? [], skillsData);
      if (captain.level !== null && points > captain.level) add({ ...base, captainId, code: 'POINT_OVERFLOW', severity: 'error', shipClass, message: `${captain.name} 的${shipClass}加点为 ${points} 点，超过舰长等级 ${captain.level}` });
      const validation = validateSkillSelection(shipClass, build?.skillIds ?? [], skillsData, 21);
      if (!validation.valid && validation.errors.some((error) => !error.includes('超出上限'))) add({ ...base, captainId, code: 'INVALID_SKILL_TREE', severity: 'error', shipClass, message: `${captain.name} 的${shipClass}技能树无效：${validation.errors.join('；')}` });
    }
  }
  return issues;
}
