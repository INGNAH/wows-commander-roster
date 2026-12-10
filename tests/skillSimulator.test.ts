import { describe, expect, it } from 'vitest';
import skills from '../src/data/skills.zh-sg.json';
import specials from '../src/data/special-captains.json';
import type { Captain, SkillDataset, SpecialCaptainsDataset } from '../src/types/domain';
import type { ShipClass } from '../src/shared/types';
import {
  calculateBuildPoints,
  canToggleSkill,
  decodeBuildCode,
  diffSkillBuilds,
  encodeBuildCode,
  getImprovedBonusForSkill,
  validateSkillSelection,
} from '../src/engine/skillSimulator';

const data = skills as SkillDataset;
const specialsData = specials as SpecialCaptainsDataset;

describe('skill simulator', () => {
  it('validates point totals and row prerequisites', () => {
    const row2 = data.skillsByClass.Battleship.find((node) => node.row === 2)!;
    const row1 = data.skillsByClass.Battleship.find((node) => node.row === 1)!;
    expect(validateSkillSelection('Battleship', [row2.id], data).valid).toBe(false);
    expect(validateSkillSelection('Battleship', [row1.id, row2.id], data).valid).toBe(true);
    expect(calculateBuildPoints([row1.id, row2.id], data)).toBe(3);
  });

  it('cascades unsupported higher rows when a prerequisite is removed', () => {
    const rows = [1, 2, 3].map(
      (row) => data.skillsByClass.Battleship.find((node) => node.row === row)!,
    );
    const outcome = canToggleSkill(
      'Battleship',
      rows.map((node) => node.id),
      rows[1].id,
      data,
    );
    expect(outcome.allowed).toBe(true);
    expect(outcome.nextSkillIds).toEqual([rows[0].id]);
    expect(outcome.cascadeRemovedIds).toContain(rows[2].id);
  });

  it('round trips a build code and diffs selections', () => {
    const ids = data.skillsByClass.Cruiser.slice(0, 2).map((node) => node.id);
    expect(decodeBuildCode(encodeBuildCode('Cruiser', ids, data), data)).toEqual({
      shipClass: 'Cruiser',
      skillIds: ids,
    });
    expect(diffSkillBuilds(ids, [ids[1]])).toEqual({ added: [], removed: [ids[0]] });
  });

  it('enforces exact 4x6 (surface/CV) and 4x5 (Submarine) grid integrity totaling 116 nodes', () => {
    const expectedCols: Record<ShipClass, number> = {
      Battleship: 6,
      Cruiser: 6,
      Destroyer: 6,
      AirCarrier: 6,
      Submarine: 5,
    };

    expect(Object.keys(data.skillsById)).toHaveLength(116);

    for (const [shipClass, maxCol] of Object.entries(expectedCols) as Array<
      [ShipClass, number]
    >) {
      const nodes = data.skillsByClass[shipClass];
      expect(nodes).toHaveLength(4 * maxCol);
      const coords = new Set<string>();
      for (const node of nodes) {
        expect(node.shipClass).toBe(shipClass);
        expect(node.cost).toBe(node.row);
        expect(node.row).toBeGreaterThanOrEqual(1);
        expect(node.row).toBeLessThanOrEqual(4);
        expect(node.col).toBeGreaterThanOrEqual(1);
        expect(node.col).toBeLessThanOrEqual(maxCol);
        expect(node.nameZh.trim().length).toBeGreaterThan(0);
        expect(node.effectSummary.trim().length).toBeGreaterThan(0);
        coords.add(`${node.row}:${node.col}`);
      }
      expect(coords.size).toBe(4 * maxCol);
    }
  });

  it('resolves 100% of special-captains improvedSkills to real skill nodes', () => {
    for (const profile of specialsData.profiles) {
      const dummyCaptain: Captain = {
        id: `test_${profile.id}`,
        name: profile.displayName,
        nations: [profile.nation],
        level: 21,
        rank: profile.rank,
        boundSilverShipId: null,
        specialProfileId: profile.id,
        builds: {
          Battleship: { label: '', skillIds: [] },
          Cruiser: { label: '', skillIds: [] },
          Destroyer: { label: '', skillIds: [] },
          AirCarrier: { label: '', skillIds: [] },
          Submarine: { label: '', skillIds: [] },
        },
        priorityWeight: 1000,
        note: '',
      };

      for (const imp of profile.improvedSkills) {
        for (const shipClass of imp.shipClasses) {
          const node = data.skillsById[`${shipClass}:${imp.moKey}`];
          expect(node).toBeDefined();
          const bonus = getImprovedBonusForSkill(
            dummyCaptain,
            shipClass,
            node.moKey,
            specialsData,
          );
          expect(bonus).not.toBeNull();
          expect(bonus?.bonusSummary).toBe(imp.bonusSummary);
        }
      }
    }
  });
});
