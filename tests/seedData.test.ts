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
  it('loads all 433 ships and 166 assigned ships accurately', () => {
    const ships = Object.values(seed.ships);
    expect(ships).toHaveLength(433);
    expect(ships.filter((s) => s.assignedCaptainId !== null)).toHaveLength(166);
    for (const ship of ships) {
      if (ship.assignedCaptainId) {
        expect(seed.captains[ship.assignedCaptainId]).toBeDefined();
      }
    }
  });

  it('merges dual-nation ✦ 嫦娥 into a single synchronized entity and separates duplicate names', () => {
    const caps = Object.values(seed.captains);
    expect(caps).toHaveLength(120);

    const change = caps.filter((c) => c.name === '✦ 嫦娥');
    expect(change).toHaveLength(1);
    expect(change[0].nations).toEqual(expect.arrayContaining(['pan_asia', 'japan']));

    const liubeis = caps.filter((c) => c.name === '✦ 刘备');
    expect(liubeis).toHaveLength(2);
    expect(new Set(liubeis.map((c) => c.id)).size).toBe(2);

    const masters = caps.filter((c) => c.name === '✦ Master of the Seven Seas');
    expect(masters).toHaveLength(2);
    expect(new Set(masters.map((c) => c.id)).size).toBe(2);

    const cervera = caps.find((c) => c.name === '★ Pascual Cervera y Topete');
    expect(cervera).toBeDefined();
    expect(cervera?.excelName).toBe('★ Pascual ');
  });

  it('contains official zh_sg skill tree nodes and 13-nation legendary talents', () => {
    expect(Object.keys(skills.skillsById)).toHaveLength(119);
    expect(skills.skillsByClass.Battleship).toHaveLength(24);
    expect(skills.skillsByClass.Cruiser).toHaveLength(24);
    expect(skills.skillsByClass.Destroyer).toHaveLength(24);
    expect(skills.skillsByClass.AirCarrier).toHaveLength(24);
    expect(skills.skillsByClass.Submarine).toHaveLength(23);

    const legendaryWithTalents = specials.profiles.filter(
      (p) => p.rank === 'legendary' && p.talents.length > 0,
    );
    expect(legendaryWithTalents).toHaveLength(13);
  });
});
