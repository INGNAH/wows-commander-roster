import { create } from 'zustand';
import type {
  BuildPreset,
  Captain,
  ClassBuild,
  ExcludedShipRecord,
  PortAuditData,
  PortSeedData,
  RosterShip,
  ScenarioSnapshot,
} from '../types/domain';
import type { ShipClass } from '../shared/types';
import {
  clearStoredRoster,
  makeBackup,
  parseImportPayload,
  readStoredRoster,
  writeStoredRoster,
} from '../utils/storage';
import { createExcludedShipRecord, isShipExcluded } from '../engine/portSync';

type RosterData = Pick<
  PortSeedData,
  'captains' | 'ships' | 'presets' | 'audit' | 'portUpdatedAt'
> & {
  scenarios: Record<string, ScenarioSnapshot>;
  excludedShips: ExcludedShipRecord[];
};

type Snapshot = RosterData & { activeScenarioId: string };

export interface RosterState extends RosterData {
  initialized: boolean;
  loading: boolean;
  error: string | null;
  activeScenarioId: 'live' | string;
  historyPast: Snapshot[];
  historyFuture: Snapshot[];
  initFromSeed(seedData?: PortSeedData): Promise<void>;
  assignShipsToCaptain(
    shipIds: string[],
    captainId: string | null,
    options?: { rebindSilver?: boolean },
  ): void;
  upsertCaptain(captain: Captain): void;
  updateCaptain(captainId: string, patch: Partial<Captain>): void;
  updateCaptainBuild(
    captainId: string,
    shipClass: ShipClass,
    buildPatch: Partial<ClassBuild>,
  ): void;
  deleteCaptain(captainId: string): void;
  addShip(ship: RosterShip, options?: { removeFromExcluded?: boolean }): void;
  deleteShip(shipId: string, options?: { addToExcluded?: boolean }): void;
  updateShip(shipId: string, patch: Partial<RosterShip>): void;
  batchUpdateShips(shipIds: string[], patch: Partial<RosterShip>): void;
  removeExcludedShip(key: string): void;
  clearExcludedShips(): void;
  applyPortSyncMerge(
    captains: Record<string, Captain>,
    ships: Record<string, RosterShip>,
    excludedShips: ExcludedShipRecord[],
    portUpdatedAt?: string,
  ): void;
  addPreset(preset: BuildPreset): void;
  deletePreset(presetId: string): void;
  toggleAuditUnmatchedResolved(recordId: string): void;
  createScenario(name: string, description?: string): string;
  switchScenario(id: string): void;
  renameScenario(id: string, name: string): void;
  deleteScenario(id: string): void;
  toggleActionCompleted(scenarioId: string, actionId: string): void;
  applyScenarioToLive(scenarioId: string): void;
  replaceActiveRoster(
    captains: Record<string, Captain>,
    ships: Record<string, RosterShip>,
  ): void;
  applyImportedPortData(
    captains: Record<string, Captain>,
    ships: Record<string, RosterShip>,
    audit?: PortAuditData,
    portUpdatedAt?: string,
  ): void;
  undo(): void;
  redo(): void;
  exportBackupJson(): string;
  importBackupJson(raw: string): {
    mode: 'full-backup' | 'merge-captains';
    addedCaptains: number;
    updatedCaptains: number;
    preservedShips: number;
  };
  resetToSeed(): Promise<void>;
}

const now = () => new Date().toISOString();
const clone = <T,>(value: T): T => structuredClone(value);

const initialData = (): RosterData => ({
  captains: {},
  ships: {},
  presets: [],
  audit: {
    sourceTimestamp: '',
    summaryLines: [],
    unmatchedRecords: [],
    updatedRecords: [],
  },
  portUpdatedAt: '',
  scenarios: {},
  excludedShips: [],
});

const snapshotOf = (state: RosterState): Snapshot =>
  clone({
    captains: state.captains,
    ships: state.ships,
    presets: state.presets,
    audit: state.audit,
    portUpdatedAt: state.portUpdatedAt,
    scenarios: state.scenarios,
    excludedShips: state.excludedShips,
    activeScenarioId: state.activeScenarioId,
  });

export function getActiveRoster(
  state: Pick<RosterState, 'captains' | 'ships' | 'scenarios' | 'activeScenarioId'>,
): {
  captains: Record<string, Captain>;
  ships: Record<string, RosterShip>;
  isScenario: boolean;
} {
  if (state.activeScenarioId !== 'live' && state.scenarios[state.activeScenarioId]) {
    const scenario = state.scenarios[state.activeScenarioId];
    return {
      captains: scenario.captains,
      ships: scenario.ships,
      isScenario: true,
    };
  }
  return { captains: state.captains, ships: state.ships, isScenario: false };
}

const persist = (state: RosterState) =>
  writeStoredRoster({
    captains: state.captains,
    ships: state.ships,
    presets: state.presets,
    audit: state.audit,
    portUpdatedAt: state.portUpdatedAt,
    scenarios: state.scenarios,
    excludedShips: state.excludedShips,
  });

export const useRosterStore = create<RosterState>((set, get) => {
  const transact = (mutate: (draft: RosterState) => void) =>
    set((state) => {
      const previous = snapshotOf(state);
      const draft: RosterState = {
        ...state,
        captains: clone(state.captains),
        ships: clone(state.ships),
        presets: clone(state.presets),
        audit: clone(state.audit),
        scenarios: clone(state.scenarios),
        excludedShips: clone(state.excludedShips),
        historyPast: [...state.historyPast],
        historyFuture: [...state.historyFuture],
      };
      mutate(draft);
      const historyPast = [...state.historyPast, previous].slice(-50);
      const next = { ...draft, historyPast, historyFuture: [] };
      persist(next);
      return next;
    });

  const mutateActive = (
    draft: RosterState,
    mutate: (
      captains: Record<string, Captain>,
      ships: Record<string, RosterShip>,
    ) => void,
  ) => {
    if (draft.activeScenarioId === 'live' || !draft.scenarios[draft.activeScenarioId]) {
      mutate(draft.captains, draft.ships);
    } else {
      const scenario = draft.scenarios[draft.activeScenarioId];
      mutate(scenario.captains, scenario.ships);
      scenario.updatedAt = now();
    }
  };

  const setCaptainBound = (
    captains: Record<string, Captain>,
    ships: Record<string, RosterShip>,
    captainId: string,
    shipId: string | null,
  ) => {
    const captain = captains[captainId];
    if (!captain) return;
    captain.boundSilverShipId = shipId;
    for (const ship of Object.values(ships)) {
      if (
        ship.category === 'silver' &&
        ship.assignedCaptainId === captainId &&
        ship.id !== shipId
      ) {
        ship.assignedCaptainId = null;
      }
    }
    if (shipId && ships[shipId]) {
      ships[shipId].assignedCaptainId = captainId;
    }
  };

  const replace = (
    captains: Record<string, Captain>,
    ships: Record<string, RosterShip>,
  ) => {
    const captainIds = new Set(Object.keys(captains));
    for (const ship of Object.values(ships)) {
      if (ship.assignedCaptainId && !captainIds.has(ship.assignedCaptainId)) {
        ship.assignedCaptainId = null;
      }
    }
    for (const captain of Object.values(captains)) {
      const silver = Object.values(ships).find(
        (ship) =>
          ship.category === 'silver' && ship.assignedCaptainId === captain.id,
      );
      captain.boundSilverShipId = silver?.id ?? null;
    }
  };

  const actions: Pick<
    RosterState,
    | 'assignShipsToCaptain'
    | 'upsertCaptain'
    | 'updateCaptain'
    | 'updateCaptainBuild'
    | 'deleteCaptain'
    | 'addShip'
    | 'deleteShip'
    | 'updateShip'
    | 'batchUpdateShips'
    | 'removeExcludedShip'
    | 'clearExcludedShips'
    | 'applyPortSyncMerge'
    | 'addPreset'
    | 'deletePreset'
    | 'toggleAuditUnmatchedResolved'
    | 'createScenario'
    | 'switchScenario'
    | 'renameScenario'
    | 'deleteScenario'
    | 'toggleActionCompleted'
    | 'applyScenarioToLive'
    | 'replaceActiveRoster'
    | 'applyImportedPortData'
    | 'undo'
    | 'redo'
    | 'initFromSeed'
    | 'exportBackupJson'
    | 'importBackupJson'
    | 'resetToSeed'
  > = {
    initFromSeed: async (seedData) => {
      set({ loading: true, error: null });
      try {
        let data = seedData;
        if (!data) {
          const stored = readStoredRoster<Partial<RosterData>>();
          if (stored?.captains && stored.ships && stored.audit) {
            set({
              ...initialData(),
              ...stored,
              excludedShips: Array.isArray(stored.excludedShips)
                ? stored.excludedShips
                : [],
              initialized: true,
              loading: false,
              historyPast: [],
              historyFuture: [],
              activeScenarioId: 'live',
            });
            return;
          }
          const response = await fetch('./data/port-seed.json');
          if (!response.ok) {
            throw new Error(`种子数据加载失败 (${response.status})`);
          }
          data = (await response.json()) as PortSeedData;
        }
        set({
          ...initialData(),
          captains: clone(data.captains),
          ships: clone(data.ships),
          presets: clone(data.presets),
          audit: clone(data.audit),
          portUpdatedAt: data.portUpdatedAt,
          initialized: true,
          loading: false,
          error: null,
          historyPast: [],
          historyFuture: [],
          activeScenarioId: 'live',
        });
        persist(get());
      } catch (error) {
        set({
          loading: false,
          initialized: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },

    assignShipsToCaptain: (shipIds, captainId, options) =>
      transact((draft) =>
        mutateActive(draft, (captains, ships) => {
          for (const id of shipIds) {
            const ship = ships[id];
            if (!ship) continue;
            if (ship.category === 'silver' && captainId) {
              const captain = captains[captainId];
              if (!captain) continue;
              if (
                captain.boundSilverShipId &&
                captain.boundSilverShipId !== id &&
                !options?.rebindSilver
              ) {
                continue;
              }
              if (options?.rebindSilver) {
                setCaptainBound(captains, ships, captainId, id);
              } else {
                ship.assignedCaptainId = captainId;
                captain.boundSilverShipId = id;
              }
            } else {
              if (captainId && !captains[captainId]) continue;
              if (ship.category === 'silver' && !captainId && ship.assignedCaptainId) {
                const prevCap = captains[ship.assignedCaptainId];
                if (prevCap && prevCap.boundSilverShipId === id) {
                  prevCap.boundSilverShipId = null;
                }
              }
              ship.assignedCaptainId = captainId;
            }
          }
        }),
      ),

    upsertCaptain: (captain) =>
      transact((draft) =>
        mutateActive(draft, (captains, ships) => {
          captains[captain.id] = clone(captain);
          const silver = Object.values(ships).find(
            (ship) =>
              ship.category === 'silver' && ship.assignedCaptainId === captain.id,
          );
          captains[captain.id].boundSilverShipId =
            silver?.id ?? captain.boundSilverShipId;
        }),
      ),

    updateCaptain: (id, patch) =>
      transact((draft) =>
        mutateActive(draft, (captains) => {
          if (captains[id]) {
            captains[id] = { ...captains[id], ...patch, id };
          }
        }),
      ),

    updateCaptainBuild: (id, shipClass, patch) =>
      transact((draft) =>
        mutateActive(draft, (captains) => {
          const captain = captains[id];
          if (captain) {
            captain.builds[shipClass] = {
              ...captain.builds[shipClass],
              ...patch,
              skillIds: patch.skillIds
                ? [...patch.skillIds]
                : captain.builds[shipClass].skillIds,
            };
          }
        }),
      ),

    deleteCaptain: (id) =>
      transact((draft) =>
        mutateActive(draft, (captains, ships) => {
          delete captains[id];
          for (const ship of Object.values(ships)) {
            if (ship.assignedCaptainId === id) {
              ship.assignedCaptainId = null;
            }
          }
        }),
      ),

    addShip: (ship, options) =>
      transact((draft) => {
        mutateActive(draft, (_captains, ships) => {
          ships[ship.id] = clone(ship);
        });
        if (options?.removeFromExcluded !== false) {
          const matchedExcluded = isShipExcluded(ship, draft.excludedShips);
          if (matchedExcluded) {
            draft.excludedShips = draft.excludedShips.filter(
              (item) => item.key !== matchedExcluded.key,
            );
          }
        }
      }),

    deleteShip: (shipId, options) => {
      const active = getActiveRoster(get());
      if (!active.ships[shipId]) return;
      transact((draft) => {
        let removedShip: RosterShip | null = null;
        mutateActive(draft, (captains, ships) => {
          const existing = ships[shipId];
          if (!existing) return;
          removedShip = clone(existing);
          delete ships[shipId];
          if (existing.category === 'silver') {
            for (const captain of Object.values(captains)) {
              if (captain.boundSilverShipId === shipId) {
                captain.boundSilverShipId = null;
              }
            }
          }
        });
        if (removedShip && options?.addToExcluded !== false) {
          const record = createExcludedShipRecord(removedShip, now());
          const existingExcluded = isShipExcluded(removedShip, draft.excludedShips);
          if (!existingExcluded) {
            draft.excludedShips = [record, ...draft.excludedShips];
          } else {
            draft.excludedShips = draft.excludedShips.map((item) =>
              item.key === existingExcluded.key ? record : item,
            );
          }
        }
      });
    },

    updateShip: (id, patch) =>
      transact((draft) =>
        mutateActive(draft, (_captains, ships) => {
          if (ships[id]) {
            ships[id] = { ...ships[id], ...patch, id };
          }
        }),
      ),

    batchUpdateShips: (ids, patch) =>
      transact((draft) =>
        mutateActive(draft, (_captains, ships) => {
          for (const id of ids) {
            if (ships[id]) {
              ships[id] = { ...ships[id], ...patch, id };
            }
          }
        }),
      ),

    removeExcludedShip: (key) => {
      if (!get().excludedShips.some((item) => item.key === key)) return;
      transact((draft) => {
        draft.excludedShips = draft.excludedShips.filter(
          (item) => item.key !== key,
        );
      });
    },

    clearExcludedShips: () => {
      if (get().excludedShips.length === 0) return;
      transact((draft) => {
        draft.excludedShips = [];
      });
    },

    applyPortSyncMerge: (captains, ships, excludedShips, portUpdatedAt) =>
      transact((draft) => {
        mutateActive(draft, (c, s) => {
          const nextCaptains = clone(captains);
          const nextShips = clone(ships);
          const captainIds = new Set(Object.keys(nextCaptains));
          for (const ship of Object.values(nextShips)) {
            if (ship.assignedCaptainId && !captainIds.has(ship.assignedCaptainId)) {
              ship.assignedCaptainId = null;
            }
          }
          // Preserve all valid silver training bindings; only clear dangling or non-silver refs
          for (const captain of Object.values(nextCaptains)) {
            if (captain.boundSilverShipId) {
              const boundShip = nextShips[captain.boundSilverShipId];
              if (!boundShip || boundShip.category !== 'silver') {
                captain.boundSilverShipId = null;
              }
            }
          }
          for (const key of Object.keys(c)) delete c[key];
          Object.assign(c, nextCaptains);
          for (const key of Object.keys(s)) delete s[key];
          Object.assign(s, nextShips);
        });
        draft.excludedShips = clone(excludedShips);
        if (portUpdatedAt) {
          draft.portUpdatedAt = portUpdatedAt;
        }
      }),

    addPreset: (preset) =>
      transact((draft) => {
        draft.presets = [
          ...draft.presets.filter((item) => item.id !== preset.id),
          clone(preset),
        ];
      }),

    deletePreset: (id) =>
      transact((draft) => {
        draft.presets = draft.presets.filter((item) => item.id !== id);
      }),

    toggleAuditUnmatchedResolved: (id) =>
      transact((draft) => {
        draft.audit = {
          ...draft.audit,
          unmatchedRecords: draft.audit.unmatchedRecords.map((item) =>
            item.id === id ? { ...item, resolved: !item.resolved } : item,
          ),
        };
      }),

    createScenario: (name, description) => {
      const id = `scenario_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      transact((draft) => {
        draft.scenarios[id] = {
          id,
          name,
          description,
          createdAt: now(),
          updatedAt: now(),
          captains: clone(draft.captains),
          ships: clone(draft.ships),
          completedActionIds: [],
        };
      });
      return id;
    },

    switchScenario: (id) => {
      if (id === 'live' || get().scenarios[id]) {
        set({ activeScenarioId: id });
      }
    },

    renameScenario: (id, name) =>
      transact((draft) => {
        if (draft.scenarios[id]) {
          draft.scenarios[id].name = name;
          draft.scenarios[id].updatedAt = now();
        }
      }),

    deleteScenario: (id) =>
      transact((draft) => {
        delete draft.scenarios[id];
        if (draft.activeScenarioId === id) draft.activeScenarioId = 'live';
      }),

    toggleActionCompleted: (scenarioId, actionId) =>
      transact((draft) => {
        const scenario = draft.scenarios[scenarioId];
        if (scenario) {
          scenario.completedActionIds = scenario.completedActionIds.includes(
            actionId,
          )
            ? scenario.completedActionIds.filter((value) => value !== actionId)
            : [...scenario.completedActionIds, actionId];
        }
      }),

    applyScenarioToLive: (id) =>
      transact((draft) => {
        const scenario = draft.scenarios[id];
        if (scenario) {
          draft.captains = clone(scenario.captains);
          draft.ships = clone(scenario.ships);
          replace(draft.captains, draft.ships);
          draft.activeScenarioId = 'live';
        }
      }),

    replaceActiveRoster: (captains, ships) =>
      transact((draft) =>
        mutateActive(draft, (c, s) => {
          const nextCaptains = clone(captains);
          const nextShips = clone(ships);
          replace(nextCaptains, nextShips);
          for (const key of Object.keys(c)) delete c[key];
          Object.assign(c, nextCaptains);
          for (const key of Object.keys(s)) delete s[key];
          Object.assign(s, nextShips);
        }),
      ),

    applyImportedPortData: (captains, ships, audit, portUpdatedAt) =>
      transact((draft) => {
        mutateActive(draft, (c, s) => {
          const nextCaptains = clone(captains);
          const nextShips = clone(ships);
          replace(nextCaptains, nextShips);
          for (const key of Object.keys(c)) delete c[key];
          Object.assign(c, nextCaptains);
          for (const key of Object.keys(s)) delete s[key];
          Object.assign(s, nextShips);
        });
        if (audit) draft.audit = clone(audit);
        if (portUpdatedAt) draft.portUpdatedAt = portUpdatedAt;
      }),

    undo: () =>
      set((state) => {
        const prior = state.historyPast.at(-1);
        if (!prior) return state;
        const historyPast = state.historyPast.slice(0, -1);
        const historyFuture = [snapshotOf(state), ...state.historyFuture].slice(
          0,
          50,
        );
        const next = { ...state, ...clone(prior), historyPast, historyFuture };
        persist(next);
        return next;
      }),

    redo: () =>
      set((state) => {
        const future = state.historyFuture[0];
        if (!future) return state;
        const historyFuture = state.historyFuture.slice(1);
        const historyPast = [...state.historyPast, snapshotOf(state)].slice(
          -50,
        );
        const next = { ...state, ...clone(future), historyPast, historyFuture };
        persist(next);
        return next;
      }),

    exportBackupJson: () => {
      const state = get();
      return makeBackup({
        schemaVersion: 1,
        exportedAt: now(),
        portUpdatedAt: state.portUpdatedAt,
        captains: state.captains,
        ships: state.ships,
        presets: state.presets,
        audit: state.audit,
        scenarios: state.scenarios,
        excludedShips: state.excludedShips,
      });
    },

    importBackupJson: (raw) => {
      const currentShipCount = Object.keys(get().ships).length;
      const parsed = parseImportPayload(raw, {
        hasExistingShips: currentShipCount > 0,
      });

      if (parsed.kind === 'merge-captains') {
        let addedCaptains = 0;
        let updatedCaptains = 0;
        let preservedShips = 0;

        transact((draft) =>
          mutateActive(draft, (captains, ships) => {
            preservedShips = Object.keys(ships).length;
            const shipClasses: ShipClass[] = [
              'Battleship',
              'Cruiser',
              'Destroyer',
              'AirCarrier',
              'Submarine',
            ];

            for (const incomingRaw of Object.values(parsed.captains)) {
              const incoming = clone(incomingRaw);
              // Only keep boundSilverShipId if it points to an actual silver ship already in roster
              const validBoundSilverId =
                incoming.boundSilverShipId &&
                ships[incoming.boundSilverShipId]?.category === 'silver'
                  ? incoming.boundSilverShipId
                  : null;
              incoming.boundSilverShipId = validBoundSilverId;
              delete incoming.rawBoundShipText;

              let existing: Captain | undefined = captains[incoming.id];
              if (!existing) {
                const incomingNationsKey = [...incoming.nations].sort().join(',');
                const nameMatches = Object.values(captains).filter(
                  (c) =>
                    c.name.trim() === incoming.name.trim() &&
                    [...c.nations].sort().join(',') === incomingNationsKey,
                );
                if (nameMatches.length === 1) {
                  existing = nameMatches[0];
                }
              }

              if (!existing) {
                captains[incoming.id] = incoming;
                if (validBoundSilverId && !ships[validBoundSilverId].assignedCaptainId) {
                  ships[validBoundSilverId].assignedCaptainId = incoming.id;
                }
                addedCaptains += 1;
              } else {
                const mergedBuilds = clone(existing.builds);
                for (const cls of shipClasses) {
                  const localBuild = mergedBuilds[cls];
                  const incBuild = incoming.builds[cls];
                  if (!incBuild) continue;
                  // Preserve manual skill allocations in browser; only fill empty slots from import
                  if (localBuild.skillIds.length === 0 && incBuild.skillIds.length > 0) {
                    mergedBuilds[cls] = {
                      ...localBuild,
                      skillIds: [...incBuild.skillIds],
                      label: localBuild.label || incBuild.label,
                      note: localBuild.note || incBuild.note,
                      updatedAt: incBuild.updatedAt ?? localBuild.updatedAt,
                    };
                  } else if (!localBuild.label && incBuild.label) {
                    mergedBuilds[cls] = { ...localBuild, label: incBuild.label };
                  }
                }

                const keptBoundSilverId =
                  existing.boundSilverShipId &&
                  ships[existing.boundSilverShipId]?.category === 'silver'
                    ? existing.boundSilverShipId
                    : validBoundSilverId;

                captains[existing.id] = {
                  ...existing,
                  name: incoming.name,
                  nations: [...incoming.nations],
                  level: incoming.level !== null ? incoming.level : existing.level,
                  rank: incoming.rank,
                  boundSilverShipId: keptBoundSilverId,
                  builds: mergedBuilds,
                  priorityWeight: incoming.priorityWeight ?? existing.priorityWeight,
                  pinned: incoming.pinned ?? existing.pinned,
                  specialProfileId: incoming.specialProfileId ?? existing.specialProfileId,
                  note: existing.note || incoming.note,
                };
                delete captains[existing.id].rawBoundShipText;
                if (keptBoundSilverId && !ships[keptBoundSilverId].assignedCaptainId) {
                  ships[keptBoundSilverId].assignedCaptainId = existing.id;
                }
                updatedCaptains += 1;
              }
            }
          }),
        );

        return {
          mode: 'merge-captains',
          addedCaptains,
          updatedCaptains,
          preservedShips,
        };
      }

      const backup = parsed.backup;
      transact((draft) => {
        draft.captains = clone(backup.captains);
        draft.ships = clone(backup.ships);
        draft.presets = clone(backup.presets);
        draft.audit = clone(backup.audit);
        draft.portUpdatedAt = backup.portUpdatedAt;
        draft.scenarios = clone(
          (backup.scenarios ?? {}) as Record<string, ScenarioSnapshot>,
        );
        draft.excludedShips = clone(backup.excludedShips ?? []);
      });
      return {
        mode: 'full-backup',
        addedCaptains: Object.keys(backup.captains).length,
        updatedCaptains: 0,
        preservedShips: Object.keys(backup.ships).length,
      };
    },

    resetToSeed: async () => {
      clearStoredRoster();
      await get().initFromSeed();
    },
  };

  return {
    ...initialData(),
    initialized: false,
    loading: false,
    error: null,
    activeScenarioId: 'live',
    historyPast: [],
    historyFuture: [],
    ...actions,
  };
});
