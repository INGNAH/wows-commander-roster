import { beforeEach, describe, expect, it } from 'vitest';
import { createMockPortSeed } from './fixtures/mockSeed';
import type { RosterShip } from '../src/types/domain';
import { getActiveRoster, useRosterStore } from '../src/store/useRosterStore';

describe('roster store', () => {
  const seed = createMockPortSeed();

  beforeEach(async () => {
    localStorage.clear();
    await useRosterStore.getState().initFromSeed(createMockPortSeed());
  });

  it('isolates scenario edits and supports undo/redo', () => {
    const store = useRosterStore.getState();
    const captain = Object.values(store.captains)[0];
    const scenarioId = store.createScenario('Draft');
    store.switchScenario(scenarioId);
    useRosterStore.getState().updateCaptain(captain.id, { note: 'draft note' });
    expect(getActiveRoster(useRosterStore.getState()).captains[captain.id].note).toBe(
      'draft note',
    );
    expect(useRosterStore.getState().captains[captain.id].note).not.toBe('draft note');
    useRosterStore.getState().undo();
    expect(getActiveRoster(useRosterStore.getState()).captains[captain.id].note).toBe(
      captain.note,
    );
    useRosterStore.getState().redo();
    expect(getActiveRoster(useRosterStore.getState()).captains[captain.id].note).toBe(
      'draft note',
    );
  });

  it('round trips a JSON backup including excludedShips', () => {
    const state = useRosterStore.getState();
    const someShipId = Object.keys(state.ships)[0];
    state.deleteShip(someShipId);
    expect(useRosterStore.getState().excludedShips).toHaveLength(1);

    const raw = useRosterStore.getState().exportBackupJson();
    useRosterStore.getState().clearExcludedShips();
    expect(useRosterStore.getState().excludedShips).toHaveLength(0);

    useRosterStore.getState().importBackupJson(raw);
    expect(useRosterStore.getState().ships[someShipId]).toBeUndefined();
    expect(useRosterStore.getState().excludedShips).toHaveLength(1);
  });

  it('deleteShip removes silver ship, clears captain boundSilverShipId, records exclusion, and restores all on undo', () => {
    const state = useRosterStore.getState();
    const boundCaptain = Object.values(state.captains).find(
      (c) => c.boundSilverShipId && state.ships[c.boundSilverShipId]?.category === 'silver',
    );
    expect(boundCaptain).toBeDefined();
    const silverShipId = boundCaptain!.boundSilverShipId!;
    const silverShip = state.ships[silverShipId];

    state.deleteShip(silverShipId);

    const afterDelete = useRosterStore.getState();
    expect(afterDelete.ships[silverShipId]).toBeUndefined();
    expect(afterDelete.captains[boundCaptain!.id].boundSilverShipId).toBeNull();
    expect(afterDelete.excludedShips).toHaveLength(1);
    expect(afterDelete.excludedShips[0].name).toBe(silverShip.name);
    expect(afterDelete.excludedShips[0].wgShipId).toBeTypeOf('number');

    // Undo restores ship, silver training binding, and removes exclusion record
    afterDelete.undo();
    const afterUndo = useRosterStore.getState();
    expect(afterUndo.ships[silverShipId]).toBeDefined();
    expect(afterUndo.captains[boundCaptain!.id].boundSilverShipId).toBe(silverShipId);
    expect(afterUndo.excludedShips).toHaveLength(0);
  });

  it('deleteShip on a premium/special ship never alters a captain boundSilverShipId', () => {
    const state = useRosterStore.getState();
    const boundCaptain = Object.values(state.captains).find(
      (c) => c.boundSilverShipId && state.ships[c.boundSilverShipId]?.category === 'silver',
    )!;
    const originalBoundSilverId = boundCaptain.boundSilverShipId!;

    // Assign a premium ship of the same nation to this same captain
    const sameNationPremium = Object.values(state.ships).find(
      (s) => s.nation === boundCaptain.nations[0] && s.category === 'premium',
    )!;
    state.assignShipsToCaptain([sameNationPremium.id], boundCaptain.id);
    expect(useRosterStore.getState().captains[boundCaptain.id].boundSilverShipId).toBe(
      originalBoundSilverId,
    );

    // Deleting the premium ship must NOT affect the captain's silver training binding
    useRosterStore.getState().deleteShip(sameNationPremium.id);
    const afterDelete = useRosterStore.getState();
    expect(afterDelete.ships[sameNationPremium.id]).toBeUndefined();
    expect(afterDelete.captains[boundCaptain.id].boundSilverShipId).toBe(
      originalBoundSilverId,
    );
    expect(afterDelete.excludedShips.some((r) => r.name === sameNationPremium.name)).toBe(
      true,
    );
  });

  it('addShip adds ship to active roster and clears matching entry from excludedShips', () => {
    const state = useRosterStore.getState();
    const targetShip = Object.values(state.ships)[0];
    state.deleteShip(targetShip.id);
    expect(useRosterStore.getState().excludedShips).toHaveLength(1);

    const readded: RosterShip = { ...targetShip, assignedCaptainId: null };
    useRosterStore.getState().addShip(readded);

    const afterAdd = useRosterStore.getState();
    expect(afterAdd.ships[targetShip.id]).toBeDefined();
    expect(afterAdd.excludedShips).toHaveLength(0);
  });

  it('applyPortSyncMerge preserves reserve captain silver bindings and supports single-step undo', () => {
    const state = useRosterStore.getState();
    const reserveBoundCaps = Object.values(state.captains).filter(
      (c) => c.boundSilverShipId !== null,
    );
    expect(reserveBoundCaps.length).toBeGreaterThan(0);

    const nextShips = structuredClone(state.ships);
    const newShip: RosterShip = {
      id: 'ship_usa_test_new',
      wgShipId: 12345678,
      nation: 'usa',
      name: '测试新船',
      tier: 10,
      type: 'Cruiser',
      category: 'special',
      assignedCaptainId: null,
      role: '',
      upgradeNote: '',
      frequency: '',
      note: '',
    };
    nextShips[newShip.id] = newShip;

    state.applyPortSyncMerge(state.captains, nextShips, [], '2026-12-10 21:00');
    const afterSync = useRosterStore.getState();
    expect(afterSync.ships[newShip.id]).toBeDefined();
    expect(afterSync.portUpdatedAt).toBe('2026-12-10 21:00');
    for (const cap of reserveBoundCaps) {
      expect(afterSync.captains[cap.id].boundSilverShipId).toBe(cap.boundSilverShipId);
    }

    afterSync.undo();
    const afterUndo = useRosterStore.getState();
    expect(afterUndo.ships[newShip.id]).toBeUndefined();
    expect(afterUndo.portUpdatedAt).toBe(seed.portUpdatedAt);
  });

  it('merges captain-only JSON import without overwriting existing synced ships or manual skills', () => {
    const state = useRosterStore.getState();
    const initialShipCount = Object.keys(state.ships).length;
    const halseyId = 'cap_usa_halsey';

    // User already manually edited a ship note and a captain skill tree
    state.updateShip('ship_usa_俄亥俄', { note: '副炮娱乐流' });
    state.updateCaptainBuild(halseyId, 'Battleship', {
      label: '手动生存',
      skillIds: ['Battleship:IDS_SKILL_GM_TURN'],
    });

    const captainsImportJson = JSON.stringify({
      importMode: 'merge-captains',
      schemaVersion: 1,
      captains: {
        [halseyId]: {
          id: halseyId,
          name: '★ 威廉·哈尔西',
          nations: ['usa'],
          level: 21,
          rank: 'legendary',
          boundSilverShipId: null,
          builds: {
            Battleship: { label: '', skillIds: [] },
            Cruiser: { label: '', skillIds: [] },
            Destroyer: { label: '', skillIds: [] },
            AirCarrier: { label: '', skillIds: [] },
            Submarine: { label: '', skillIds: [] },
          },
          priorityWeight: 1000,
          note: '',
        },
        cap_germany_lutjens: {
          id: 'cap_germany_lutjens',
          name: '★ 君特·吕特晏斯',
          nations: ['germany'],
          level: 21,
          rank: 'legendary',
          boundSilverShipId: 'ship_not_in_roster_t8',
          rawBoundShipText: 'VIII 俾斯麦',
          builds: {
            Battleship: { label: '', skillIds: [] },
            Cruiser: { label: '', skillIds: [] },
            Destroyer: { label: '', skillIds: [] },
            AirCarrier: { label: '', skillIds: [] },
            Submarine: { label: '', skillIds: [] },
          },
          priorityWeight: 1000,
          note: '',
        },
      },
    });

    const result = useRosterStore.getState().importBackupJson(captainsImportJson);
    expect(result).toEqual({
      mode: 'merge-captains',
      addedCaptains: 1,
      updatedCaptains: 1,
      preservedShips: initialShipCount,
    });

    const afterImport = useRosterStore.getState();
    // Existing ships, notes, silver bindings, and manual skill builds are 100% preserved
    expect(Object.keys(afterImport.ships)).toHaveLength(initialShipCount);
    expect(afterImport.ships['ship_usa_俄亥俄'].note).toBe('副炮娱乐流');
    expect(afterImport.captains[halseyId].boundSilverShipId).toBe('ship_usa_蒙大拿');
    expect(afterImport.captains[halseyId].builds.Battleship.skillIds).toEqual([
      'Battleship:IDS_SKILL_GM_TURN',
    ]);

    // Newly imported captain is added cleanly with non-roster bound silver stripped
    expect(afterImport.captains['cap_germany_lutjens']).toBeDefined();
    expect(afterImport.captains['cap_germany_lutjens'].boundSilverShipId).toBeNull();
    expect(afterImport.captains['cap_germany_lutjens'].rawBoundShipText).toBeUndefined();

    // Single-step undo reverts the captain merge cleanly
    afterImport.undo();
    expect(useRosterStore.getState().captains['cap_germany_lutjens']).toBeUndefined();
    expect(Object.keys(useRosterStore.getState().ships)).toHaveLength(initialShipCount);
  });
});
