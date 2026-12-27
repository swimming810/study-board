# 课间 · 学习任务看板

课间是一款本地优先、零运行时依赖的学习任务看板，用于日常学习计划与任务跟踪。应用按科目组织任务，提供本周概览、截止日期提示和完成进度统计，支持桌面端与移动端。

[![CI](https://github.com/swimming810/study-board/actions/workflows/ci.yml/badge.svg)](https://github.com/swimming810/study-board/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-f0c56b.svg)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.png" />
  <img src="docs/screenshots/desktop-light.png" alt="课间学习任务看板桌面端界面，包含本周概览、周日期切换、科目标签和任务列表" />
</picture>

<p align="center">
  <img src="docs/screenshots/mobile-light.png" width="300" alt="课间学习任务看板移动端界面" />
</p>

## 运行方式

`index.html` 依赖同级的 `styles/`、`js/`、`assets/` 目录。仅在压缩包内打开该文件，或单独复制 `index.html` 时，样式和脚本无法加载，页面只会显示未受样式约束的 SVG 图标。

- **完整项目**：解压压缩包后打开 `study-board/index.html`。
- **单文件版**：打开 `dist/study-board-standalone.html`。该文件已内联全部样式、脚本和图标，可独立运行。
- **本地服务器**：在 `study-board` 目录运行 `npm start`，访问 <http://127.0.0.1:4173>。
- **GitHub 更新**：上传 `study-board/` 目录下的完整内容，保持 `styles/`、`js/`、`assets/` 的目录结构。

提交材料见 [SUBMISSION.md](SUBMISSION.md)。

## 功能

### 任务管理

- 新建、编辑、完成和删除任务，删除操作支持撤销。
- 任务包含名称、备注、科目 / 分类、可选截止日期、优先级和完成状态。
- 支持按状态切换，按科目、优先级、截止时间筛选，按标题、备注或科目搜索。
- 支持按截止日期、优先级和创建时间排序。
- 搜索关键词在标题、科目和备注中高亮显示。
- 自动区分已逾期、今天、明天、未来 7 天和无日期任务，并统计完成率。
- 空看板可载入示例任务。

### 本周概览

- 本周日期条显示每天的待完成任务数量。
- 点击日期可筛选当天任务，再次点击取消筛选。
- 周概览卡汇总全部、待完成、已完成和已逾期数量，并显示完成率。

### 数据管理

- 数据保存在浏览器 `localStorage`，存储键为 `study-board-v3`。
- 自动迁移 `study-board-v2` 和 `study-board-v1` 两代旧数据，迁移完成后清理旧键。
- 读取时逐条校验任务结构，损坏记录会被跳过，原始数据另存为 `study-board-v3.corrupt.<时间戳>`。
- 支持 JSON 备份导出与导入恢复；导入时显示有效和无效记录数量，并要求确认。
- 支持跨标签页同步。

### 界面与可访问性

- 浅色、深色、跟随系统三种外观，首屏加载前完成主题判定。
- 桌面端双栏布局；移动端优先展示任务列表，高级筛选收进可展开面板。
- 使用原生 `<dialog>` 编辑器，支持键盘快捷键、焦点样式和屏幕阅读器文本。
- 支持 `prefers-reduced-motion`。
- 支持 PWA 安装、Service Worker 离线缓存和应用角标。
- 不依赖第三方脚本、外部字体或统计服务。

## 本地运行

需要 Node.js 22 或更高版本。

```bash
npm start
```

访问 <http://127.0.0.1:4173>。

也可以直接打开 `index.html`。PWA 安装和离线缓存需要通过 `http://localhost` 或 HTTPS 访问，因此本地开发建议使用 `npm start`。

```bash
# 指定端口，或允许局域网设备访问
npm start -- --port 8000 --host 0.0.0.0
```

### 演示入口

- `/?demo=1`：空看板时载入示例任务，加载后自动移除地址栏参数。
- `/?action=new`：直接打开新建任务编辑器，PWA 快捷方式也使用该入口。

### 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `N` | 新建任务 |
| `/` 或 `Ctrl` / `Cmd` + `K` | 聚焦搜索框 |
| `Esc` | 关闭当前对话框 |
| `Ctrl` / `Cmd` + `Enter` | 在任务编辑器中保存 |

## 数据与存储

数据保存在当前浏览器的 `localStorage` 中，键名为 `study-board-v3`，任务内容不发送至服务器。更换设备或清理站点数据前，应在「数据与偏好」中导出备份，并在新设备导入恢复。

```json
{
  "schemaVersion": 3,
  "tasks": [
    {
      "id": "8f1c…",
      "title": "完成第三章习题",
      "notes": "重点复习梯度下降",
      "subject": "机器学习",
      "dueDate": "2026-12-27",
      "priority": "high",
      "completed": false,
      "createdAt": "2026-12-27T06:15:29.354Z",
      "updatedAt": "2026-12-27T06:15:29.354Z",
      "completedAt": null
    }
  ],
  "preferences": { "theme": "system" }
}
```

旧数据在首次打开时迁移：

- `study-board-v2`：v2 状态对象；
- `study-board-v1`：任务数组。

导出文件格式：

```json
{
  "app": "study-board",
  "schemaVersion": 3,
  "exportedAt": "2026-12-27T06:15:29.354Z",
  "tasks": []
}
```

系统上限为 2000 条任务，导入文件上限为 2 MB。当前版本不包含账号、云同步和后台提醒，跨设备数据迁移通过导出与导入完成。

## 项目结构

```text
study-board/
├─ index.html                 页面结构、图标雪碧图与对话框骨架
├─ styles/
│  ├─ tokens.css              颜色、圆角、阴影、字体与主题变量
│  ├─ base.css                重置、排版、可访问性与基础工具
│  └─ app.css                 布局、组件、动效与响应式样式
├─ js/
│  ├─ theme-init.js           首屏前的主题判定
│  ├─ core.js                 日期、校验、筛选、排序、统计、存储迁移、导入导出
│  └─ app.js                  界面状态、DOM 渲染、事件、对话框、PWA 与离线提示
├─ assets/                    品牌 SVG、PWA PNG 图标
├─ tests/core.test.cjs        核心逻辑单元测试
├─ scripts/
│  ├─ build-standalone.mjs    生成单文件版
│  ├─ check.mjs               静态一致性检查
│  └─ browser-smoke.mjs       真实浏览器冒烟测试
├─ dist/
│  └─ study-board-standalone.html  单文件版
├─ server.mjs                 本地静态服务器
├─ manifest.webmanifest       PWA 清单
├─ sw.js                      离线缓存与导航回退
├─ docs/screenshots/          README 和仓库预览图
├─ SUBMISSION.md              提交说明与提交前检查
└─ package.json
```

## 技术架构

`js/core.js` 不依赖 DOM 和 `localStorage`，只处理输入数据。日期、校验、筛选、排序、统计、存储迁移和导入导出均集中于此，Node 可直接运行单元测试。

`js/app.js` 负责状态管理与页面渲染。任务内容通过 `textContent` 写入，不使用 `innerHTML`。主题、对话框、快捷键、PWA、离线提示和跨标签页同步由该模块处理。

页面基于原生 HTML、CSS 和 JavaScript 构建，没有运行时依赖，也不需要打包。部署到静态托管时只需复制文件。Service Worker 缓存同源静态资源，应用不发起业务网络请求。

## 开发过程

本项目在原有简约版看板的基础上迭代完成。开发采用 AI 辅助编码与人工验证相结合的方式：

1. **功能梳理**：在本地优先、零运行时依赖的约束下，补齐编辑、删除撤销、筛选、搜索、排序、导入导出和数据迁移。
2. **核心逻辑拆分**：将日期、校验、统计、存储和导入导出逻辑移入 `core.js`，建立 Node 单元测试。
3. **界面与交互重构**：重新设计首屏、周视图、科目标签和移动端布局，并补充 PWA、主题和快捷键。
4. **验证与发布**：增加静态检查、真实浏览器测试和单文件构建，在 Edge 中验证桌面与移动端流程。

验证过程中修复了以下问题：未来任务被错误计入「未来 7 天」，旧数据迁移时主题偏好丢失，以及 Service Worker 将非首页导航写入首页缓存。相关问题均补充了回归测试。

## 测试

```bash
npm test                                  # 单元测试
npm run check                             # 静态检查
npm run verify                            # check + test
npm run build:standalone                  # 重新生成单文件版
npm run test:browser                      # 真实浏览器测试，需要 Edge 或 Chrome
npm run test:browser -- --screenshots     # 同时刷新 docs/screenshots/
```

当前包含 9 项静态检查、29 项单元测试和 66 项浏览器检查。单元测试覆盖日期、校验、筛选、排序、统计、迁移、导入导出和示例数据。浏览器测试实际启动 Edge，覆盖示例加载、响应式宽度、移动端筛选、PWA manifest、Service Worker、离线导航、表单、搜索高亮、周日期与科目筛选、编辑、删除撤销、主题、清空、导入导出、v2 迁移和单文件版打开。

发布前的人工回归检查包括：

- 新建、编辑、完成、删除与撤销；
- 搜索、科目、优先级、截止时间和排序的组合使用；
- 主题切换及刷新后的持久化；
- 多标签页数据同步；
- 导出、清空与导入恢复；
- 断网刷新后的离线访问；
- 360、390、768、1440 宽度下的布局。

## 部署

复制项目文件到任意静态托管平台，例如 GitHub Pages、Netlify、Cloudflare Pages 或 Vercel。`start_url`、`scope` 和图标均使用相对路径，因此可部署在子目录，例如 `https://example.com/study-board/`。

`server.mjs` 默认附加 CSP、`X-Content-Type-Options`、`Referrer-Policy` 等响应头。部署到静态平台时，可将相同配置写入 Netlify / Cloudflare Pages 的 `_headers`，或在反向代理中设置：

```text
Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Service Worker 需要 HTTPS 或 localhost。部署后首次访问需要联网加载资源，之后可离线使用。

## 浏览器支持

面向最近两年的 Chrome、Edge、Firefox 和 Safari。核心功能依赖以下浏览器能力：

- 原生 `<dialog>` 和 `showModal()`；
- CSS 自定义属性、Grid、`clamp()`、`dvh`；
- Service Worker 与 Cache Storage；
- `:has()`，仅用于对话框打开时锁定页面滚动；不支持时不影响主要功能。

## 版本记录

以下版本均基于 [swimming810/study-board](https://github.com/swimming810/study-board) 的简约版迭代。

### v3.1.0

- 新增单文件版 `dist/study-board-standalone.html`，样式、脚本和图标全部内联。
- 补充打开说明，解释压缩包内直接打开 `index.html` 导致资源未加载的问题。
- 新增 `scripts/build-standalone.mjs` 和 `npm run build:standalone`。
- 浏览器测试增加通过 `file://` 打开单文件版的验证。

### v3.0.0

- 重构首屏：以本周概览卡替代日期卡和统计卡，任务列表进入首屏。
- 新增本周日期条，显示每日待办数量并支持按日期筛选。
- 任务模型增加科目 / 分类，支持编辑、搜索、筛选、标签和输入建议。
- 本地存储升级至 `schemaVersion: 3`，自动迁移 v2 和 v1 数据。
- 浏览器测试增加科目、周日期筛选和迁移持久化检查。

### v2.x

- 任务模型增加备注、创建 / 更新 / 完成时间，截止日期改为可选。
- 增加编辑、删除撤销、批量清理、搜索、筛选和排序。
- 增加数据版本管理、旧版迁移、损坏数据备份、导入导出和跨标签页同步。
- 增加深色主题、PWA、Service Worker、离线提示、浏览器测试和 CI。
- 重构视觉与交互，补充 README、贡献指南、安全说明、更新日志和提交说明。

## 贡献

欢迎通过 Issue 或 Pull Request 提交问题和改进。开发流程与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请遵循 [SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE) © 2026 swimming810
