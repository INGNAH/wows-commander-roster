import { useEffect, useMemo, useRef, useState } from 'react';
import { SHIP_NATIONS } from '@shared/constants';
import type { ShipNation } from '@shared/types';
import type { RosterShip } from '@/types/domain';

export type MainView = 'assign' | 'captains';

export const ACCENT_SWATCHES = [
  { name: '墨绿', color: '#2f6b55', soft: '#eaf2ee' },
  { name: '海军靛', color: '#3b4a7a', soft: '#eceef6' },
  { name: '砖红', color: '#b0463a', soft: '#f8ecea' },
  { name: '琥珀橙', color: '#c96a1b', soft: '#fbf0e6' },
  { name: '石墨黑', color: '#2b2b2e', soft: '#efefef' },
  { name: '紫灰', color: '#6b5b8c', soft: '#f0edf5' },
] as const;

const ACCENT_STORAGE_KEY = 'mockup-accent';

function readStoredAccentIndex(): number {
  try {
    const raw = window.localStorage.getItem(ACCENT_STORAGE_KEY);
    if (raw === null) return 0;
    const idx = Number.parseInt(raw, 10);
    if (Number.isInteger(idx) && idx >= 0 && idx < ACCENT_SWATCHES.length) {
      return idx;
    }
  } catch {
    // Ignore storage read errors
  }
  return 0;
}

export function applyAccentIndex(index: number) {
  const swatch = ACCENT_SWATCHES[index] ?? ACCENT_SWATCHES[0];
  document.documentElement.style.setProperty('--accent', swatch.color);
  document.documentElement.style.setProperty('--accent-soft', swatch.soft);
  try {
    window.localStorage.setItem(ACCENT_STORAGE_KEY, String(index));
  } catch {
    // Ignore storage write errors
  }
}

interface SidebarProps {
  activeView: MainView;
  onChangeView: (view: MainView) => void;
  selectedNation: ShipNation;
  onSelectNation: (nation: ShipNation) => void;
  ships: Record<string, RosterShip>;
  portUpdatedAt: string;
  onOpenPortSync: () => void;
  onExportData: (accentIndex: number) => void;
  onImportData: (rawJson: string, applyAccent: (idx: number) => void) => void;
}

export function Sidebar({
  activeView,
  onChangeView,
  selectedNation,
  onSelectNation,
  ships,
  portUpdatedAt,
  onOpenPortSync,
  onExportData,
  onImportData,
}: SidebarProps) {
  const [accentIdx, setAccentIdx] = useState<number>(() => readStoredAccentIndex());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    applyAccentIndex(accentIdx);
  }, [accentIdx]);

  const nationProgress = useMemo(() => {
    const shipList = Object.values(ships);
    const counts = new Map<ShipNation, { total: number; done: number }>();
    for (const n of SHIP_NATIONS) {
      counts.set(n.id, { total: 0, done: 0 });
    }
    for (const ship of shipList) {
      const entry = counts.get(ship.nation);
      if (!entry) continue;
      entry.total += 1;
      if (ship.assignedCaptainId) entry.done += 1;
    }
    return SHIP_NATIONS.map((n) => {
      const entry = counts.get(n.id) ?? { total: 0, done: 0 };
      const pct = entry.total > 0 ? Math.round((entry.done / entry.total) * 100) : 0;
      return { id: n.id, label: n.label, total: entry.total, done: entry.done, pct };
    });
  }, [ships]);

  const activeSwatch = ACCENT_SWATCHES[accentIdx] ?? ACCENT_SWATCHES[0];

  return (
    <aside className="app-aside thin-scroll">
      {/* 1. Title */}
      <div className="brand">
        <h1>舰长调度</h1>
        <p>{portUpdatedAt ? `港口数据 ${portUpdatedAt}` : '待同步港口'}</p>
      </div>

      {/* 2. Dual-View Switcher */}
      <div className="mb-5 px-1">
        <div className="seg seg-full" role="tablist" aria-label="主视图切换">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'assign'}
            className={activeView === 'assign' ? 'on' : ''}
            onClick={() => onChangeView('assign')}
          >
            舰长分配
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'captains'}
            className={activeView === 'captains' ? 'on' : ''}
            onClick={() => onChangeView('captains')}
          >
            舰长设置
          </button>
        </div>
      </div>

      {/* 3. 13-Nation Progress List */}
      <div className="nav-label">国家</div>
      <nav aria-label="国家列表">
        {nationProgress.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nation ${selectedNation === item.id ? 'active' : ''}`}
            onClick={() => onSelectNation(item.id)}
          >
            <span className="name">{item.label}</span>
            <span className="count">
              {item.done}/{item.total}
            </span>
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${item.pct}%` }} />
            </span>
          </button>
        ))}
      </nav>

      {/* 4. Subtle Port Sync + Export/Import + 6-Color Accent Switcher */}
      <div className="swatches">
        <div className="mb-3 flex items-center gap-1.5 text-[12px] text-[var(--faint)]">
          <button
            type="button"
            onClick={onOpenPortSync}
            title="从 WG 亚服接口同步在港战舰、配置收录规则或手动搜索加船"
            className="transition-colors hover:text-[var(--ink)]"
          >
            同步港口
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onExportData(accentIdx)}
            title="导出当前全部舰长分配、技能加点与备注为 JSON 文件"
            className="transition-colors hover:text-[var(--ink)]"
          >
            导出
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="从导出的 JSON 文件恢复配置（支持跨电脑同步）"
            className="transition-colors hover:text-[var(--ink)]"
          >
            导入
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  onImportData(reader.result, (idx) => {
                    if (
                      Number.isInteger(idx) &&
                      idx >= 0 &&
                      idx < ACCENT_SWATCHES.length
                    ) {
                      setAccentIdx(idx);
                    }
                  });
                }
              };
              reader.readAsText(file, 'utf-8');
            }}
          />
        </div>

        <div className="nav-label" style={{ padding: 0 }}>
          强调色
        </div>
        <div className="row-s" role="radiogroup" aria-label="强调色选择">
          {ACCENT_SWATCHES.map((sw, idx) => (
            <button
              key={sw.name}
              type="button"
              role="radio"
              aria-checked={accentIdx === idx}
              aria-label={`${sw.name} ${sw.color}`}
              title={sw.name}
              className={`sw ${accentIdx === idx ? 'on' : ''}`}
              style={{ background: sw.color }}
              onClick={() => setAccentIdx(idx)}
            />
          ))}
        </div>
        <div className="sw-name">
          {activeSwatch.name} {activeSwatch.color}
        </div>
      </div>
    </aside>
  );
}
