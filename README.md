# PORTALIS // 舰长调度（Commander Roster）

战舰世界**亚服港口**舰长调度与洗点规划的纯静态工作台，与 `PORTALIS // 每日出航` 同源设计，沿用 **Porcelain Architectural Glass（冰川瓷白建筑玻璃风）** 视觉语言。项目不依赖任何后端服务，数据以静态 JSON 随站点一同发布，可直接部署到 GitHub Pages。

---

## 项目定位

- **PORTALIS 家族成员**：与 `PORTALIS // 每日出航`（`每日随机选船`）共享设计令牌与基础枚举，未来将合并为统一的个人 WoWs 门户。
- **纯静态工作台**：所有计算（校验、加点模拟、智能分配、洗点 Diff、Excel 编解码）均在浏览器本地完成；港口状态保存在 `localStorage`。
- **权威数据源**：`public/data/port-seed.json` 由原 Excel 经脚本转换生成（13 系 / 433 艘在港战舰 / 120 位独立实体舰长），技能与传奇天赋数据来自官方 `global.mo`。

---

## 核心功能一览

1. **总览（Overview）**：全局 KPI + 13 系分配进度卡片（分配率、舰种分布、传奇/老练舰长徽章）+「导入核对 & 规则冲突」折叠面板。
2. **双栏极速分配工作台（Workbench）**：左栏战舰队列（多选、按筛选全选、加锁保护、行内改期望流派、拖拽分配），右栏舰长卡片池（按 `★ / ☆ / ✦ / 普通` 分组、动态高亮、银币船绑定冲突提示、一键指派）。
3. **5 舰种 21 级模拟加点器（Simulator）**：BB / CA / DD / CV / SS 的 4×6 阶梯解锁技能树，含官方新加坡中文技能名、`global.mo` 传奇天赋、流派标签、预设模板与分享码。
4. **智能分配与洗点执行清单（Planner）**：「优先用 xxx 舰长」拖拽排序队列 + 策略模式，严格遵守「每舰长最多绑定 1 艘银币船」硬约束；一键试算并生成分阶段《洗点执行清单》，支持逐条打勾、导出 Markdown/文本、应用为现役。
5. **Excel 双向互通与港口增量合并（Data Center）**：拖入 `.xlsx` 预览增量合并（无损保留本地技能树、预设、优先级与洗点方案），一键导出带样式与汇总公式的 `.xlsx`，以及 JSON 备份 / 恢复 / 还原初始种子。

---

## 本地开发与测试

要求 Node.js 22+（与部署工作流一致）。

```bash
npm install       # 安装依赖
npm run dev       # 启动 Vite 开发服务器
npm run typecheck # TypeScript 类型检查（0 错误）
npm run test      # Vitest 单元测试
npm run build     # 类型检查 + 静态构建，产物在 dist/
```

其他可选命令：`npm run test:watch`（监听模式测试）、`npm run preview`（本地预览构建产物）。

---

## 如何更新数据源

### 1. 更新亚服港口 Excel

将新版 `舰长表格-亚服港口_new.xlsx` 放到项目根目录后运行：

```bash
npm run data:seed
# 等价于：python scripts/excel_to_seed.py
```

脚本会重新生成 `public/data/port-seed.json`，包含 13 系战舰、去重后的独立实体舰长，以及 `audit` 核对记录（未录入旧记录、港口更新记录与汇总说明）。

### 2. 更新 `global.mo` 技能 / 传奇天赋

提供游戏客户端 `global.mo` 的完整路径，运行：

```bash
python scripts/extract_mo_skills.py "<path-to-global.mo>"
# 例：python scripts/extract_mo_skills.py "G:/SteamLibrary/steamapps/common/World of Warships/bin/13699633/res/texts/zh_sg/LC_MESSAGES/global.mo"
```

脚本会更新 `src/data/skills.zh-sg.json`（5 舰种官方新加坡中文技能树）与 `src/data/special-captains.json`（传奇 / 老练舰长的官方天赋名及触发条件）。若已在环境变量中配置默认路径，也可使用 `npm run data:skills`。

---

## GitHub Pages 一键部署

仓库已内置 `.github/workflows/deploy.yml`，无需额外配置构建脚本：

1. 将代码推送到 `main` 分支（或在 Actions 页手动触发 `workflow_dispatch`）。
2. 工作流会自动执行 `npm ci` → `npm run typecheck && npm run test` → `npm run build`，并把 `dist/` 发布为 Pages 产物。
3. 在仓库 **Settings → Pages → Build and deployment** 中，将 **Source** 设为 **GitHub Actions**。

部署完成后，Pages 页会给出访问地址。`vite.config.ts` 已设置 `base: './'`，静态数据通过 `./data/port-seed.json` 相对路径加载，因此在任意子路径下均可正常访问。
