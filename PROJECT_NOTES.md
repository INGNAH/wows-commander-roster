# 项目设计演进、关键对话总结与开发备忘录（PROJECT NOTES）

> 本文档浓缩了项目从初版重构为当前「暖灰纸感极简双视图」的核心对话决策与技术规范。后续在家里电脑或其他设备上继续用 AI 加功能、改样式时，直接让 AI 先读本文档与 [public/mockup.html](./public/mockup.html) 即可无缝接力。

---

## 一、关键对话与设计演进脉络

### 1. 视觉推翻重来：从毛玻璃概念风到暖灰纸面极简风
- **痛点**：初版采用 `PORTALIS // Porcelain Architectural Glass`（冷蓝径向渐变背景 + `backdrop-filter` 半透明毛玻璃 + 大圆角弥散阴影 + 英文衬线大顶栏 + 满屏胶囊按钮与黑星几何图标），视觉噪音大、发冷且繁琐。
- **破局打样**：由 Claude Opus 完全抛弃旧页面，直接基于真实种子数据 `public/data/port-seed.json` 编写了单文件静态样稿 [public/mockup.html](./public/mockup.html) —— 采用 `#f7f7f5` 微暖浅灰底、`#ffffff` 纯白实心卡片、`1px solid #e8e8e6` 极细分割线、`10px` 克制圆角，以及**左侧常驻 240px 13 国进度边栏 + 右侧按等级（超级 / X / IX / VIII / VII）拆分的白卡列表**，一举确立了清爽耐看的视觉基调。

### 2. 动态强调色保留
- **对话决策**：样稿第一版默认使用亮蓝色作强调色，用户认可整体排版但希望换掉蓝色；随后在左栏底部加入了 **6 色强调色圆点切换器**（墨绿 `#2f6b55` 默认、海军靛 `#3b4a7a`、砖红 `#b0463a`、琥珀橙 `#c96a1b`、石墨黑 `#2b2b2e`、紫灰 `#6b5b8c`）。用户试用后决定**直接永久保留该切换功能**，通过 `localStorage`（键名 `mockup-accent`）记忆偏好。

### 3. 功能大做减法：四模块砍为纯粹双视图
- **对话决策**：在 Gemini Carbon 梳理全站改造计划时，用户拍板大幅精简臃肿模块：
  - **砍掉独立「总览页」**：13 国分配进度已浓缩在左侧常驻栏，无需单独一页；
  - **砍掉「全局自动分配 / 洗点规划页」**：移除复杂的自动分配试算、优先级拖拽队列与沙盒草稿；
  - **砍掉「Excel 导入导出数据中心」**：不再需要前端 Excel 双向导入导出，直接卸掉 `exceljs` 弹窗挂载（生产 JS 包体积缩减至 ~386 kB / gzip ~105 kB）；
  - **全站只留两个视图**：**「舰长分配」**（默认主页）与 **「舰长设置」**；旧版完整保留在 `backup/portalis-v1` 分支备查。

### 4. 「舰长分配」主页交互：保持样稿纯净列表 + 点击滑出右侧三段式抽屉
- **对话决策**：为了不让复选框、行内下拉框或多余标签破坏样稿的干净感，定稿为：
  - 主列表 100% 保持样稿的四列节奏（`舰种 | 船名(有备注时附极淡单行摘要) | 银币/金币/特种 | 舰长圆点+净名+传奇/老练柔色小标签`），无备注时绝不画满屏 `—` 横杠；
  - **点击任意战舰行**呈现强调色左竖条 + 柔底激活态，并从右侧滑出纯白细线抽屉（抽屉开启时点其他船可无缝切换）：
    1. **顶部**：船只基础信息（国家 · 等级 · 舰种 · 船性 + 船名）；
    2. **中部**：下拉选本国舰长（含银币船唯一绑定冲突提示与换绑确认，附 `去设置该舰长 →` 快捷跳转）；
    3. **底部**：去掉原先拆碎的 5 个小输入框，合并为一个**加长宽敞的自由备注多行文本框**，防抖自动保存。

### 5. 「舰长设置」细节打磨与跨电脑同步
- **名册列宽与文案统一**：
  - 收紧舰长名册第一列宽度为固定 `260px`，让 `Lv.` 等级列（`80px`）与绑定信息自然靠左对齐；
  - 统一绑定列格式：有绑定银币船统一补齐等级显示 **`已绑 <等级> <船名> · 共 <x> 艘`**（消除漏等级及旧表不在港银币船显示 `· 空闲` 的矛盾），未绑银币船但带了金币/特种船统一显示 **`未绑银币 · 共 <x> 艘`**，完全未带船显示 **`空闲`**。
- **全港通用预设模板增强**：
  - 明确「预设套用」为全港所有国家舰长共用的按舰种过滤模板库，在下拉菜单底部新增 **`+ 将当前加点存为预设`**（自动汇总已选技能简称为摘要）及悬浮 **`×` 删除预设**。
- **静态页本地存储与跨电脑同步**：
  - 网页编辑保存在浏览器 `localStorage`（键名 `portalis_commander_roster_v1`）；为方便公司电脑与家里电脑无缝同步，在左侧栏左下角强调色上方加入一行低调的 **`导出 · 导入`** 纯 JSON 同步入口。

---

## 二、视觉与交互约束清单（后续加新功能必读）

后续演进任何新功能时，请严格保持以下设计纪律，避免界面劣化：

1. **核心色彩令牌**（定义于 [src/styles/portalis-tokens.css](./src/styles/portalis-tokens.css)）：
   - 背景 `--bg: #f7f7f5`；卡片面板 `--panel: #ffffff`；细线 `--line: #e8e8e6`
   - 文字层级：主字 `--ink: #1c1c1e`、次级 `--sub: #6e6e73`、弱提示 `--faint: #a1a1a6`
   - 语义色：动态强调色 `--accent` / `--accent-soft`；传奇与金币 `--gold: #b8892f`（柔底 `#f8f1e3`）；特种船 `#8a6a3a`；待分配/危险 `--warn: #c2410c`
2. **严禁引入的元素**：
   - 严禁毛玻璃（`backdrop-filter: blur`）、渐变大背景、噪点遮罩、大面积弥散投影；
   - 严禁 `rounded-full` 大胶囊按钮组（分段控件统一用 `#ececea` 灰槽 `8px` 圆角 + 激活白底 `6px` 圆角）；
   - 严禁空字段填满 `—` 占位符（无内容直接留白）。
3. **数字排版**：凡涉及等级、点数、数量、百分比，一律添加 `tabular-nums`（`font-variant-numeric: tabular-nums`）。

---

## 三、关键目录与代码地图

| 路径 | 职责说明 |
| :--- | :--- |
| [public/mockup.html](./public/mockup.html) | Opus 原始极简视觉样稿（像素级排版与配色参照物） |
| [public/data/port-seed.json](./public/data/port-seed.json) | 13 国在港战舰、舰长与初始预设权威种子数据 |
| [src/App.tsx](./src/App.tsx) | 顶层双栏壳层状态、快捷键（Undo/Redo）、JSON 导出导入与 Toast |
| [src/components/Sidebar.tsx](./src/components/Sidebar.tsx) | 左侧 240px 常驻栏（双视图切换、13 国进度、导出导入、6 色切换器） |
| [src/pages/WorkbenchPage.tsx](./src/pages/WorkbenchPage.tsx) | 「舰长分配」主页（统计头、分段筛选、搜索、银币船换绑确认） |
| [src/components/workbench/ShipListPane.tsx](./src/components/workbench/ShipListPane.tsx) | 按等级分组的纯白战舰卡片与行点击激活态 |
| [src/components/workbench/ShipDetailDrawer.tsx](./src/components/workbench/ShipDetailDrawer.tsx) | 右侧滑出三段式抽屉（船信息 + 舰长下拉指派 + 加长自动保存备注） |
| [src/pages/SimulatorPage.tsx](./src/pages/SimulatorPage.tsx) | 「舰长设置」页（本国舰长名册 + 5 舰种加点 + 预设套用/自存/删除） |
| [src/components/simulator/SkillTreeGrid.tsx](./src/components/simulator/SkillTreeGrid.tsx) | 4×6 纯白细线阶梯技能树、官方技能描述与传奇/老练强化提示 |
| [src/store/useRosterStore.ts](./src/store/useRosterStore.ts) | Zustand 单源状态库、`localStorage` 防抖持久化与 50 步撤销栈 |
| [src/data/skills.zh-sg.json](./src/data/skills.zh-sg.json) | 从客户端 `global.mo` 提取的 5 舰种 119 格新加坡中文官方技能数据 |
| [src/data/special-captains.json](./src/data/special-captains.json) | 13 系传奇/老练特殊舰长强化技能与天赋触发条件档案 |
