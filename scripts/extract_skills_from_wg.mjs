#!/usr/bin/env node
/**
 * Extract 100% official 5-class commander skill trees from WG Asia Encyclopedia API
 * + official Asia zh_sg global.mo translations & legendary captain talents.
 *
 * Outputs:
 *   - src/data/skills.zh-sg.json        (116 nodes: BB 24, CA 24, DD 24, CV 24, SS 20)
 *   - src/data/skill-grid-schema.json   (synced grid coordinates & metadata)
 *   - src/data/special-captains.json    (22 legendary/seasoned profiles, 100% skill-matched)
 *
 * Security note: NEVER hardcode WG application_id in source code. Pass it via WG_APP_ID env var
 * or --app-id=<id> CLI flag.
 *
 * Usage:
 *   $env:WG_APP_ID="your_app_id"
 *   node scripts/extract_skills_from_wg.mjs --mo="path/to/global.mo"
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const OUT_SKILLS = path.join(ROOT, 'src', 'data', 'skills.zh-sg.json');
const OUT_SCHEMA = path.join(ROOT, 'src', 'data', 'skill-grid-schema.json');
const OUT_SPECIALS = path.join(ROOT, 'src', 'data', 'special-captains.json');
const DEFAULT_MO =
  'G:\\SteamLibrary\\steamapps\\common\\World of Warships\\bin\\13699633\\res\\texts\\zh_sg\\LC_MESSAGES\\global.mo';

const SHIP_CLASSES = ['Battleship', 'Cruiser', 'Destroyer', 'AirCarrier', 'Submarine'];

const EXPECTED_GRID_DIMS = {
  Battleship: { rows: 4, cols: 6, total: 24 },
  Cruiser: { rows: 4, cols: 6, total: 24 },
  Destroyer: { rows: 4, cols: 6, total: 24 },
  AirCarrier: { rows: 4, cols: 6, total: 24 },
  Submarine: { rows: 4, cols: 5, total: 20 },
};

/**
 * Concise Chinese short labels & semantic categories per moKey (used for preset summaries).
 */
const SKILL_META_BY_MOKEY = {
  IDS_SKILL_GM_SHELL_RELOAD: { shortZh: '切弹', category: 'offense' },
  IDS_SKILL_HE_FIRE_PROBABILITY: { shortZh: '破坏专家', category: 'offense' },
  IDS_SKILL_CONSUMABLES_RELOAD: { shortZh: '消耗品专员', category: 'utility' },
  IDS_SKILL_CONSUMABLES_CRASHCREW_REGENCREW_RELOAD: { shortZh: '紧急专员', category: 'defense' },
  IDS_SKILL_DETECTION_ALERT: { shortZh: '敌袭预警', category: 'utility' },
  IDS_SKILL_DEFENSE_CRIT_PROBABILITY: { shortZh: '预防维护', category: 'defense' },
  IDS_SKILL_GM_TURN: { shortZh: '转炮', category: 'offense' },
  IDS_SKILL_HE_PENETRATION: { shortZh: 'IFHE', category: 'offense' },
  IDS_SKILL_TRIGGER_SPEED_BB: { shortZh: '隐蔽加速', category: 'mobility' },
  IDS_SKILL_DETECTION_TORPEDO_RANGE: { shortZh: '警觉性', category: 'defense' },
  IDS_SKILL_DETECTION_AIMING: { shortZh: '优先目标', category: 'utility' },
  IDS_SKILL_AA_DAMAGE_CONSTANT_BUBBLES: { shortZh: '防空反潜', category: 'utility' },
  IDS_SKILL_AP_DAMAGE_BB: { shortZh: '超重AP', category: 'offense' },
  IDS_SKILL_ATBA_RANGE: { shortZh: '副炮射程', category: 'offense' },
  IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE: { shortZh: '肾上腺素', category: 'offense' },
  IDS_SKILL_DEFENCE_CRIT_FIRE_FLOODING: { shortZh: '基本存活性', category: 'defense' },
  IDS_SKILL_DEFENCE_UW: { shortZh: '维修整备', category: 'defense' },
  IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT: { shortZh: '集火训练', category: 'utility' },
  IDS_SKILL_TRIGGER_BURN_GM_RELOAD: { shortZh: '怒火满腔', category: 'offense' },
  IDS_SKILL_ATBA_ACCURACY: { shortZh: '手动副炮', category: 'offense' },
  IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_BB: { shortZh: '近距离作战', category: 'offense' },
  IDS_SKILL_CONSUMABLES_CRASHCREW_REGENCREW_UPGRADE: { shortZh: '大保健+1', category: 'defense' },
  IDS_SKILL_DETECTION_VISIBILITY_RANGE: { shortZh: '隐蔽专家', category: 'utility' },
  IDS_SKILL_DEFENCE_FIRE_PROBABILITY: { shortZh: '防火专家', category: 'defense' },

  IDS_SKILL_TORPEDO_SPEED: { shortZh: '鱼雷加速', category: 'offense' },
  IDS_SKILL_MANEUVERABILITY: { shortZh: '背水一战', category: 'mobility' },
  IDS_SKILL_TORPEDO_RELOAD: { shortZh: '鱼雷装填', category: 'offense' },
  IDS_SKILL_CONSUMABLES_DURATION: { shortZh: '消耗品强化', category: 'utility' },
  IDS_SKILL_CONSUMABLES_SPOTTER_UPGRADE: { shortZh: '空中之眼', category: 'utility' },
  IDS_SKILL_HE_SAP_DAMAGE: { shortZh: '重型HE/SAP', category: 'offense' },
  IDS_SKILL_TORPEDO_DAMAGE: { shortZh: '猛烈出击', category: 'offense' },
  IDS_SKILL_AP_DAMAGE_CA: { shortZh: '重型AP', category: 'offense' },
  IDS_SKILL_CONSUMABLES_ADDITIONAL: { shortZh: '监督者', category: 'utility' },
  IDS_SKILL_DEFENSE_HP: { shortZh: '加血', category: 'defense' },
  IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_CA: { shortZh: '顶尖炮手', category: 'offense' },
  IDS_SKILL_TRIGGER_SPEED_ACCURACY: { shortZh: '敌众我寡', category: 'mobility' },
  IDS_SKILL_DETECTION_DIRECTION: { shortZh: '无线电(RPF)', category: 'utility' },

  IDS_SKILL_TORPEDO_FLOODING_PROBABILITY: { shortZh: '进水专家', category: 'offense' },
  IDS_SKILL_AP_DAMAGE_DD: { shortZh: '特重AP', category: 'offense' },
  IDS_SKILL_GM_RELOAD_AA_DAMAGE_CONSTANT: { shortZh: '主炮专员', category: 'offense' },
  IDS_SKILL_GM_RANGE_AA_DAMAGE_BUBBLES: { shortZh: '射程炮', category: 'offense' },
  IDS_SKILL_TRIGGER_SPEED: { shortZh: '默默速行', category: 'mobility' },
  IDS_SKILL_TRIGGER_GM_RELOAD: { shortZh: '无畏斗士', category: 'offense' },
  IDS_SKILL_TRIGGER_SPREADING: { shortZh: '眼花缭乱', category: 'defense' },

  IDS_SKILL_PLANES_FORSAGE_RENEWAL: { shortZh: '最后一搏', category: 'air' },
  IDS_SKILL_PLANES_FORSAGE_DURATION: { shortZh: '引擎增压', category: 'air' },
  IDS_SKILL_PLANES_CONSUMABLES_SPEEDBOOSTER_RELOAD: { shortZh: '引擎技师', category: 'air' },
  IDS_SKILL_PLANES_RELOAD: { shortZh: '制空权', category: 'air' },
  IDS_SKILL_CONSUMABLES_FIGHTER_ADDITIONAL: { shortZh: '截击指挥', category: 'utility' },
  IDS_SKILL_PLANES_CONSUMABLES_CALLFIGHTERS_RANGE: { shortZh: '寻之击之', category: 'utility' },
  IDS_SKILL_PLANES_TORPEDO_ARMINGRANGE: { shortZh: '鱼雷轰炸机', category: 'offense' },
  IDS_SKILL_PLANES_TORPEDO_SPEED: { shortZh: '空投雷速', category: 'offense' },
  IDS_SKILL_PLANES_SPEED: { shortZh: '改进引擎', category: 'air' },
  IDS_SKILL_PLANES_CONSUMABLES_ACTIVE_MANEUVERING_UPGRADE: { shortZh: '战斗机动', category: 'defense' },
  IDS_SKILL_AA_DAMAGE_CONSTANT_BUBBLES_CV: { shortZh: '副武器专家', category: 'defense' },
  IDS_SKILL_PLANES_CONSUMABLES_CALLFIGHTERS_ADDITIONAL: { shortZh: '巡逻队长', category: 'utility' },
  IDS_SKILL_PLANES_AIMING_BOOST: { shortZh: '稳定瞄准', category: 'offense' },
  IDS_SKILL_PLANES_AP_DAMAGE: { shortZh: '增强穿甲', category: 'offense' },
  IDS_SKILL_HE_FIRE_PROBABILITY_CV: { shortZh: '起火专家', category: 'offense' },
  IDS_SKILL_PLANES_DEFENSE_DAMAGE_CONSTANT: { shortZh: '飞机装甲', category: 'defense' },
  IDS_SKILL_PLANES_HP: { shortZh: '飞机加血', category: 'defense' },
  IDS_SKILL_PLANES_CONSUMABLES_CALLFIGHTERS_UPGRADE: { shortZh: '截击机', category: 'utility' },
  IDS_SKILL_PLANES_DIVEBOMBER_SPEED: { shortZh: '轰炸控速', category: 'air' },
  IDS_SKILL_PLANES_TORPEDO_UW_REDUCED: { shortZh: '近发引信', category: 'offense' },
  IDS_SKILL_ATBA_UPGRADE: { shortZh: '防御火力', category: 'defense' },
  IDS_SKILL_PLANES_DEFENSE_DAMAGE_BUBBLES: { shortZh: '增强装甲', category: 'defense' },
  IDS_SKILL_DETECTION_VISIBILITY_CRASHCREW: { shortZh: '隐蔽威胁', category: 'utility' },
  IDS_SKILL_PLANES_CONSUMABLES_CALLFIGHTERS_PREPARATIONTIME: { shortZh: '迅速反应', category: 'utility' },

  IDS_SKILL_TRIGGER_PINGER_RELOAD_BUFF: { shortZh: '增强声呐', category: 'sonar' },
  IDS_SKILL_TRIGGER_CONS_RUDDER_TIME_COEFF: { shortZh: '舵手', category: 'mobility' },
  IDS_SKILL_SUBMARINE_BATTERY_CAPACITY: { shortZh: '蓄电池容量', category: 'utility' },
  IDS_SKILL_TRIGGER_SEEN_TORPEDO_RELOAD: { shortZh: '鱼雷手训练', category: 'offense' },
  IDS_SKILL_SUBMARINE_CONSUMABLES_DURATION: { shortZh: '消耗品强化', category: 'utility' },
  IDS_SKILL_TRIGGER_PINGER_SPEED_BUFF: { shortZh: '脉冲加速', category: 'sonar' },
  IDS_SKILL_SUBMARINE_HOLD_SECTORS: { shortZh: '声呐士官', category: 'sonar' },
  IDS_SKILL_SUBMARINE_CONSUMABLES_RELOAD: { shortZh: '消耗品专员', category: 'utility' },
  IDS_SKILL_SUBMARINE_DANGER_ALERT: { shortZh: '戒备', category: 'utility' },
  IDS_SKILL_ARMAMENT_RELOAD_SUBMARINE: { shortZh: '肾上腺素', category: 'offense' },
  IDS_SKILL_SUBMARINE_TORPEDO_PING_DAMAGE: { shortZh: '鱼雷瞄准大师', category: 'offense' },
  IDS_SKILL_TRIGGER_CONS_SONAR_TIME_COEFF: { shortZh: '声呐专家', category: 'sonar' },
  IDS_SKILL_SUBMARINE_BATTERY_BURN_DOWN: { shortZh: '蓄电池效率', category: 'utility' },
  IDS_SKILL_SUBMARINE_SPEED: { shortZh: '螺旋桨轴', category: 'mobility' },
};

/**
 * Explicit global.mo trigger description keys for skills whose IDS_SKILL_DESC_* is blank
 * or has a web-clean override in global.mo.
 */
const EXTRA_MO_DESC_KEYS = {
  IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT: [
    'IDS_SKILL_DESC_AA_PRIORITYSECTOR_DAMAGE_CONSTANT_OVERRIDE_FOR_WEB',
  ],
  IDS_SKILL_TRIGGER_SPEED_BB: ['IDS_SKILL_TRIGGER_ENTITYISINVISIBLETRIGGER'],
  IDS_SKILL_TRIGGER_SPEED: ['IDS_SKILL_TRIGGER_ENTITYISINVISIBLETRIGGER'],
  IDS_SKILL_TRIGGER_BURN_GM_RELOAD: ['IDS_SKILL_TRIGGER_ACTIVATIONONBURNFLOOD'],
  IDS_SKILL_ATBA_ACCURACY: ['IDS_SKILL_TRIGGER_ATBAHEAT_OVERRIDE_FOR_WEB'],
  IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_BB: ['IDS_SKILL_TRIGGER_VISIBLEENEMYWITHINGSTRIGGER'],
  IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_CA: ['IDS_SKILL_TRIGGER_ENEMYWITHINVISIBILITYTRIGGER'],
  IDS_SKILL_TRIGGER_SPEED_ACCURACY: [
    'IDS_SKILL_TRIGGER_ENEMIESNOTLESSTHANALLIESWITHINGMTRIGGER',
  ],
  IDS_SKILL_TRIGGER_GM_RELOAD: ['IDS_SKILL_TRIGGER_ENTITYISVISIBLETRIGGER'],
  IDS_SKILL_TRIGGER_SPREADING: ['IDS_SKILL_TRIGGER_ACTIVATIONONDETECTTRIGGER'],
  IDS_SKILL_DEFENCE_UW: [
    'IDS_SKILL_DESC_DEFENCE_UW',
    'IDS_SKILL_TRIGGER_POTENTIALDAMAGERATIO',
  ],
  IDS_SKILL_AA_DAMAGE_CONSTANT_BUBBLES: ['IDS_SKILL_TRIGGER_ACTIVEAIRDEFENSE'],
};

/**
 * Triggered numeric effects that WG encyclopedia/crewskills omits from its static `perks` array.
 */
const TRIGGER_EFFECT_SUPPLEMENTS = {
  'Battleship:IDS_SKILL_TRIGGER_SPEED_BB': '未被发现时：战舰最高航速 +10%',
  'Battleship:IDS_SKILL_TRIGGER_BURN_GM_RELOAD':
    '每处起火或进水：主炮组装填时间 -10%（后续火源/进水效果减半）',
  'Battleship:IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_BB':
    '副炮射程内存在可见敌舰时：主炮组装填时间 -10%；副炮组装填时间 -10%',
  'Battleship:IDS_SKILL_DEFENCE_UW': '累计承受 2,000,000 潜在伤害时维修小组使用次数 +1',
  'Battleship:IDS_SKILL_AA_DAMAGE_CONSTANT_BUBBLES': '防空炮运作时：战舰消耗品冷却时间 -40%',
  'Cruiser:IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_CA':
    '标准被侦察范围内存在可见敌舰时：主炮组装填时间 -8%',
  'Cruiser:IDS_SKILL_TRIGGER_SPEED_ACCURACY':
    '主炮射程内可见敌舰不少于友军时：战舰最高航速 +8%；主炮组最大误差 -10%',
  'Cruiser:IDS_SKILL_AA_DAMAGE_CONSTANT_BUBBLES': '防空炮运作时：战舰消耗品冷却时间 -50%',
  'Destroyer:IDS_SKILL_TRIGGER_SPEED': '未被发现时：战舰最高航速 +8%',
  'Destroyer:IDS_SKILL_TRIGGER_GM_RELOAD': '被敌人发现时：主炮组装填时间 -10%',
  'Destroyer:IDS_SKILL_TRIGGER_SPREADING':
    '被发现后 15 秒内：敌舰向您射击的最大散布误差 +20%；战舰航速 +8%',
  'Submarine:IDS_SKILL_TRIGGER_PINGER_RELOAD_BUFF': '被敌人发现时：声呐冷却时间 -25%',
  'Submarine:IDS_SKILL_TRIGGER_CONS_RUDDER_TIME_COEFF':
    '启用水听器后 15 秒内：方向舵与水平舵换档时间 -20%',
  'Submarine:IDS_SKILL_TRIGGER_SEEN_TORPEDO_RELOAD': '被敌人发现时：鱼雷发射管装填时间 -15%',
  'Submarine:IDS_SKILL_TRIGGER_PINGER_SPEED_BUFF': '剩余下潜能力低于 33% 时：声呐脉冲速度 +20%',
  'Submarine:IDS_SKILL_TRIGGER_CONS_SONAR_TIME_COEFF':
    '启用水听器后 30 秒内高亮区域：脉冲持续时间 +20%',
  'Submarine:IDS_SKILL_SUBMARINE_BATTERY_BURN_DOWN':
    '剩余下潜能力低于 50% 且位于水面时：下潜能力恢复速率 +20%',
  'Submarine:IDS_SKILL_SUBMARINE_SPEED': '剩余下潜能力低于 50% 时：水面与潜望深度航速 +18%',
};

/**
 * All 22 legendary & seasoned special captain profiles calibrated strictly against the official
 * 5-class WG skill trees (including Destroyer Gun Feeder & Submarine-specific skill moKeys).
 */
const SPECIAL_PROFILES_SPEC = [
  {
    id: 'halsey',
    moCode: 'PAW102',
    nation: 'usa',
    rank: 'legendary',
    displayName: '★ 威廉·哈尔西',
    matchPatterns: ['哈尔西', 'Halsey'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_GM_SHELL_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '切弹时间缩短强化至 -60%',
      },
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '主炮回转速度强化提升',
      },
    ],
  },
  {
    id: 'john_doe',
    nation: 'usa',
    rank: 'seasoned',
    displayName: '☆ 多伊兄弟',
    matchPatterns: ['多伊', 'Doe'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_GM_SHELL_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '切弹时间缩短强化至 -60%',
      },
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '主炮回转速度强化提升',
      },
    ],
  },
  {
    id: 'yamamoto',
    moCode: 'PJW018',
    nation: 'japan',
    rank: 'legendary',
    displayName: '★ 山本五十六',
    matchPatterns: ['山本五十六', 'Yamamoto'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '主炮回转速度强化提升',
      },
      {
        moKey: 'IDS_SKILL_DEFENSE_CRIT_PROBABILITY',
        shipClasses: ['Battleship', 'Destroyer', 'Submarine'],
        bonusSummary: '配件瘫痪风险降低强化至 -45%',
      },
    ],
  },
  {
    id: 'suzuki',
    nation: 'japan',
    rank: 'seasoned',
    displayName: '☆ 铃木兄弟',
    matchPatterns: ['铃木', 'Suzuki'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_DEFENSE_HP',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '每级额外生命值强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_HP',
        shipClasses: ['AirCarrier'],
        bonusSummary: '每级额外飞机生命值强化提升',
      },
      {
        moKey: 'IDS_SKILL_DEFENSE_CRIT_PROBABILITY',
        shipClasses: ['Battleship', 'Destroyer', 'Submarine'],
        bonusSummary: '配件瘫痪风险降低强化至 -45%',
      },
    ],
  },
  {
    id: 'kuznetsov',
    moCode: 'PRW406',
    nation: 'ussr',
    rank: 'legendary',
    displayName: '★ 尼古拉·库兹涅佐夫',
    matchPatterns: ['库兹涅佐夫', 'Kuznetsov'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_CONSUMABLES_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '消耗品装填缩短强化至 -10%',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_RELOAD',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品准备及冷却缩短强化提升',
      },
    ],
  },
  {
    id: 'znamensky',
    nation: 'ussr',
    rank: 'seasoned',
    displayName: '☆ 兹纳缅斯基兄弟',
    matchPatterns: ['兹纳缅斯基', 'Znamensky'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '主炮回转速度强化提升',
      },
      {
        moKey: 'IDS_SKILL_DEFENSE_CRIT_PROBABILITY',
        shipClasses: ['Battleship', 'Destroyer', 'Submarine'],
        bonusSummary: '配件瘫痪风险降低强化至 -45%',
      },
      {
        moKey: 'IDS_SKILL_DETECTION_TORPEDO_RANGE',
        shipClasses: ['Battleship'],
        bonusSummary: '警觉性鱼雷捕获强化提升',
      },
    ],
  },
  {
    id: 'lutjens',
    moCode: 'PGW103',
    nation: 'germany',
    rank: 'legendary',
    displayName: '★ 君特·吕特晏斯',
    matchPatterns: ['吕特晏斯', 'Lütjens', 'Lutjens'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_DEFENSE_CRIT_PROBABILITY',
        shipClasses: ['Battleship', 'Destroyer', 'Submarine'],
        bonusSummary: '预防性维护强化至 -45%',
      },
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '齿轮润滑转炮强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_SPEED',
        shipClasses: ['AirCarrier'],
        bonusSummary: '改进型引擎飞机速度强化至 +7.5%',
      },
    ],
  },
  {
    id: 'hipper',
    nation: 'germany',
    rank: 'seasoned',
    displayName: '☆ 弗朗茨·冯·希佩尔',
    matchPatterns: ['希佩尔', 'Hipper'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_DETECTION_TORPEDO_RANGE',
        shipClasses: ['Battleship'],
        bonusSummary: '警觉性强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_DEFENSE_DAMAGE_BUBBLES',
        shipClasses: ['AirCarrier'],
        bonusSummary: '增强型飞机装甲强化提升',
      },
    ],
  },
  {
    id: 'cunningham',
    moCode: 'PBW100',
    nation: 'uk',
    rank: 'legendary',
    displayName: '★ Andrew Cunningham',
    matchPatterns: ['Cunningham', '康宁汉姆'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_CONSUMABLES_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '消耗品专员冷却强化提升',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_RELOAD',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品专员冷却强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_DEFENSE_DAMAGE_CONSTANT',
        shipClasses: ['AirCarrier'],
        bonusSummary: '飞机装甲持续防空减伤强化',
      },
    ],
  },
  {
    id: 'dunkirk',
    nation: 'uk',
    rank: 'seasoned',
    displayName: '☆ Dunkirk 兄弟',
    matchPatterns: ['Dunkirk', '敦刻尔克'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_CONSUMABLES_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '消耗品专员强化提升',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_RELOAD',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品专员冷却强化提升',
      },
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '齿轮润滑强化提升',
      },
    ],
  },
  {
    id: 'auboyneau',
    moCode: 'PFW405',
    nation: 'france',
    rank: 'legendary',
    displayName: '★ Philippe Auboyneau',
    matchPatterns: ['Auboyneau', '奥博诺'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_DEFENSE_HP',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '生存专家每级生命值强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_HP',
        shipClasses: ['AirCarrier'],
        bonusSummary: '每级额外飞机生命值强化提升',
      },
    ],
  },
  {
    id: 'honore',
    nation: 'france',
    rank: 'seasoned',
    displayName: '☆ Honoré 兄弟',
    matchPatterns: ['Honoré', 'Honore'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '肾上腺素飙升强化至每 1% 血量 -0.25%',
      },
      {
        moKey: 'IDS_SKILL_ARMAMENT_RELOAD_SUBMARINE',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇肾上腺素飙升强化提升',
      },
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '齿轮润滑强化提升',
      },
    ],
  },
  {
    id: 'sansonetti',
    moCode: 'PIW101',
    nation: 'italy',
    rank: 'legendary',
    displayName: '★ Luigi Sansonetti',
    matchPatterns: ['Sansonetti', '桑索内蒂'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_GM_SHELL_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '火炮装填手切弹强化至 -60%',
      },
      {
        moKey: 'IDS_SKILL_TORPEDO_SPEED',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '鱼雷加速强化至 +7%',
      },
    ],
  },
  {
    id: 'bergamini',
    nation: 'italy',
    rank: 'seasoned',
    displayName: '☆ Carlo Bergamini',
    matchPatterns: ['Bergamini'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_DEFENCE_CRIT_FIRE_FLOODING',
        shipClasses: ['Battleship'],
        bonusSummary: '基本存活性修复加速强化',
      },
    ],
  },
  {
    id: 'sa_zhenbing',
    moCode: 'PZW426',
    nation: 'pan_asia',
    rank: 'legendary',
    displayName: '★ 萨镇冰',
    matchPatterns: ['萨镇冰'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_DETECTION_TORPEDO_RANGE',
        shipClasses: ['Battleship'],
        bonusSummary: '警觉性强化提升',
      },
      {
        moKey: 'IDS_SKILL_CONSUMABLES_DURATION',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '消耗品强化持续时间提升',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_DURATION',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品强化持续时间提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_DEFENSE_DAMAGE_BUBBLES',
        shipClasses: ['AirCarrier'],
        bonusSummary: '增强型飞机装甲强化提升',
      },
    ],
  },
  {
    id: 'rong',
    nation: 'pan_asia',
    rank: 'seasoned',
    displayName: '☆ Dà / Quán Róng',
    matchPatterns: ['Róng', 'Rong'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_HE_FIRE_PROBABILITY',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '破坏专家起火率强化至 +1.5%',
      },
      {
        moKey: 'IDS_SKILL_DEFENSE_HP',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '生存专家强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_HP',
        shipClasses: ['AirCarrier'],
        bonusSummary: '每级额外飞机生命值强化提升',
      },
    ],
  },
  {
    id: 'swirski',
    moCode: 'PWW010',
    nation: 'europe',
    rank: 'legendary',
    displayName: '★ Jerzy Świrski',
    matchPatterns: ['Świrski', 'Swirski'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '肾上腺素飙升强化至每 1% 血量 -0.25%',
      },
      {
        moKey: 'IDS_SKILL_ARMAMENT_RELOAD_SUBMARINE',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇肾上腺素飙升强化提升',
      },
      {
        moKey: 'IDS_SKILL_TORPEDO_SPEED',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '鱼雷加速强化提升',
      },
    ],
  },
  {
    id: 'lisboa',
    moCode: 'PVW100',
    nation: 'pan_america',
    rank: 'legendary',
    displayName: '★ Joaquim Marques Lisboa',
    matchPatterns: ['Lisboa', '里斯本'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_TRIGGER_SPEED_BB',
        shipClasses: ['Battleship'],
        bonusSummary: '隐蔽加速航速强化至 +12.5%',
      },
      {
        moKey: 'IDS_SKILL_DETECTION_TORPEDO_RANGE',
        shipClasses: ['Battleship'],
        bonusSummary: '警觉性鱼雷捕获强化提升',
      },
      {
        moKey: 'IDS_SKILL_CONSUMABLES_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '消耗品专员强化提升',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_RELOAD',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品专员冷却强化提升',
      },
    ],
  },
  {
    id: 'helfrich',
    moCode: 'PHW100',
    nation: 'netherlands',
    rank: 'legendary',
    displayName: '★ Conrad Helfrich',
    matchPatterns: ['Helfrich', '赫尔弗里希'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_HE_FIRE_PROBABILITY',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '破坏专家强化提升',
      },
      {
        moKey: 'IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT',
        shipClasses: ['Battleship', 'Cruiser'],
        bonusSummary: '集火训练防空与空袭强化',
      },
    ],
  },
  {
    id: 'de_ruyter',
    nation: 'netherlands',
    rank: 'seasoned',
    displayName: '☆ Michiel de Ruyter',
    matchPatterns: ['de Ruyter', '德·鲁伊特'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_HE_FIRE_PROBABILITY',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '破坏专家强化提升',
      },
      {
        moKey: 'IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT',
        shipClasses: ['Battleship', 'Cruiser'],
        bonusSummary: '集火训练强化提升',
      },
    ],
  },
  {
    id: 'collins',
    moCode: 'PUW100',
    nation: 'commonwealth',
    rank: 'legendary',
    displayName: '★ John Augustine Collins',
    matchPatterns: ['Collins', '柯林斯'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_CONSUMABLES_DURATION',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '消耗品强化持续时间提升',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_DURATION',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品强化持续时间提升',
      },
      {
        moKey: 'IDS_SKILL_DEFENSE_HP',
        shipClasses: ['Cruiser', 'Destroyer'],
        bonusSummary: '生存专家每级生命值强化提升',
      },
      {
        moKey: 'IDS_SKILL_PLANES_HP',
        shipClasses: ['AirCarrier'],
        bonusSummary: '每级额外飞机生命值强化提升',
      },
    ],
  },
  {
    id: 'cervera',
    moCode: 'PSW100',
    nation: 'spain',
    rank: 'legendary',
    displayName: '★ Pascual Cervera y Topete',
    matchPatterns: ['Pascual', 'Cervera', '塞韦拉'],
    improvedSkills: [
      {
        moKey: 'IDS_SKILL_GM_TURN',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '齿轮润滑主炮回转强化提升',
      },
      {
        moKey: 'IDS_SKILL_CONSUMABLES_RELOAD',
        shipClasses: ['Battleship', 'Cruiser', 'Destroyer'],
        bonusSummary: '消耗品专员强化提升',
      },
      {
        moKey: 'IDS_SKILL_SUBMARINE_CONSUMABLES_RELOAD',
        shipClasses: ['Submarine'],
        bonusSummary: '潜艇消耗品专员冷却强化提升',
      },
    ],
  },
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--app-id=')) {
      args.appId = token.slice('--app-id='.length);
    } else if (token === '--app-id' && argv[i + 1]) {
      args.appId = argv[++i];
    } else if (token.startsWith('--mo=')) {
      args.mo = token.slice('--mo='.length);
    } else if (token === '--mo' && argv[i + 1]) {
      args.mo = argv[++i];
    }
  }
  return args;
}

function parseMo(filePath) {
  const data = fs.readFileSync(filePath);
  if (data.length < 20) {
    throw new Error(`Invalid .mo file (too small): ${filePath}`);
  }
  const magicLe = data.readUInt32LE(0);
  const magicBe = data.readUInt32BE(0);
  let littleEndian;
  if (magicLe === 0x950412de) littleEndian = true;
  else if (magicBe === 0x950412de) littleEndian = false;
  else throw new Error(`Invalid .mo magic header in ${filePath}`);

  const readU32 = (off) => (littleEndian ? data.readUInt32LE(off) : data.readUInt32BE(off));
  const count = readU32(8);
  const origOff = readU32(12);
  const transOff = readU32(16);

  const map = new Map();
  for (let i = 0; i < count; i += 1) {
    const ol = readU32(origOff + i * 8);
    const oo = readU32(origOff + i * 8 + 4);
    const tl = readU32(transOff + i * 8);
    const to = readU32(transOff + i * 8 + 4);
    const key = data.subarray(oo, oo + ol).toString('utf8');
    const val = data.subarray(to, to + tl).toString('utf8');
    map.set(key, val);
  }
  return map;
}

function cleanText(raw) {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim();
}

function resolveMoDesc(mo, moKey) {
  const explicitKeys = EXTRA_MO_DESC_KEYS[moKey];
  if (explicitKeys) {
    const parts = explicitKeys
      .map((k) => cleanText(mo.get(k) ?? ''))
      .filter(Boolean);
    if (parts.length > 0) {
      return [...new Set(parts)].join('\n');
    }
  }

  const descKey = moKey.replace(/^IDS_SKILL_/, 'IDS_SKILL_DESC_');
  const overrideKey = `${descKey}_OVERRIDE_FOR_WEB`;
  const triggerKey = `${moKey}_TRIGGER_DESC`;

  const candidates = [overrideKey, descKey, triggerKey];
  for (const k of candidates) {
    const val = cleanText(mo.get(k) ?? '');
    if (val) return val;
  }
  return '';
}

function formatPerksSummary(shipClass, moKey, perks, moDesc) {
  const perkTexts = (perks ?? [])
    .map((p) => cleanText(p?.description ?? '').replace(/。:/g, ':'))
    .filter(Boolean);
  const triggerExtra = TRIGGER_EFFECT_SUPPLEMENTS[`${shipClass}:${moKey}`];

  const parts = [];
  if (perkTexts.length > 0) parts.push(...perkTexts);
  if (triggerExtra) parts.push(triggerExtra);

  if (parts.length > 0) {
    return parts.join('；');
  }
  if (moDesc) {
    return moDesc.replace(/\n+/g, ' ');
  }
  return '';
}

function extractTalents(mo, moCode) {
  const escaped = moCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^IDS_TALENT_${escaped}_\\d+(_\\d+)*$`);
  const keys = [...mo.keys()].filter((k) => regex.test(k)).sort();
  return keys.map((tk) => ({
    code: tk.replace(/^IDS_TALENT_/, ''),
    nameZh: cleanText(mo.get(tk) ?? ''),
    triggerRegular: cleanText(mo.get(`${tk}_DESCRIPTION_BATTLE_GROUP_REGULAR`) ?? ''),
    triggerOperations: cleanText(mo.get(`${tk}_DESCRIPTION_BATTLE_GROUP_OPERATIONS`) ?? ''),
  }));
}

async function fetchWgCrewSkills(appId, maxAttempts = 5) {
  const params = new URLSearchParams({
    application_id: appId,
    language: 'zh-cn',
  });
  const url = `https://api.worldofwarships.asia/wows/encyclopedia/crewskills/?${params.toString()}`;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`WG crewskills API HTTP ${res.status}`);
      }
      const json = await res.json();
      if (json.status !== 'ok' || !json.data) {
        const msg = json.error?.message ?? 'Unknown WG API error';
        const transient =
          msg.includes('SOURCE_NOT_AVAILABLE') || msg.includes('REQUEST_LIMIT_EXCEEDED');
        if (transient && attempt < maxAttempts) {
          const delayMs = 800 * attempt;
          console.warn(`WG crewskills transient error (${msg}), retrying in ${delayMs}ms...`);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        throw new Error(`WG crewskills API error: ${msg}`);
      }
      return json.data;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
        continue;
      }
    }
  }
  throw lastError;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const appId = (args.appId ?? process.env.WG_APP_ID ?? '').trim();
  if (!appId) {
    console.error(
      'Missing WG application_id. Pass via WG_APP_ID env var or --app-id=<id> CLI flag.',
    );
    process.exit(1);
  }

  const moPath = path.resolve(args.mo ?? process.env.WOWS_GLOBAL_MO ?? DEFAULT_MO);
  if (!fs.existsSync(moPath)) {
    throw new Error(`global.mo not found at ${moPath}`);
  }

  console.log(`Reading global.mo from ${moPath} ...`);
  const mo = parseMo(moPath);
  console.log(`Loaded ${mo.size} translation keys from global.mo`);

  console.log('Fetching official 5-class commander skills from WG Asia API...');
  const wgSkills = await fetchWgCrewSkills(appId);
  console.log(`Received ${Object.keys(wgSkills).length} WG skill definitions`);

  const skillsByClass = {
    Battleship: [],
    Cruiser: [],
    Destroyer: [],
    AirCarrier: [],
    Submarine: [],
  };
  const skillsById = {};
  const schemaGrid = {
    Battleship: [],
    Cruiser: [],
    Destroyer: [],
    AirCarrier: [],
    Submarine: [],
  };

  const missingMoKeys = [];

  for (const [, rawSkill] of Object.entries(wgSkills)) {
    const iconFile = String(rawSkill.icon ?? '').split('/').pop() ?? '';
    const slug = iconFile
      .replace(/_[0-9a-f]{32,64}\.png$/i, '')
      .replace(/\.png$/i, '')
      .trim();
    if (!slug) {
      throw new Error(`Could not extract skill slug from icon: ${rawSkill.icon}`);
    }
    const moKey = `IDS_SKILL_${slug.toUpperCase()}`;
    const nameZh = cleanText(mo.get(moKey) ?? '');
    if (!nameZh) {
      missingMoKeys.push(moKey);
      continue;
    }

    const moDesc = resolveMoDesc(mo, moKey);
    const meta = SKILL_META_BY_MOKEY[moKey] ?? {
      shortZh: nameZh.slice(0, 6),
      category: 'utility',
    };

    for (const [shipClass, cust] of Object.entries(rawSkill.customization ?? {})) {
      if (!SHIP_CLASSES.includes(shipClass)) continue;
      const row = Number(cust.tier);
      const col = Number(cust.column);
      const id = `${shipClass}:${moKey}`;
      const effectSummary = formatPerksSummary(shipClass, moKey, cust.perks, moDesc);
      if (!effectSummary) {
        throw new Error(`Empty effectSummary for ${id}`);
      }

      const node = {
        id,
        moKey,
        shipClass,
        row,
        col,
        cost: row,
        nameZh,
        shortZh: meta.shortZh,
        moDesc,
        effectSummary,
        category: meta.category,
      };
      skillsByClass[shipClass].push(node);
      skillsById[id] = node;
    }
  }

  if (missingMoKeys.length > 0) {
    throw new Error(`Missing moKeys in global.mo: ${missingMoKeys.join(', ')}`);
  }

  // Sort & strictly validate every class's exact official grid dimensions & coordinate uniqueness
  for (const shipClass of SHIP_CLASSES) {
    const list = skillsByClass[shipClass];
    list.sort((a, b) => a.row - b.row || a.col - b.col);

    const dims = EXPECTED_GRID_DIMS[shipClass];
    if (list.length !== dims.total) {
      throw new Error(
        `Expected ${dims.total} skills for ${shipClass}, got ${list.length}`,
      );
    }

    const seenCoords = new Set();
    for (const n of list) {
      if (n.row < 1 || n.row > dims.rows || n.col < 1 || n.col > dims.cols) {
        throw new Error(
          `Out-of-bounds coordinate (${n.row},${n.col}) for ${n.id}`,
        );
      }
      const coord = `${n.row}:${n.col}`;
      if (seenCoords.has(coord)) {
        throw new Error(`Duplicate coordinate ${coord} in ${shipClass}`);
      }
      seenCoords.add(coord);

      schemaGrid[shipClass].push({
        row: n.row,
        col: n.col,
        moKey: n.moKey,
        shortZh: n.shortZh,
        effectSummary: n.effectSummary,
        category: n.category,
      });
    }
  }

  // Verify Submarine R3C2 & R4C3 sonar distinction in zh_sg
  const ssR3C2 = skillsByClass.Submarine.find((n) => n.row === 3 && n.col === 2);
  const ssR4C3 = skillsByClass.Submarine.find((n) => n.row === 4 && n.col === 3);
  if (!ssR3C2 || !ssR4C3 || ssR3C2.nameZh === ssR4C3.nameZh) {
    throw new Error(
      `Submarine sonar R3C2 (${ssR3C2?.nameZh}) and R4C3 (${ssR4C3?.nameZh}) failed distinction check`,
    );
  }

  const totalNodes = Object.keys(skillsById).length;
  if (totalNodes !== 116) {
    throw new Error(`Expected 116 total skill nodes (24*4 + 20 SS), got ${totalNodes}`);
  }

  // Verify 100% of special captains' improvedSkills hit skillsById
  const specialsOut = [];
  let totalTalents = 0;
  for (const spec of SPECIAL_PROFILES_SPEC) {
    for (const imp of spec.improvedSkills) {
      for (const cls of imp.shipClasses) {
        const targetId = `${cls}:${imp.moKey}`;
        if (!skillsById[targetId]) {
          throw new Error(
            `Special captain ${spec.id} references nonexistent skill ${targetId}`,
          );
        }
      }
    }
    const talents = spec.moCode ? extractTalents(mo, spec.moCode) : [];
    totalTalents += talents.length;
    specialsOut.push({ ...spec, talents });
  }
  if (totalTalents < 30) {
    throw new Error(`Expected >= 30 official legendary talents, got ${totalTalents}`);
  }

  const nowIso = new Date().toISOString();

  const schemaPayload = {
    schemaVersion: '2.0.0-wg-official-zh_sg',
    notes:
      '5 舰种 116 格技能坐标与官方数值效果由 scripts/extract_skills_from_wg.mjs 直接从 WG 亚服 encyclopedia/crewskills 接口与客户端 zh_sg global.mo 同步校准（BB/CA/DD/CV 各 4×6，SS 4×5）。',
    grid: schemaGrid,
  };

  const skillsPayload = {
    schemaVersion: '2.0.0-wg-official-zh_sg',
    moSource: path.basename(moPath),
    generatedAt: nowIso,
    notes: schemaPayload.notes,
    skillsByClass,
    skillsById,
  };

  const specialsPayload = {
    generatedAt: nowIso,
    moSource: path.basename(moPath),
    profiles: specialsOut,
  };

  fs.writeFileSync(OUT_SCHEMA, `${JSON.stringify(schemaPayload, null, 2)}\n`, 'utf8');
  fs.writeFileSync(OUT_SKILLS, `${JSON.stringify(skillsPayload, null, 2)}\n`, 'utf8');
  fs.writeFileSync(OUT_SPECIALS, `${JSON.stringify(specialsPayload, null, 2)}\n`, 'utf8');

  console.log(`Wrote ${OUT_SCHEMA}`);
  console.log(`Wrote ${OUT_SKILLS} (${totalNodes} skills across 5 classes, 0 missing moKeys)`);
  for (const cls of SHIP_CLASSES) {
    const dims = EXPECTED_GRID_DIMS[cls];
    console.log(`  ${cls.padEnd(12)}: ${skillsByClass[cls].length} skills (${dims.rows}x${dims.cols})`);
  }
  console.log(`  SS sonar check: R3C2=${ssR3C2.nameZh} (${ssR3C2.moKey}) vs R4C3=${ssR4C3.nameZh} (${ssR4C3.moKey})`);
  console.log(
    `Wrote ${OUT_SPECIALS} (${specialsOut.length} profiles, ${totalTalents} talents, 100% improvedSkills matched)`,
  );
  console.log('ALL WG OFFICIAL SKILL TREE & SPECIAL CAPTAIN ASSERTIONS PASSED!');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
