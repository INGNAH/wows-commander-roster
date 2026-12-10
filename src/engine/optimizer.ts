import type { Captain, OptimizerConfig, OptimizerResult, RosterShip, SpecialCaptainsDataset } from '../types/domain';

const rankOrder = { legendary: 0, seasoned: 1, collab: 3, normal: 4 } as const;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function buildDefaultPriorityOrder(captains: Record<string, Captain> | Captain[], nation: Captain['nations'][number]): string[] {
  return Object.values(captains).filter((c) => c.nations.includes(nation)).sort((a, b) =>
    Number(!!b.pinned) - Number(!!a.pinned) || rankOrder[a.rank] - rankOrder[b.rank] ||
    (b.level ?? -1) - (a.level ?? -1) || (a.rank === 'collab' ? -1 : 0) ||
    b.priorityWeight - a.priorityWeight || a.id.localeCompare(b.id),
  ).map((c) => c.id);
}

export function runCaptainOptimizer(captainsInput: Record<string, Captain>, shipsInput: Record<string, RosterShip>, config: OptimizerConfig, specialsData?: SpecialCaptainsDataset): OptimizerResult {
  const captains = copy(captainsInput), ships = copy(shipsInput);
  const original = shipsInput;
  const eligible = Object.values(captains).filter(c => (config.scope === 'all' || c.nations.includes(config.scope)) && !config.excludedCaptainIds.includes(c.id) && (c.level === null ? config.minCaptainLevel <= 0 : c.level >= config.minCaptainLevel));
  const pidx = new Map(config.priorityCaptainIds.map((id, i) => [id, i]));
  const priority = (c: Captain) => pidx.get(c.id) ?? (config.priorityCaptainIds.length + 1000 - c.priorityWeight);
  const specialProfiles = specialsData?.profiles ?? [];
  const beforeActive = new Set(Object.values(original).map(s => s.assignedCaptainId).filter((v): v is string => !!v)).size;
  const lockedCaptain = new Set<string>();
  if (config.respectLocks) for (const s of Object.values(ships)) if (s.lockedAssignment && s.assignedCaptainId) lockedCaptain.add(s.assignedCaptainId);
  const fixedSilver = new Map<string, string>();
  for (const s of Object.values(ships)) if (s.category === 'silver' && (config.respectLocks && s.lockedAssignment || s.assignedCaptainId && config.minimizeChanges)) fixedSilver.set(s.assignedCaptainId!, s.id);
  const occupiedSilver = new Map(fixedSilver);
  const assignmentsBefore = new Map(Object.values(original).map(s => [s.id, s.assignedCaptainId]));
  const canUse = (c: Captain, ship: RosterShip) => {
    if (!c.nations.includes(ship.nation)) return false;
    if (ship.category === 'silver') {
      const bound = occupiedSilver.get(c.id);
      return !bound || bound === ship.id;
    }
    return true;
  };
  const clusters = new Map<string, RosterShip[]>();
  const candidates = Object.values(ships).filter(s => (config.scope === 'all' || s.nation === config.scope) && !(config.respectLocks && s.lockedAssignment) && !(config.strategy === 'fill_unassigned' && s.assignedCaptainId));
  for (const s of candidates) {
    const key = `${s.nation}|${s.type}|${s.desiredBuildTag?.trim() || '常规'}`;
    clusters.set(key, [...(clusters.get(key) ?? []), s]);
  }
  const clusterRows = [...clusters.entries()].sort(([, a], [, b]) => {
    const score = (ships: RosterShip[]) => ships.reduce((n, s) => n + (s.tier >= 9 ? 3 : 1) + (s.category === 'silver' ? 2 : 0), 0);
    return score(b) - score(a) || a[0].id.localeCompare(b[0].id);
  });
  const tagByCaptainClass = new Map<string, string>();
  for (const s of Object.values(ships)) if (s.assignedCaptainId && (config.respectLocks && s.lockedAssignment || config.strategy === 'fill_unassigned')) tagByCaptainClass.set(`${s.assignedCaptainId}|${s.type}`, s.desiredBuildTag?.trim() || '常规');
  const assignedCaptainsByCluster = new Map<string, string>();
  const chooseCaptain = (ship: RosterShip, tag: string, clusterKey: string): Captain | undefined => {
    const allowed = eligible.filter(c => canUse(c, ship));
    const clusterAssigned = assignedCaptainsByCluster.get(clusterKey);
    const matching = (c: Captain) => (c.builds[ship.type].label || '').trim() === tag;
    const special = (c: Captain) => {
      const profile = specialProfiles.find(p => p.id === c.specialProfileId || p.displayName === c.name);
      return !!profile?.improvedSkills.some(sk => sk.shipClasses.includes(ship.type));
    };
    return allowed.sort((a, b) => {
      if (config.strategy === 'consolidate') return Number(b.id === clusterAssigned) - Number(a.id === clusterAssigned) || Number(b.pinned) - Number(a.pinned) || priority(a) - priority(b) || a.id.localeCompare(b.id);
      if (config.strategy === 'specialize') return Number(matching(b)) - Number(matching(a)) || Number(special(b)) - Number(special(a)) || priority(a) - priority(b) || a.id.localeCompare(b.id);
      return priority(a) - priority(b) || a.id.localeCompare(b.id);
    })[0];
  };
  for (const [clusterKey, group] of clusterRows) {
    const [, type, tag] = clusterKey.split('|') as [RosterShip['nation'], RosterShip['type'], string];
    const orderedShips = [...group].sort((a,b) => Number(b.category === 'silver') - Number(a.category === 'silver') || b.tier - a.tier || a.id.localeCompare(b.id));
    for (const ship of orderedShips) {
      // A previously assigned eligible captain is preferred when minimizing changes, subject to class-tag and silver constraints.
      let chosen = config.minimizeChanges && ship.assignedCaptainId ? eligible.find(c => c.id === ship.assignedCaptainId && canUse(c, ship) && (!tagByCaptainClass.has(`${c.id}|${type}`) || tagByCaptainClass.get(`${c.id}|${type}`) === tag)) : undefined;
      chosen ??= chooseCaptain(ship, tag, clusterKey);
      if (!chosen) continue;
      const priorTag = tagByCaptainClass.get(`${chosen.id}|${type}`);
      if (priorTag && priorTag !== tag) {
        // Keep the first cluster on a captain; assign this cluster to another eligible captain.
        const alternative = eligible.filter(c => c.id !== chosen!.id && canUse(c, ship) && !tagByCaptainClass.has(`${c.id}|${type}`)).sort((a,b) => priority(a)-priority(b) || a.id.localeCompare(b.id))[0];
        if (!alternative) continue;
        chosen = alternative;
      }
      ship.assignedCaptainId = chosen.id;
      if (ship.category === 'silver') occupiedSilver.set(chosen.id, ship.id);
      tagByCaptainClass.set(`${chosen.id}|${type}`, tag);
      assignedCaptainsByCluster.set(clusterKey, chosen.id);
      const build = captains[chosen.id].builds[type];
      if (!build.label || build.label !== tag) build.label = tag;
    }
  }
  const finalShips = Object.values(ships);
  const newly = finalShips.filter(s => !assignmentsBefore.get(s.id) && s.assignedCaptainId).length;
  const reassigned = finalShips.filter(s => assignmentsBefore.get(s.id) && s.assignedCaptainId !== assignmentsBefore.get(s.id)).length;
  const activeAfter = new Set(finalShips.map(s => s.assignedCaptainId).filter((v): v is string => !!v)).size;
  const remaining = candidates.filter(s => !s.assignedCaptainId).length;
  const warnings = remaining ? [`仍有 ${remaining} 艘战舰未能分配：可用舰长数量不足、舰长不属于对应系别，或银币船唯一绑定/同舰种流派约束阻止了分配。`] : [];
  return { captains, ships, stats: { assignedCount: finalShips.filter(s => !!s.assignedCaptainId).length, newlyAssignedCount: newly, reassignedCount: reassigned, activeCaptainsBefore: beforeActive, activeCaptainsAfter: activeAfter, unassignedRemaining: remaining }, warnings };
}
