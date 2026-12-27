# 参与贡献

感谢愿意改进课间。这个项目很小，目标是把核心流程做得可靠、清晰、容易理解，因此更欢迎小而完整的改动。

## 开发环境

- Node.js 22 或更高版本。
- 现代浏览器（Chrome / Edge / Firefox / Safari）。
- 不需要 `npm install`，项目没有运行时依赖。

```bash
npm start                  # http://127.0.0.1:4173
npm run verify             # 静态检查 + 单元测试
npm run test:browser       # 可选：真实浏览器测试
```

## 代码约定

- 使用原生 HTML、CSS 和 JavaScript，不引入框架或运行时依赖。
- 所有用户输入都通过 `textContent` 或 DOM API 写入，禁止使用 `innerHTML`、`outerHTML` 或 `insertAdjacentHTML` 写入任务内容。
- 处理日期的逻辑放在 `js/core.js` 的日期工具中；不要在手写逻辑里混用 UTC 日期和本地日期。
- 新功能优先写在纯逻辑层，并在 `tests/core.test.cjs` 中补充测试。
- 样式变量集中在 `styles/tokens.css`。新增颜色时同时检查浅色和深色主题的对比度。
- 交互元素要保留可见的 `:focus-visible` 样式，以及可访问名称。
- 修改界面后检查 360px、390px、768px、1440px 四个宽度。
- 保持 `prefers-reduced-motion` 可用。
- 修改预缓存资源、版本号或缓存内容时，同步更新 `package.json` 版本、`js/app.js` 的 `APP_VERSION`、`index.html` 的版本号和 `sw.js` 的 `CACHE_NAME`。`npm run check` 会检查其中几项。

## 新增依赖

请先确认是否真的必要。浏览器已经提供的能力（原生弹窗、本地存储、PWA、CSS Grid 等）应优先使用。如果确实需要开发期工具，请说明用途，并确保它不进入运行时依赖。

## 提交前检查

```bash
npm run verify
npm run test:browser      # 安装了 Edge 或 Chrome 时
```

如果改动涉及空状态、任务编辑、导入导出或主题切换，建议也手动走一遍 [README](README.md) 中的检查清单。

## 提交信息

推荐使用清晰的前缀：

```text
feat: 支持从备份恢复任务
fix: 修复未来任务被计为未来 7 天的问题
docs: 更新部署说明
test: 补充导入校验测试
chore: 更新缓存版本
```

## 更新日志

用户可感知的新功能、行为变化和修复请写入 [CHANGELOG.md](CHANGELOG.md) 的「未发布」部分，或随版本发布整理到对应版本号下。

## 安全问题

不要在公开 Issue 中提交可利用的漏洞细节。请参考 [SECURITY.md](SECURITY.md)。
