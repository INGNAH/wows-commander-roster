import { SHIP_CLASSES } from '@shared/constants';
import type { Captain, RespecAction, RespecDiffReport, RosterShip, ScenarioSnapshot, SkillDataset } from '../types/domain';

export function computeRespecDiff(liveCaptains: Record<string, Captain>, liveShips: Record<string, RosterShip>, scenario: ScenarioSnapshot, _skillsData: SkillDataset): RespecDiffReport {
  const respecBuildActions: RespecAction[] = [], rebindSilverActions: RespecAction[] = [], reassignShipActions: RespecAction[] = [];
  const capIds = new Set([...Object.keys(liveCaptains), ...Object.keys(scenario.captains)]);
  for (const id of capIds) {
    const before = liveCaptains[id], after = scenario.captains[id];
    if (!before || !after) continue;
    const nation = after.nations[0] ?? before.nations[0];
    for (const type of SHIP_CLASSES.map(c => c.id)) {
      const a = before.builds[type], b = after.builds[type];
      const aa = new Set(a.skillIds), bb = new Set(b.skillIds);
      const addedSkillIds = [...bb].filter(x => !aa.has(x)), removedSkillIds = [...aa].filter(x => !bb.has(x));
      if (a.label !== b.label || addedSkillIds.length || removedSkillIds.length) respecBuildActions.push({ id: `respec:${id}:${type}`, kind: 'respec_build', nation, captainId: id, captainName: after.name, shipClass: type, beforeLabel: a.label, afterLabel: b.label, addedSkillIds, removedSkillIds, summary: `${after.name} · ${type}：${a.label || '未命名'} → ${b.label || '未命名'}` });
    }
    if (before.boundSilverShipId !== after.boundSilverShipId) {
      const oldShip = before.boundSilverShipId ? liveShips[before.boundSilverShipId] : undefined;
      const newShip = after.boundSilverShipId ? scenario.ships[after.boundSilverShipId] : undefined;
      const verb = !before.boundSilverShipId ? '新绑定' : !after.boundSilverShipId ? '解绑' : '换绑';
      rebindSilverActions.push({ id: `bind:${id}`, kind: 'rebind_silver', nation, captainId: id, captainName: after.name, beforeShipName: oldShip?.name ?? '未绑定', afterShipName: newShip?.name ?? '未绑定', summary: `${after.name}：${verb} ${oldShip?.name ?? '无'} → ${newShip?.name ?? '无'}` });
    }
  }
  const shipIds = new Set([...Object.keys(liveShips), ...Object.keys(scenario.ships)]);
  for (const id of shipIds) {
    const before = liveShips[id], after = scenario.ships[id];
    if (!before || !after || before.assignedCaptainId === after.assignedCaptainId) continue;
    const target = after.assignedCaptainId ? scenario.captains[after.assignedCaptainId] : undefined;
    const prior = before.assignedCaptainId ? liveCaptains[before.assignedCaptainId] : undefined;
    const captain = target ?? prior;
    if (!captain) continue;
    reassignShipActions.push({ id: `ship:${id}`, kind: 'reassign_ship', nation: after.nation, captainId: captain.id, captainName: captain.name, shipId: id, shipName: after.name, fromCaptainName: prior?.name ?? '未分配', toCaptainName: target?.name ?? '未分配', summary: `${after.name}：${prior?.name ?? '未分配'} → ${target?.name ?? '未分配'}` });
  }
  const allActions = [...respecBuildActions, ...rebindSilverActions, ...reassignShipActions];
  return { scenarioId: scenario.id, scenarioName: scenario.name, respecBuildActions, rebindSilverActions, reassignShipActions, allActions, affectedCaptainCount: new Set(allActions.map(a => a.captainId)).size, affectedShipCount: new Set(allActions.flatMap(a => a.shipId ? [a.shipId] : a.kind === 'rebind_silver' ? [a.beforeShipName, a.afterShipName].filter(Boolean) as string[] : [])).size };
}

export function formatRespecChecklistMarkdown(report: RespecDiffReport, completedActionIds: string[], skillsData: SkillDataset): string {
  const done = new Set(completedActionIds);
  const names = (ids?: string[]) => (ids ?? []).map(id => `「${skillsData.skillsById[id]?.nameZh ?? id}」`).join('、') || '无';
  const section = (title: string, actions: RespecAction[]) => `## ${title}\n\n${actions.length ? actions.map(a => {
    let detail = a.summary;
    if (a.kind === 'respec_build') detail += `\n  - 新增技能：${names(a.addedSkillIds)}\n  - 移除技能：${names(a.removedSkillIds)}`;
    return `- [${done.has(a.id) ? 'x' : ' '}] ${detail}`;
  }).join('\n') : '- 无需操作'}`;
  return `# ${report.scenarioName}｜洗点执行清单\n\n影响舰长：${report.affectedCaptainCount} 名；影响战舰：${report.affectedShipCount} 艘\n\n${section('一、舰长洗点与流派调整', report.respecBuildActions)}\n\n${section('二、银币船绑定调整', report.rebindSilverActions)}\n\n${section('三、战舰重新分配', report.reassignShipActions)}\n`;
}
