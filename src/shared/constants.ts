import type { ShipCategory, ShipClass, ShipNation } from './types';

export const SHIP_CLASSES: Array<{
  id: ShipClass;
  label: string;
  shortLabel: string;
  code: string;
  excelLabel: string;
}> = [
  { id: 'Battleship', label: '战列舰', shortLabel: '战列', code: 'BB', excelLabel: '战列舰(BB)' },
  { id: 'Cruiser', label: '巡洋舰', shortLabel: '巡洋', code: 'CA', excelLabel: '巡洋舰(CA/CL)' },
  { id: 'Destroyer', label: '驱逐舰', shortLabel: '驱逐', code: 'DD', excelLabel: '驱逐舰(DD)' },
  { id: 'AirCarrier', label: '航空母舰', shortLabel: '航母', code: 'CV', excelLabel: '航空母舰(CV)' },
  { id: 'Submarine', label: '潜艇', shortLabel: '潜艇', code: 'SS', excelLabel: '潜艇(SS)' },
];

export const SHIP_CATEGORIES: Array<{
  id: ShipCategory;
  label: string;
  shortLabel: string;
  excelLabel: string;
  color: string;
  description: string;
}> = [
  { id: 'silver', label: '银币船', shortLabel: '银币', excelLabel: '银币船', color: '#788496', description: '科技树研发舰船（每舰长仅可绑定 1 艘）' },
  { id: 'premium', label: '金币船', shortLabel: '金币', excelLabel: '金币船', color: '#B48A3E', description: '免重训收益加成金币舰船' },
  { id: 'special', label: '特种船', shortLabel: '特种', excelLabel: '特种船', color: '#7E5A22', description: '免重训煤炭 / 钢铁 / 研发局 / 活动舰船' },
];

// Order matches Excel workbook tabs (1..13) while keeping IDs aligned with PORTALIS Daily Sortie
export const SHIP_NATIONS: Array<{
  id: ShipNation;
  label: string;
  shortCode: string;
  excelCode: string;
}> = [
  { id: 'usa', label: '美国', shortCode: 'USN', excelCode: 'USN' },
  { id: 'japan', label: '日本', shortCode: 'IJN', excelCode: 'IJN' },
  { id: 'ussr', label: '苏联', shortCode: 'VMF', excelCode: 'USSR' },
  { id: 'germany', label: '德国', shortCode: 'KMS', excelCode: 'KM' },
  { id: 'uk', label: '英国', shortCode: 'RN', excelCode: 'RN' },
  { id: 'france', label: '法国', shortCode: 'MN', excelCode: 'MN' },
  { id: 'italy', label: '意大利', shortCode: 'RM', excelCode: 'RM' },
  { id: 'pan_asia', label: '泛亚', shortCode: 'PA', excelCode: 'PA' },
  { id: 'europe', label: '欧洲', shortCode: 'EU', excelCode: 'EU' },
  { id: 'pan_america', label: '泛美', shortCode: 'PAM', excelCode: 'PAm' },
  { id: 'netherlands', label: '荷兰', shortCode: 'HL', excelCode: 'NL' },
  { id: 'commonwealth', label: '英联邦', shortCode: 'CW', excelCode: 'CW' },
  { id: 'spain', label: '西班牙', shortCode: 'ES', excelCode: 'ES' },
];

export const NATION_LABEL_MAP: Record<ShipNation, string> = Object.fromEntries(
  SHIP_NATIONS.map((n) => [n.id, n.label]),
) as Record<ShipNation, string>;

export const NATION_CODE_MAP: Record<ShipNation, string> = Object.fromEntries(
  SHIP_NATIONS.map((n) => [n.id, n.shortCode]),
) as Record<ShipNation, string>;

export const NATION_BY_LABEL: Record<string, ShipNation> = Object.fromEntries(
  SHIP_NATIONS.map((n) => [n.label, n.id]),
) as Record<string, ShipNation>;

export const CLASS_LABEL_MAP: Record<ShipClass, string> = Object.fromEntries(
  SHIP_CLASSES.map((c) => [c.id, c.label]),
) as Record<ShipClass, string>;

export const CLASS_CODE_MAP: Record<ShipClass, string> = Object.fromEntries(
  SHIP_CLASSES.map((c) => [c.id, c.code]),
) as Record<ShipClass, string>;

export const CLASS_BY_EXCEL_LABEL: Record<string, ShipClass> = Object.fromEntries(
  SHIP_CLASSES.map((c) => [c.excelLabel, c.id]),
) as Record<string, ShipClass>;

export const CATEGORY_BY_EXCEL_LABEL: Record<string, ShipCategory> = Object.fromEntries(
  SHIP_CATEGORIES.map((c) => [c.excelLabel, c.id]),
) as Record<string, ShipCategory>;

export const ROMAN_TIERS: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
  11: '★',
};

export const EXCEL_TIER_MAP: Record<number, string> = {
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
  11: '⭐(XI)',
};

export const ROSTER_TIERS = [11, 10, 9, 8, 7] as const;
