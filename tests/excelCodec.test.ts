import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMockPortSeed } from './fixtures/mockSeed';
import {
  applyExcelMerge,
  computeExcelMergePreview,
  exportWorkbookToExcel,
  parseWorkbookFromExcel,
} from '../src/engine/excelCodec';

const seed = createMockPortSeed();
const localXlsxPath = resolve(process.cwd(), '舰长表格-亚服港口_new.xlsx');
const usingLocalWorkbook = !process.env.FORCE_SEED_WORKBOOK && existsSync(localXlsxPath);

async function loadTestWorkbookBytes(): Promise<Uint8Array> {
  if (usingLocalWorkbook) {
    return new Uint8Array(await readFile(localXlsxPath));
  }
  const exported = await exportWorkbookToExcel({
    captains: seed.captains,
    ships: seed.ships,
    audit: seed.audit,
    portUpdatedAt: seed.portUpdatedAt,
  });
  return new Uint8Array(exported);
}

describe('Excel codec', () => {
  it('parses workbook bytes and preserves known entities', async () => {
    const data = await parseWorkbookFromExcel(await loadTestWorkbookBytes());
    const expectedShips = usingLocalWorkbook ? 433 : Object.keys(seed.ships).length;
    const expectedAssigned = usingLocalWorkbook
      ? 166
      : Object.values(seed.ships).filter((s) => s.assignedCaptainId).length;
    const expectedCaptains = usingLocalWorkbook ? 120 : Object.keys(seed.captains).length;

    expect(Object.keys(data.ships)).toHaveLength(expectedShips);
    expect(Object.values(data.ships).filter((s) => s.assignedCaptainId).length).toBe(
      expectedAssigned,
    );
    expect(Object.keys(data.captains)).toHaveLength(expectedCaptains);
    const ch =
      data.captains[
        Object.keys(data.captains).find((id) => data.captains[id].name === '✦ 嫦娥')!
      ];
    expect(ch.nations).toContain('japan');
    expect(ch.nations).toContain('pan_asia');
  });

  it('keeps local skills during merge and can export then parse again', async () => {
    const base = await parseWorkbookFromExcel(await loadTestWorkbookBytes());
    const expectedShips = usingLocalWorkbook ? 433 : Object.keys(seed.ships).length;
    const expectedAssigned = usingLocalWorkbook
      ? 166
      : Object.values(seed.ships).filter((s) => s.assignedCaptainId).length;
    const captain = Object.values(base.captains)[0];
    captain.builds.Battleship.skillIds = ['local-skill'];
    captain.priorityWeight = 999;
    captain.pinned = false;
    const preview = computeExcelMergePreview(base, base);
    const merged = applyExcelMerge(
      { captains: base.captains, ships: base.ships, audit: base.audit },
      preview,
      { applyAdded: true, applyUpdated: true, mergeCaptains: true },
    );
    expect(merged.captains[captain.id].builds.Battleship.skillIds).toEqual(['local-skill']);
    expect(merged.captains[captain.id].priorityWeight).toBe(999);
    const out = await exportWorkbookToExcel({
      captains: merged.captains,
      ships: merged.ships,
      audit: merged.audit,
      portUpdatedAt: base.portUpdatedAt,
    });
    const reparsed = await parseWorkbookFromExcel(new Uint8Array(out));
    expect(Object.keys(reparsed.ships)).toHaveLength(expectedShips);
    expect(Object.values(reparsed.ships).filter((s) => s.assignedCaptainId).length).toBe(
      expectedAssigned,
    );
    expect(
      Object.values(reparsed.captains).some(
        (c) => c.name === '✦ 嫦娥' && c.nations.length === 2,
      ),
    ).toBe(true);
  });
});
