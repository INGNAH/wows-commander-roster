import { describe, expect, it } from 'vitest';
import skills from '../src/data/skills.zh-sg.json';
import type { SkillDataset } from '../src/types/domain';
import { calculateBuildPoints, canToggleSkill, decodeBuildCode, diffSkillBuilds, encodeBuildCode, validateSkillSelection } from '../src/engine/skillSimulator';
const data = skills as SkillDataset;

describe('skill simulator', () => {
  it('validates point totals and row prerequisites', () => {
    const row2 = data.skillsByClass.Battleship.find((node) => node.row === 2)!;
    const row1 = data.skillsByClass.Battleship.find((node) => node.row === 1)!;
    expect(validateSkillSelection('Battleship', [row2.id], data).valid).toBe(false);
    expect(validateSkillSelection('Battleship', [row1.id, row2.id], data).valid).toBe(true);
    expect(calculateBuildPoints([row1.id, row2.id], data)).toBe(3);
  });
  it('cascades unsupported higher rows when a prerequisite is removed', () => {
    const rows = [1, 2, 3].map((row) => data.skillsByClass.Battleship.find((node) => node.row === row)!);
    const outcome = canToggleSkill('Battleship', rows.map((node) => node.id), rows[1].id, data);
    expect(outcome.allowed).toBe(true);
    expect(outcome.nextSkillIds).toEqual([rows[0].id]);
    expect(outcome.cascadeRemovedIds).toContain(rows[2].id);
  });
  it('round trips a build code and diffs selections', () => {
    const ids = data.skillsByClass.Cruiser.slice(0, 2).map((node) => node.id);
    expect(decodeBuildCode(encodeBuildCode('Cruiser', ids, data), data)).toEqual({ shipClass: 'Cruiser', skillIds: ids });
    expect(diffSkillBuilds(ids, [ids[1]])).toEqual({ added: [], removed: [ids[0]] });
  });
});
