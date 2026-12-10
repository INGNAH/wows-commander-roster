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
  it('starts with an empty ship and captain roster ready for fresh sync and entry', () => {
    expect(Object.values(seed.ships)).toHaveLength(0);
    expect(Object.values(seed.captains)).toHaveLength(0);
    expect(seed.presets.length).toBeGreaterThan(0);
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
