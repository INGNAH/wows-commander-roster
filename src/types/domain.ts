import type { ShipCategory, ShipClass, ShipNation } from '@shared/types';

export type CaptainRank = 'legendary' | 'seasoned' | 'collab' | 'normal';

export type ShipFrequency = '' | '高频' | '常规' | '收藏';

export type AppView = 'overview' | 'workbench' | 'simulator' | 'planner';

export interface ClassBuild {
  /** Concise playstyle label compatible with Excel (e.g. "普通bb", "米诺陶", "ap增伤dd") */
  label: string;
  /** Personal custom notes for this commander's build, displayed across Workbench & Planner */
  note?: string;
  /** Selected skill node IDs from skills.zh-sg.json */
  skillIds: string[];
  /** Optional preset template ID */
  presetId?: string;
  updatedAt?: string;
}

export interface Captain {
  /** Stable unique ID; prevents collisions on duplicate names like ✦ 刘备 */
  id: string;
  /** Display name (normalized, e.g. "★ Pascual Cervera y Topete") */
  name: string;
  /** Original raw name in Excel if normalized (e.g. "★ Pascual ") */
  excelName?: string;
  /** Nation(s) this captain belongs to. Dual-nation captains (e.g. ✦ 嫦娥) list both and stay synced. */
  nations: ShipNation[];
  /** Skill points 0..21; null means not yet filled in source sheet */
  level: number | null;
  rank: CaptainRank;
  /** Single source of truth for the unique in-port tech-tree ship bound to this captain */
  boundSilverShipId: string | null;
  /** Fallback text when original bound ship is outside the VII–XI roster (e.g. T1–T9 silver) */
  rawBoundShipText?: string;
  /** Independent skill builds for all 5 ship classes */
  builds: Record<ShipClass, ClassBuild>;
  /** Higher weight = higher preference during auto-assignment */
  priorityWeight: number;
  /** User pinned "prefer using this captain" flag */
  pinned?: boolean;
  /** Personal visual highlight badge for favorite/aesthetic captains */
  favorite?: boolean;
  /** Optional key referencing special-captains.json (legendary talents / improved skills) */
  specialProfileId?: string;
  /** Notes (including original stationing info from Excel) */
  note: string;
}

export interface RosterShip {
  id: string;
  /** Reserved for future unification with PORTALIS Daily Sortie WG shipId */
  wgShipId?: number;
  nation: ShipNation;
  /** Official Asia zh_sg client ship name */
  name: string;
  /** 7..11 (11 = Supership ★) */
  tier: number;
  type: ShipClass;
  category: ShipCategory;
  assignedCaptainId: string | null;
  /** Target playstyle cluster tag used by the optimizer (e.g. "副炮战列", "传统生存") */
  desiredBuildTag?: string;
  /** Gameplay role */
  role: string;
  /** Notable upgrades / unique modules */
  upgradeNote: string;
  frequency: ShipFrequency;
  /** Prevents optimizer from modifying this assignment */
  lockedAssignment?: boolean;
  note: string;
}

export interface BuildPreset {
  id: string;
  name: string;
  shipClass: ShipClass;
  label: string;
  skillIds: string[];
  description?: string;
  builtin?: boolean;
}

export interface AuditUnmatchedRecord {
  id: string;
  nationLabel: string;
  nation?: ShipNation;
  oldName: string;
  oldTier: string;
  oldCategory: string;
  oldClass: string;
  oldCaptain: string;
  oldRole: string;
  oldNote: string;
  reason: string;
  resolved?: boolean;
}

export interface AuditUpdatedRecord {
  id: string;
  nationLabel: string;
  nation?: ShipNation;
  oldName: string;
  oldTier: string;
  oldCategory: string;
  oldClass: string;
  oldCaptain: string;
  clientName: string;
  newTierCategory: string;
  changedFields: string;
}

export interface PortAuditData {
  sourceTimestamp: string;
  summaryLines: string[];
  unmatchedRecords: AuditUnmatchedRecord[];
  updatedRecords: AuditUpdatedRecord[];
}

export interface PortSeedData {
  schemaVersion: number;
  generatedAt: string;
  sourceFile: string;
  portUpdatedAt: string;
  captains: Record<string, Captain>;
  ships: Record<string, RosterShip>;
  presets: BuildPreset[];
  audit: PortAuditData;
}

export interface ScenarioSnapshot {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  captains: Record<string, Captain>;
  ships: Record<string, RosterShip>;
  completedActionIds: string[];
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export type ValidationCode =
  | 'SILVER_BIND_CONFLICT'
  | 'BOUND_MISMATCH'
  | 'MISSING_LEVEL'
  | 'MISSING_BUILD'
  | 'POINT_OVERFLOW'
  | 'INVALID_SKILL_TREE';

export interface ValidationIssue {
  id: string;
  code: ValidationCode;
  severity: ValidationSeverity;
  nation: ShipNation;
  captainId?: string;
  shipId?: string;
  shipClass?: ShipClass;
  message: string;
}

export type OptimizerStrategy = 'consolidate' | 'specialize' | 'fill_unassigned';

export interface OptimizerConfig {
  /** Target nation, or 'all' for whole port */
  scope: ShipNation | 'all';
  /** Ordered captain IDs per nation (highest priority first) */
  priorityCaptainIds: string[];
  /** Captain IDs excluded from auto-assignment */
  excludedCaptainIds: string[];
  strategy: OptimizerStrategy;
  /** Respect ship.lockedAssignment and existing bound silver ships */
  respectLocks: boolean;
  /** Keep existing assignments unless needed */
  minimizeChanges: boolean;
  /** Minimum captain level to auto-assign (0 = allow any including null level) */
  minCaptainLevel: number;
}

export interface OptimizerResult {
  captains: Record<string, Captain>;
  ships: Record<string, RosterShip>;
  stats: {
    assignedCount: number;
    newlyAssignedCount: number;
    reassignedCount: number;
    activeCaptainsBefore: number;
    activeCaptainsAfter: number;
    unassignedRemaining: number;
  };
  warnings: string[];
}

export type RespecActionKind = 'respec_build' | 'rebind_silver' | 'reassign_ship';

export interface RespecAction {
  id: string;
  kind: RespecActionKind;
  nation: ShipNation;
  captainId: string;
  captainName: string;
  shipId?: string;
  shipName?: string;
  shipClass?: ShipClass;
  beforeLabel?: string;
  afterLabel?: string;
  addedSkillIds?: string[];
  removedSkillIds?: string[];
  beforeShipName?: string;
  afterShipName?: string;
  fromCaptainName?: string;
  toCaptainName?: string;
  summary: string;
}

export interface RespecDiffReport {
  scenarioId: string;
  scenarioName: string;
  respecBuildActions: RespecAction[];
  rebindSilverActions: RespecAction[];
  reassignShipActions: RespecAction[];
  allActions: RespecAction[];
  affectedCaptainCount: number;
  affectedShipCount: number;
}

export interface SkillNode {
  /** Unique node ID within skill dataset, e.g. "Battleship:IDS_SKILL_DETECTION_VISIBILITY_RANGE" */
  id: string;
  /** Official WoWs global.mo translation key */
  moKey: string;
  shipClass: ShipClass;
  /** Tier row 1..4 (equals point cost) */
  row: 1 | 2 | 3 | 4;
  /** Column 1..6 left-to-right */
  col: 1 | 2 | 3 | 4 | 5 | 6;
  cost: 1 | 2 | 3 | 4;
  /** Official Asia zh_sg client skill name from global.mo */
  nameZh: string;
  /** Short Chinese alias for compact chips */
  shortZh: string;
  /** Official description extracted from global.mo if present */
  moDesc: string;
  /** Standard effect summary (schema-maintained, clearly versioned) */
  effectSummary: string;
  /** Semantic category tag for UI tinting */
  category: 'offense' | 'defense' | 'utility' | 'mobility' | 'air' | 'sonar';
}

export interface SkillDataset {
  schemaVersion: string;
  moSource: string;
  generatedAt: string;
  notes: string;
  skillsByClass: Record<ShipClass, SkillNode[]>;
  skillsById: Record<string, SkillNode>;
}

export interface CaptainTalentInfo {
  code: string;
  nameZh: string;
  triggerRegular: string;
  triggerOperations: string;
}

export interface ImprovedSkillBonus {
  moKey: string;
  shipClasses: ShipClass[];
  bonusSummary: string;
}

export interface SpecialCaptainProfile {
  id: string;
  moCode?: string;
  nation: ShipNation;
  rank: 'legendary' | 'seasoned';
  displayName: string;
  matchPatterns: string[];
  improvedSkills: ImprovedSkillBonus[];
  talents: CaptainTalentInfo[];
}

export interface SpecialCaptainsDataset {
  generatedAt: string;
  moSource: string;
  profiles: SpecialCaptainProfile[];
}

export interface ExcelMergePreview {
  addedShips: RosterShip[];
  updatedShips: Array<{ before: RosterShip; after: RosterShip; changedFields: string[] }>;
  removedShips: RosterShip[];
  addedCaptains: Captain[];
  updatedCaptains: Array<{ before: Captain; after: Captain; changedFields: string[] }>;
  parsedAudit?: PortAuditData;
}

export interface ShipCatalogEntry {
  wgShipId: number;
  shipIdStr?: string;
  nameZhSg: string;
  nation: ShipNation;
  tier: number;
  type: ShipClass;
  category: ShipCategory;
}

export interface ShipCatalogDataset {
  schemaVersion: number;
  generatedAt: string;
  moSource: string;
  source: string;
  count: number;
  ships: ShipCatalogEntry[];
}

export interface PortSyncRules {
  /** Minimum tier for premium ships (default 7) */
  minPremiumTier: number;
  /** Minimum tier for special ships (default 7) */
  minSpecialTier: number;
  /** Minimum tier for silver tech-tree ships (default 10) */
  minSilverTier: number;
}

export interface ExcludedShipRecord {
  /** Stable identifier: `wg:<wgShipId>` when wgShipId is known, else `sig:<nation>:<tier>:<type>:<normalizedName>` */
  key: string;
  wgShipId?: number;
  nation: ShipNation;
  name: string;
  tier: number;
  type: ShipClass;
  category: ShipCategory;
  excludedAt: string;
}

export interface PortSyncPreferences {
  applicationId: string;
  accessToken: string;
  accountId: string;
  nickname: string;
  expiresAt: number | null;
  rules: PortSyncRules;
  /** Extra WG ship IDs explicitly whitelisted regardless of tier rules */
  whitelistWgShipIds: number[];
  lastSyncedAt?: string;
}

export interface PortSyncAddedItem {
  catalogShip: ShipCatalogEntry;
  viaWhitelist: boolean;
  defaultSelected: boolean;
}

export interface PortSyncMatchedItem {
  existingShip: RosterShip;
  wgShip: ShipCatalogEntry;
  backfillsWgShipId: boolean;
  updatesName: boolean;
  belowCurrentRules: boolean;
}

export interface PortSyncDepartedItem {
  existingShip: RosterShip;
  reason: 'not_in_garage' | 'below_rules';
  defaultSelected: boolean;
}

export interface PortSyncExcludedMatchItem {
  excluded: ExcludedShipRecord;
  wgShip: ShipCatalogEntry;
}

export interface PortSyncPreview {
  fetchedAt: string;
  totalInGarageCount: number;
  matchedCount: number;
  backfillWgIdCount: number;
  added: PortSyncAddedItem[];
  matched: PortSyncMatchedItem[];
  departed: PortSyncDepartedItem[];
  belowRuleExisting: RosterShip[];
  excludedMatches: PortSyncExcludedMatchItem[];
  fallbackApiCount: number;
  /** Full list of WG garage ships resolved with zh_sg names (for searching within garage) */
  inGarageShips: ShipCatalogEntry[];
}

