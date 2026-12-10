import { describe, expect, it } from 'vitest';
import seed from '../public/data/port-seed.json';
import skills from '../src/data/skills.zh-sg.json';
import type { Captain, PortSeedData, SkillDataset } from '../src/types/domain';
import { validateRoster } from '../src/engine/validator';
describe('roster validator', () => {
  it('reports invalid tier trees and point overflow', () => {
    const data = structuredClone(seed) as PortSeedData;
    const captain = Object.values(data.captains)[0] as Captain;
    const ship = Object.values(data.ships).find((item) => item.assignedCaptainId === captain.id)!;
    const row4 = (skills as SkillDataset).skillsByClass[ship.type].find((node) => node.row === 4)!;
    captain.level = 1; captain.builds[ship.type].skillIds = [row4.id];
    const issues = validateRoster(data.captains, data.ships, skills as SkillDataset);
    expect(issues.some((issue) => issue.code === 'POINT_OVERFLOW')).toBe(true);
    expect(issues.some((issue) => issue.code === 'INVALID_SKILL_TREE')).toBe(true);
  });
});
