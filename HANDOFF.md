# PORTALIS // 舰长调度（Commander Roster）— 开发交接文档（Wave 1 → Wave 2/3/4）

> 本文档面向 **Codex（Wave 2/3 主力）**、**CodeBuddy（Wave 4 杂活/边角页）** 与 **Neon（架构/验收辅助）**。
> Wave 1 底座、视觉令牌、领域契约与权威数据已全部就绪并通过编译与单测。

---

## 1. 风格与合站约束（必读）

- 本项目是 `E:\codex\每日随机选船`（`PORTALIS // DAILY SORTIE`）的姊妹站点，未来将合并为一个个人 WoWs 门户。
- **视觉语言**：**Porcelain Architectural Glass（冰川瓷白建筑玻璃风）**，严禁改为暗黑风！
  - 直接复用 [src/styles/portalis-tokens.css](src/styles/portalis-tokens.css) 和 [src/styles/index.css](src/styles/index.css) 中的 `.glass-panel`、`.glass-panel-strong`、`.card-sheen`、`.font-editorial`、`.font-mono-tech`、`.thin-scroll`、`.porcelain-grain`。
  - 直接复用 [src/components/UI.tsx](src/components/UI.tsx) 的 `<Button>`、`selected()`、`RANK_META` 与 [src/components/ShipClassIcon.tsx](src/components/ShipClassIcon.tsx)。
  - 语义色统一：冰川蓝 `#0284c7`（选中/高亮）、香槟金 `#B48A3E`（金币船 & `★` 传奇舰长）、靛青紫 `#4F46E5`（特种船 & `✦` 联动舰长）、青碧 `#0D9488`（`☆` 老练舰长）、墨岩灰 `#0f172a`/`#64748b`（银币船 & 普通舰长 & `selected()` 胶囊黑底白字）。
- **基础枚举冻结**：[src/shared/types.ts](src/shared/types.ts) 与 [src/shared/constants.ts](src/shared/constants.ts) 与 `每日随机选船` 保持 100% 兼容，勿随意改名。
- **部署目标**：纯静态 GitHub Pages（`vite.config.ts` 已设 `base: './'`，静态数据使用 `./data/port-seed.json` 相对路径加载）。

---

## 2. 已就绪的数据产物与契约

| 文件 | 说明 |
| :--- | :--- |
| [src/types/domain.ts](src/types/domain.ts) | 冻结后的完整领域类型（`Captain`, `RosterShip`, `ScenarioSnapshot`, `ValidationIssue`, `OptimizerConfig`, `RespecDiffReport`, `SkillDataset`, `SpecialCaptainsDataset`, `ExcelMergePreview`） |
| [public/data/port-seed.json](public/data/port-seed.json) | 由 `python scripts/excel_to_seed.py` 从原表生成的权威初始数据（13系 / 433战舰 / 166已分配 / 120独立实体舰长：`✦ 嫦娥` 已双系合并同步、2个 `✦ 刘备` 与 2个 `✦ Master of the Seven Seas` 已唯一 ID 区分、`★ Pascual ` 已规范补全、含完整 `audit` 核对记录） |
| [src/data/skills.zh-sg.json](src/data/skills.zh-sg.json) | 由 `python scripts/extract_mo_skills.py` 从 `Desktop/global.mo` 注入的 5 舰种官方新加坡中文技能树（BB/CA/DD/CV 各 24 格 + SS 23 格 = 119 格，0 缺失 Key） |
| [src/data/special-captains.json](src/data/special-captains.json) | 22 份传奇/老练强化档案，其中全部 13 系传奇舰长均含 `global.mo` 提取的官方新加坡中文天赋名及随机战/行动模式触发条件 |

---

## 3. Codex 主力任务包（Wave 2 · 核心引擎与单测）

请优先完成以下纯逻辑模块与对应的 Vitest 单元测试（置于 `tests/`）：

1. **`src/utils/storage.ts` & `src/store/useRosterStore.ts`**
   - Zustand 状态管理：初始化优先读 `localStorage`（带 `schemaVersion`），无缓存则拉 `./data/port-seed.json`。
   - **单源真相分配**：`assignShipsToCaptain(shipIds, captainId, { rebindSilver?: boolean })`，分配银币船时校验该舰长是否已绑定另一艘银币船；修改双系舰长（如 `✦ 嫦娥`）自动两系同步。
   - **Undo / Redo**：50 步历史栈 + 快捷键绑定。
   - **洗点沙盒（`activeScenarioId: 'live' | string`）**：创建/克隆/切换/删除草稿方案；草稿内编辑不影响 `live`；支持勾选 `completedActionIds` 与“应用草稿至现役”。
   - 完整 CRUD：新增/编辑/删除舰长、编辑战舰扩展属性与 `desiredBuildTag` / `lockedAssignment`、管理 `BuildPreset`、标记 `audit.unmatchedRecords` 已解决。

2. **`src/engine/validator.ts`**
   - 实现规则校验器：检测 `SILVER_BIND_CONFLICT`、`BOUND_MISMATCH`、`MISSING_LEVEL`、`MISSING_BUILD`、`POINT_OVERFLOW`、`INVALID_SKILL_TREE`。

3. **`src/engine/skillSimulator.ts`**
   - 5 舰种 4×6 阶梯解锁规则校验（选第 $R$ 行需第 $1..R-1$ 行至少各选 1 项；取消前置行最后 1 项时检测高层依赖并支持安全级联取消/阻止）。
   - 点数计算（跟随舰长等级或 21 点自由模拟模式）、强化技能匹配查询（关联 `special-captains.json`）、分享码 `encodeBuildCode`/`decodeBuildCode`、`diffSkillBuilds`。

4. **`src/engine/optimizer.ts` & `src/engine/respecDiff.ts`**
   - **智能分配引擎（核心亮点：优先用 xxx 舰长）**：
     - 输入 `OptimizerConfig`（`scope`, `priorityCaptainIds`, `excludedCaptainIds`, `strategy: 'consolidate' | 'specialize' | 'fill_unassigned'`, `respectLocks`, `minimizeChanges`, `minCaptainLevel`）；
     - 同一 `(nation, type)` 下按 `desiredBuildTag`（空则归入 `常规`）聚类；
     - 严格遵守**每舰长最多绑定 1 艘银币船**硬约束；
     - 在满足硬约束下优先最大化 `priorityCaptainIds` 靠前舰长的复用率/专精匹配度，返回 `OptimizerResult` 与缺口告警。
   - **洗点 Diff 引擎**：对比 `live` 与目标 `ScenarioSnapshot`，生成分板块的 `RespecDiffReport`（1. 需洗点舰长及旧→新技能/流派差异；2. 银币船换绑/重训清单；3. 金币/特种船调岗清单）。

5. **`src/engine/excelCodec.ts`**
   - 基于 `exceljs` 实现：
     - `parseWorkbookFromExcel(buffer)`：兼容原 15-Sheet 结构，按表头定位舰长区/战舰区，兼容双系 `✦ 嫦娥` 合并与重名舰长区分；
     - `computeExcelMergePreview(current, imported)` & `applyExcelMerge(...)`：港口增量合并，无损保留本地技能树、预设库、优先级与洗点方案；
     - `exportWorkbookToExcel(state)`：导出带 PORTALIS 清晰样式、列宽、冻结首行、总览 `HYPERLINK` 与汇总公式（`COUNTA`/`COUNTIF`/`INDEX-MATCH`）的 `.xlsx`，双系舰长自动按原格式写回两页。

---

## 4. Codex 主力任务包（Wave 3 · 核心交互界面）

替换当前 `src/App.tsx` 占位主体，严格沿用 PORTALIS 瓷白玻璃风格与 `framer-motion` 微动效：

1. **`src/components/TopBar.tsx`**：复刻 `每日随机选船` 60px 顶栏（左侧 `PORTALIS` + 未来合站模块切换预留 + 中央亚服状态胶囊 & 草稿模式提示条 + 右侧视图切换、Undo/Redo、数据中心按钮）。
2. **`src/pages/WorkbenchPage.tsx`**：
   - 13 系胶囊切换条（含未分配角标）+ 多维过滤栏；
   - **左栏战舰队列**：复用 `FleetDeck` 卡片基因，支持复选框多选、按当前筛选一键全选、加锁保护、行内改期望流派、拖拽分配、侧滑抽屉编辑定位/配件/常用度/备注；
   - **右栏舰长卡片池**：按 `★→☆→✦→普通` 分组，双系同步微标，**根据左侧当前筛选/选中舰种动态高亮对应加点与点数**，提示银币船绑定冲突，支持一键指派已选 N 艘、接收拖拽、展开反查名下所有战舰、快速新增/编辑舰长与跳转加点器。
3. **`src/pages/SimulatorPage.tsx`**：
   - 4×6 瓷白玻璃技能树面板，强化技能带香槟金角标 + 悬浮展示 `global.mo` 官方译名/效果/传奇天赋；右侧联动流派标签编辑、预设模板库管理、分享码复制，以及当前舰长此舰种下共用的战舰列表。
4. **`src/pages/PlannerPage.tsx`**：
   - 左侧“优先用 xxx 舰长”拖拽排序队列（置顶/排除/策略模式切换）；
   - 中部洗点沙盒草稿槽管理 + 一键智能试算 + 前后指标对比；
   - 右侧分阶段《洗点执行清单（Checklist）》支持逐条打勾、导出 Markdown/文本、满意后一键应用为现役。

---

## 5. CodeBuddy 任务包（Wave 4 · 仪表盘、数据中心与收尾）

1. **`src/pages/OverviewPage.tsx`**：顶部 KPI 卡片 + 13 系带进度条与舰种分布的 `.card-sheen` 玻璃卡片 + 可折叠「导入核对 & 规则冲突」待办面板。
2. **`src/components/DataCenterModal.tsx`**：拖入 `.xlsx` 增量合并预览弹窗 + 一键导出 `.xlsx` + JSON 备份/恢复 + 恢复初始种子按钮。
3. **`README.md`**：补齐本地开发、从新版 Excel/global.mo 更新数据、部署 GitHub Pages 的使用说明。

---

## 6. 常用验证命令

```powershell
# 数据重新生成（如原表或 global.mo 更新）
npm run data:seed
npm run data:skills

# 类型检查 + 单元测试 + 静态构建
npm run typecheck
npm run test
npm run build
```
