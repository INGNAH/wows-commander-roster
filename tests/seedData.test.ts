import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PortSeedData, SkillDataset, SpecialCaptainsDataset } from '@/types/domain';
import skillsRaw from '@/data/skills.zh-sg.json';
import specialsRaw from '@/data/special-captains.json';

const seedPath = resolve(__dirname, '../public/data/port-seed.json');
const seed = JSON.parse(readFileSync(seedPath, 'utf8')) as PortSeedData;
const skills = skillsRaw as unknown as SkillDataset;
const specials = specialsRaw as unknown as SpecialCaptainsDataset;

describe('Wave 1 Data Foundation Integrity', () => {
  it('maintains valid seed roster integrity without dangling ship or captain bindings', () => {
    const ships = Object.values(seed.ships);
    const captains = Object.values(seed.captains);
    for (const ship of ships) {
      if (ship.assignedCaptainId) {
        expect(seed.captains[ship.assignedCaptainId]).toBeDefined();
      }
    }
    for (const cap of captains) {
      if (cap.boundSilverShipId) {
        expect(seed.ships[cap.boundSilverShipId]?.category).toBe('silver');
      }
      expect(cap.rawBoundShipText).toBeUndefined();
    }
    expect(seed.presets.length).toBeGreaterThan(0);
  });

  it('contains official calibrated zh_sg 5-class skill trees (116 cells) and 100%-matched special captain profiles', () => {
    expect(Object.keys(skills.skillsById)).toHaveLength(116);
    expect(skills.skillsByClass.Battleship).toHaveLength(24);
    expect(skills.skillsByClass.Cruiser).toHaveLength(24);
    expect(skills.skillsByClass.Destroyer).toHaveLength(24);
    expect(skills.skillsByClass.AirCarrier).toHaveLength(24);
    expect(skills.skillsByClass.Submarine).toHaveLength(20);

    // Key calibrated coordinate checks
    expect(skills.skillsById['Battleship:IDS_SKILL_GM_SHELL_RELOAD']).toMatchObject({
      row: 1,
      col: 1,
    });
    expect(skills.skillsById['Cruiser:IDS_SKILL_HE_PENETRATION']).toMatchObject({
      row: 4,
      col: 4,
    });
    expect(skills.skillsById['Cruiser:IDS_SKILL_TORPEDO_RELOAD']).toMatchObject({
      row: 2,
      col: 2,
    });
    expect(skills.skillsById['Destroyer:IDS_SKILL_GM_SHELL_RELOAD']).toMatchObject({
      row: 1,
      col: 4,
    });
    expect(skills.skillsById['Destroyer:IDS_SKILL_HE_PENETRATION']).toMatchObject({
      row: 3,
      col: 4,
    });
    expect(skills.skillsById['AirCarrier:IDS_SKILL_ATBA_UPGRADE']).toMatchObject({
      row: 4,
      col: 3,
      nameZh: '防御火力专家',
    });

    // Submarine 4x5 layout & distinct R3/R4 sonar zh_sg translations
    expect(Math.max(...skills.skillsByClass.Submarine.map((n) => n.col))).toBe(5);
    expect(skills.skillsById['Submarine:IDS_SKILL_SUBMARINE_HOLD_SECTORS']).toMatchObject({
      row: 3,
      col: 2,
      nameZh: '声呐士官',
    });
    expect(skills.skillsById['Submarine:IDS_SKILL_TRIGGER_CONS_SONAR_TIME_COEFF']).toMatchObject({
      row: 4,
      col: 3,
      nameZh: '声呐专家',
    });

    const legendaryWithTalents = specials.profiles.filter(
      (p) => p.rank === 'legendary' && p.talents.length > 0,
    );
    expect(legendaryWithTalents).toHaveLength(13);

    // 100% of special-captains improvedSkills must exist in skills.zh-sg.json with explicit standard -> enhanced values
    expect(specials.profiles.length).toBeGreaterThanOrEqual(25);
    for (const profile of specials.profiles) {
      for (const improved of profile.improvedSkills) {
        expect(improved.shipClasses.length).toBeGreaterThan(0);
        expect(improved.bonusSummary).toContain('→');
        for (const shipClass of improved.shipClasses) {
          const targetId = `${shipClass}:${improved.moKey}`;
          expect(skills.skillsById[targetId]).toBeDefined();
        }
      }
    }
  });
});
