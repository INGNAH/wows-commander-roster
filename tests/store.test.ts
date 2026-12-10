import { beforeEach, describe, expect, it } from 'vitest';
import seed from '../public/data/port-seed.json';
import type { PortSeedData } from '../src/types/domain';
import { getActiveRoster, useRosterStore } from '../src/store/useRosterStore';
describe('roster store', () => {
  beforeEach(async () => { localStorage.clear(); await useRosterStore.getState().initFromSeed(seed as PortSeedData); });
  it('isolates scenario edits and supports undo/redo', () => {
    const store = useRosterStore.getState(); const captain = Object.values(store.captains)[0];
    const scenarioId = store.createScenario('Draft'); store.switchScenario(scenarioId);
    useRosterStore.getState().updateCaptain(captain.id, { note: 'draft note' });
    expect(getActiveRoster(useRosterStore.getState()).captains[captain.id].note).toBe('draft note');
    expect(useRosterStore.getState().captains[captain.id].note).not.toBe('draft note');
    useRosterStore.getState().undo();
    expect(getActiveRoster(useRosterStore.getState()).captains[captain.id].note).toBe(captain.note);
    useRosterStore.getState().redo();
    expect(getActiveRoster(useRosterStore.getState()).captains[captain.id].note).toBe('draft note');
  });
  it('round trips a JSON backup', () => {
    const state = useRosterStore.getState(); const raw = state.exportBackupJson();
    state.updateShip(Object.keys(state.ships)[0], { note: 'changed' });
    useRosterStore.getState().importBackupJson(raw);
    expect(Object.values(useRosterStore.getState().ships).some((ship) => ship.note === 'changed')).toBe(false);
  });
});
