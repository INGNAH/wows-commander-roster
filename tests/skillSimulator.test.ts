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
  getCaptainSpecialProfile,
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
          expect(bonus?.bonusSummary).toContain('→');
        }
      }
    }
  });

  it('matches legendary and seasoned commanders solely by nation + zh_sg client name without specialProfileId and avoids collab false positives', () => {
    const mkCap = (
      name: string,
      nation: Captain['nations'][number],
      rank: Captain['rank'],
    ): Captain => ({
      id: `cap_${nation}_${name}`,
      name,
      nations: [nation],
      level: 21,
      rank,
      boundSilverShipId: null,
      builds: {
        Battleship: { label: '', skillIds: [] },
        Cruiser: { label: '', skillIds: [] },
        Destroyer: { label: '', skillIds: [] },
        AirCarrier: { label: '', skillIds: [] },
        Submarine: { label: '', skillIds: [] },
      },
      priorityWeight: 700,
      note: '',
    });

    const cases: Array<{
      name: string;
      nation: Captain['nations'][number];
      rank: Captain['rank'];
      expectedId: string;
      checkClass: ShipClass;
      checkMoKey: string;
    }> = [
      { name: '★ William F. Halsey Jr.', nation: 'usa', rank: 'legendary', expectedId: 'halsey', checkClass: 'Destroyer', checkMoKey: 'IDS_SKILL_GM_SHELL_RELOAD' },
      { name: '☆ Ernest E. Evans', nation: 'usa', rank: 'seasoned', expectedId: 'john_doe', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_GM_TURN' },
      { name: '☆ David Farragut', nation: 'usa', rank: 'seasoned', expectedId: 'john_doe', checkClass: 'Cruiser', checkMoKey: 'IDS_SKILL_GM_SHELL_RELOAD' },
      { name: '★ Yamamoto Isoroku', nation: 'japan', rank: 'legendary', expectedId: 'yamamoto', checkClass: 'Submarine', checkMoKey: 'IDS_SKILL_DEFENSE_CRIT_PROBABILITY' },
      { name: '☆ Raizō Suzuki', nation: 'japan', rank: 'seasoned', expectedId: 'suzuki', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_CONSUMABLES_CRASHCREW_REGENCREW_RELOAD' },
      { name: '☆ Kōsaku Aruga', nation: 'japan', rank: 'seasoned', expectedId: 'suzuki', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_PLANES_HP' },
      { name: '★ Nikolay Kuznetsov', nation: 'ussr', rank: 'legendary', expectedId: 'kuznetsov', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_CONSUMABLES_RELOAD' },
      { name: '☆ Vasiliy Znamensky', nation: 'ussr', rank: 'seasoned', expectedId: 'znamensky', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_CONSUMABLES_CRASHCREW_REGENCREW_RELOAD' },
      { name: '★ Günther Lütjens', nation: 'germany', rank: 'legendary', expectedId: 'lutjens', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_PLANES_FORSAGE_DURATION' },
      { name: '☆ Franz von Jütland', nation: 'germany', rank: 'seasoned', expectedId: 'hipper', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_DETECTION_TORPEDO_RANGE' },
      { name: '☆ Reinhard von Jütland', nation: 'germany', rank: 'seasoned', expectedId: 'hipper', checkClass: 'Cruiser', checkMoKey: 'IDS_SKILL_CONSUMABLES_RELOAD' },
      { name: '☆ Franz von Hipper', nation: 'germany', rank: 'seasoned', expectedId: 'hipper', checkClass: 'Destroyer', checkMoKey: 'IDS_SKILL_CONSUMABLES_RELOAD' },
      { name: '★ Andrew Cunningham', nation: 'uk', rank: 'legendary', expectedId: 'cunningham', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_PLANES_DEFENSE_DAMAGE_CONSTANT' },
      { name: '☆ David Beatty', nation: 'uk', rank: 'seasoned', expectedId: 'dunkirk', checkClass: 'Cruiser', checkMoKey: 'IDS_SKILL_CONSUMABLES_DURATION' },
      { name: '☆ John Leach', nation: 'uk', rank: 'seasoned', expectedId: 'dunkirk', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_GM_TURN' },
      { name: '★ Philippe Auboyneau', nation: 'france', rank: 'legendary', expectedId: 'auboyneau', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_PLANES_HP' },
      { name: '☆ Jean-Jacques Honoré', nation: 'france', rank: 'seasoned', expectedId: 'honore', checkClass: 'Cruiser', checkMoKey: 'IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE' },
      { name: '☆ Carlo Bergamini', nation: 'italy', rank: 'seasoned', expectedId: 'bergamini', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_GM_SHELL_RELOAD' },
      { name: '★ 萨镇冰', nation: 'pan_asia', rank: 'legendary', expectedId: 'sa_zhenbing', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_PLANES_FORSAGE_DURATION' },
      { name: '☆ Dà Róng', nation: 'pan_asia', rank: 'seasoned', expectedId: 'rong', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_HE_FIRE_PROBABILITY_CV' },
      { name: '★ Jerzy Swirski', nation: 'europe', rank: 'legendary', expectedId: 'swirski', checkClass: 'Destroyer', checkMoKey: 'IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE' },
      { name: '★ Joaquim Marques Lisboa', nation: 'pan_america', rank: 'legendary', expectedId: 'lisboa', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_TRIGGER_SPEED_BB' },
      { name: '★ Conrad Helfrich', nation: 'netherlands', rank: 'legendary', expectedId: 'helfrich', checkClass: 'AirCarrier', checkMoKey: 'IDS_SKILL_HE_FIRE_PROBABILITY_CV' },
      { name: '☆ Klaas Janssen', nation: 'netherlands', rank: 'seasoned', expectedId: 'de_ruyter', checkClass: 'Cruiser', checkMoKey: 'IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT' },
      { name: '★ John Augustine Collins', nation: 'commonwealth', rank: 'legendary', expectedId: 'collins', checkClass: 'Cruiser', checkMoKey: 'IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE' },
      { name: '★ Pascual Cervera y Topete', nation: 'spain', rank: 'legendary', expectedId: 'cervera', checkClass: 'Battleship', checkMoKey: 'IDS_SKILL_AP_DAMAGE_BB' },
    ];

    for (const tc of cases) {
      const cap = mkCap(tc.name, tc.nation, tc.rank);
      const prof = getCaptainSpecialProfile(cap, specialsData);
      expect(prof?.id).toBe(tc.expectedId);
      expect(
        getImprovedBonusForSkill(cap, tc.checkClass, tc.checkMoKey, specialsData),
      ).not.toBeNull();
    }

    // Collab captains sharing ship names must NOT falsely match historical seasoned commanders
    expect(getCaptainSpecialProfile(mkCap('✦ 希佩尔上将', 'germany', 'collab'), specialsData)).toBeNull();
    expect(getCaptainSpecialProfile(mkCap('✦ 敦刻尔克', 'france', 'collab'), specialsData)).toBeNull();
  });
});
