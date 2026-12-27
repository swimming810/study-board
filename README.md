# 课间 · 学习任务看板（扁平源码版）

本版本用于课程作业提交。所有文件都位于同一目录，没有子文件夹；即使提交平台将目录打平，页面也能正常运行。

`index.html` 是自包含运行版，样式、脚本和图标已经内联，直接在压缩包内双击也能打开。样式和脚本的独立源码文件也保留在同一目录中，便于查看。

## 运行

直接双击 `index.html`，或在当前目录执行：

```bash
npm start
```

然后访问 <http://127.0.0.1:4173>。需要 Node.js 22 或更高版本。

## 文件

- `index.html`：自包含运行版，双击即可打开
- `tokens.css`、`base.css`、`app.css`：样式源码
- `theme-init.js`、`core.js`、`app.js`：脚本
- `sw.js`、`manifest.webmanifest`：PWA 与离线缓存
- `server.mjs`：本地静态服务器
- `core.test.cjs`：核心逻辑单元测试
- 图标文件：`favicon.svg`、`icon-192.png`、`icon-512.png`、`apple-touch-icon.png`

## 测试

```bash
npm test
```

单元测试覆盖日期、校验、筛选、排序、统计、存储迁移、导入导出和示例数据，共 29 项。
