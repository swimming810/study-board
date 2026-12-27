#!/usr/bin/env node
/*
 * 课间 · 真实浏览器冒烟测试（可选）
 * 启动本地服务器和 Edge/Chrome，通过 DevTools Protocol 检查关键交互。
 * 不依赖任何 npm 包，需要本机安装 Edge 或 Chrome。
 *
 *   npm run test:browser
 *   npm run test:browser -- --screenshots
 *
 * 浏览器可能位于非默认位置时，用 BROWSER_PATH 环境变量指定。
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const TAKE_SCREENSHOTS = process.argv.includes("--screenshots");
const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter(Boolean);
const browserPath = BROWSER_CANDIDATES.find((candidate) => existsSync(candidate));

if (!browserPath) {
  console.log("未找到 Edge / Chrome，已跳过真实浏览器冒烟测试。");
  process.exit(0);
}

const passed = [];
function check(condition, message) {
  if (!condition) throw new Error(message);
  passed.push(message);
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });
}

async function waitForHttp(url, timeout = 20000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeout) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      /* 继续等待服务器启动。 */
    }
    await delay(150);
  }
  throw new Error(`服务器没有在 ${timeout}ms 内响应：${url}`);
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.waiters = new Map();
    this.events = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
        else pending.resolve(message.result);
        return;
      }
      if (message.method) {
        this.events.push(message);
        const list = this.waiters.get(message.method);
        if (list && list.length) list.shift()(message.params);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolveCommand, reject) => {
      this.pending.set(id, { resolve: resolveCommand, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  waitFor(method, timeout = 20000) {
    return new Promise((resolveEvent, reject) => {
      const timer = setTimeout(() => reject(new Error(`等待 ${method} 超时`)), timeout);
      const list = this.waiters.get(method) || [];
      list.push((params) => {
        clearTimeout(timer);
        resolveEvent(params);
      });
      this.waiters.set(method, list);
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text ||
          "页面脚本执行失败"
      );
    }
    return result.result.value;
  }

  async json(expression) {
    return JSON.parse(await this.evaluate(`JSON.stringify(${expression})`));
  }
}

async function launchBrowser(port, profile) {
  const argumentsList = [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--remote-allow-origins=*",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--window-size=1440,1024",
    "about:blank",
  ];
  if (process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0) {
    argumentsList.unshift("--no-sandbox");
  }
  const child = spawn(browserPath, argumentsList, { stdio: "ignore" });
  await waitForHttp(`http://127.0.0.1:${port}/json/version`);
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const page = targets.find((target) => target.type === "page");
  if (!page) throw new Error("没有找到可用的浏览器页面。");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => {
    socket.addEventListener("open", resolveOpen, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  return { child, socket, cdp: new Cdp(socket) };
}

async function main() {
  const serverPort = await freePort();
  const debugPort = await freePort();
  const profile = resolve(ROOT, ".tmp", `browser-profile-${Date.now()}`);
  const screenshotsDir = resolve(ROOT, "docs", "screenshots");
  await mkdir(profile, { recursive: true });
  if (TAKE_SCREENSHOTS) await mkdir(screenshotsDir, { recursive: true });

  const serverProcess = spawn(
    process.execPath,
    ["server.mjs", "--port", String(serverPort)],
    { cwd: ROOT, stdio: "ignore" }
  );
  await waitForHttp(`http://127.0.0.1:${serverPort}/`);

  let browser;
  try {
    browser = await launchBrowser(debugPort, profile);
    const { cdp } = browser;
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");

    const initialLoad = cdp.waitFor("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/?demo=1` });
    await initialLoad;
    await delay(1600);

    const initial = await cdp.json(`({
      href: location.href,
      tasks: document.querySelectorAll('#task-list > .task').length,
      total: document.getElementById('stat-total')?.textContent,
      theme: document.documentElement.dataset.theme,
      stored: Boolean(localStorage.getItem('study-board-v3'))
    })`);
    check(initial.tasks === 6, "示例数据成功加载 6 项任务");
    check(initial.total === "6", "本周概览同步显示任务总数");
    check(initial.stored, "任务已写入 localStorage");
    check(initial.href.endsWith("/"), "示例参数在加载后已从地址栏清理");

    const serviceWorker = await cdp.evaluate(`
      (async () => {
        if (!('serviceWorker' in navigator)) return { supported: false };
        const registration = await navigator.serviceWorker.ready;
        return {
          supported: true,
          state: registration.active ? registration.active.state : 'none',
          cacheNames: await caches.keys()
        };
      })()
    `);
    check(serviceWorker.supported, "浏览器支持 Service Worker");
    check(serviceWorker.state === "activated", "Service Worker 已激活");
    check(
      serviceWorker.cacheNames.some((name) => name.includes("study-board-v3")),
      "PWA 应用外壳已写入缓存"
    );
    check(
      await cdp.evaluate("Boolean(navigator.serviceWorker.controller)"),
      "页面已由 Service Worker 接管"
    );

    const manifest = await cdp.send("Page.getAppManifest");
    check(manifest.url.endsWith("/manifest.webmanifest"), "浏览器读取到了 PWA manifest");
    check(manifest.errors.length === 0, "PWA manifest 没有解析错误");

    const overflowingWidths = [];
    for (const width of [320, 360, 390, 768, 1024]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: width <= 480,
      });
      await delay(250);
      const metrics = await cdp.json(`({
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth
      })`);
      if (metrics.scrollWidth > metrics.innerWidth + 1) {
        overflowingWidths.push(`${width}px / ${metrics.scrollWidth}px`);
      }
    }
    check(
      overflowingWidths.length === 0,
      `320–1024px 宽度下没有横向溢出${overflowingWidths.length ? `：${overflowingWidths.join(", ")}` : ""}`
    );

    await setViewport(cdp, 390, 844, true);
    check(
      (await cdp.evaluate("getComputedStyle(document.getElementById('filter-fields')).display")) === "none",
      "移动端默认收起高级筛选"
    );
    await cdp.evaluate("document.getElementById('filter-toggle').click()");
    await delay(200);
    check(
      (await cdp.evaluate("getComputedStyle(document.getElementById('filter-fields')).display")) !== "none",
      "移动端可展开高级筛选"
    );
    await cdp.evaluate("document.getElementById('filter-toggle').click()");
    await delay(200);
    check(
      (await cdp.evaluate("getComputedStyle(document.getElementById('filter-fields')).display")) === "none",
      "移动端可再次收起高级筛选"
    );

    await setViewport(cdp, 1440, 1024, false);

    await reloadWithTheme(cdp, "light");
    if (TAKE_SCREENSHOTS) {
      await setViewport(cdp, 1440, 1024, false);
      await capture(cdp, resolve(screenshotsDir, "desktop-light.png"));
      await reloadWithTheme(cdp, "dark");
      await setViewport(cdp, 1440, 1024, false);
      await capture(cdp, resolve(screenshotsDir, "desktop-dark.png"));
      await reloadWithTheme(cdp, "light");
      await setViewport(cdp, 390, 844, true);
      await capture(cdp, resolve(screenshotsDir, "mobile-light.png"));
      await setViewport(cdp, 1440, 1024, false);
    }

    await cdp.evaluate("document.getElementById('new-task').click()");
    await delay(250);
    check(
      await cdp.evaluate("document.getElementById('task-dialog').open"),
      "点击“新建任务”会打开任务编辑器"
    );
    check(
      (await cdp.evaluate("document.activeElement?.id")) === "task-title",
      "任务编辑器打开后聚焦任务名称"
    );

    await cdp.evaluate("document.getElementById('task-submit').click()");
    await delay(150);
    const emptyError = await cdp.evaluate("document.getElementById('task-title-error').textContent");
    check(emptyError.includes("请填写任务名称"), "空标题提交会显示校验错误");
    check(
      await cdp.evaluate("document.getElementById('task-dialog').open"),
      "校验失败时任务编辑器保持打开"
    );

    await cdp.evaluate(`(() => {
      const title = document.getElementById('task-title');
      title.value = '浏览器测试任务';
      title.dispatchEvent(new Event('input', { bubbles: true }));
      const notes = document.getElementById('task-notes');
      notes.value = '由自动化冒烟测试创建';
      notes.dispatchEvent(new Event('input', { bubbles: true }));
      const subject = document.getElementById('task-subject');
      subject.value = '浏览器测试科目';
      subject.dispatchEvent(new Event('input', { bubbles: true }));
      const priority = document.querySelector('input[name="priority"][value="high"]');
      priority.checked = true;
      priority.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('task-submit').click();
    })()`);
    await delay(350);
    check(
      !(await cdp.evaluate("document.getElementById('task-dialog').open")),
      "保存任务后编辑器关闭"
    );
    check((await taskCount(cdp)) === 7, "新任务出现在任务列表中");
    check((await taskCount(cdp, "浏览器测试任务")) === 1, "新任务标题正确");
    check(
      (await cdp.evaluate(
        "(() => { const node = [...document.querySelectorAll('#task-list .task')].find((item) => item.querySelector('.task__title').textContent === '浏览器测试任务'); return node?.querySelector('.task__subject-text')?.textContent; })()"
      )) === "浏览器测试科目",
      "新任务显示科目标签"
    );

    await reloadPage(cdp);
    check((await taskCount(cdp, "浏览器测试任务")) === 1, "刷新页面后新任务仍然存在");

    await cdp.evaluate(`(() => {
      const search = document.getElementById('search');
      search.value = '浏览器测试';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await delay(200);
    check((await cdp.evaluate("document.querySelectorAll('#task-list > .task').length")) === 1, "搜索只保留匹配任务");
    check(
      (await cdp.evaluate("document.querySelectorAll('#task-list mark.search-hit').length")) >= 1,
      "搜索关键词在任务标题中高亮"
    );
    await cdp.evaluate("document.getElementById('clear-search').click()");
    await delay(150);
    check((await taskCount(cdp)) === 7, "清除搜索后恢复全部任务");

    await cdp.evaluate("document.querySelector('.week-day--today').click()");
    await delay(250);
    check((await taskCount(cdp)) === 1, "点击本周日期后只显示当天的任务");
    check(
      (await cdp.evaluate("document.getElementById('active-filter-summary').textContent")).includes("正在查看"),
      "日期筛选会在列表中显示当前查看日期"
    );
    await cdp.evaluate("document.querySelector('.week-day--today').click()");
    await delay(200);
    check((await taskCount(cdp)) === 7, "再次点击日期可取消日期筛选");

    await cdp.evaluate(`(() => {
      const subject = document.getElementById('filter-subject');
      subject.value = '浏览器测试科目';
      subject.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await delay(200);
    check((await taskCount(cdp)) === 1, "科目筛选只保留该科目的任务");
    await cdp.evaluate("document.getElementById('reset-filters').click()");
    await delay(200);
    check((await taskCount(cdp)) === 7, "重置筛选后恢复全部任务");

    await cdp.evaluate(`(() => {
      const node = [...document.querySelectorAll('#task-list .task')].find(
        (item) => item.querySelector('.task__title').textContent === '浏览器测试任务'
      );
      node.querySelector('.task__checkbox').click();
    })()`);
    await delay(200);
    check(
      (await cdp.evaluate(`(() => {
        const node = [...document.querySelectorAll('#task-list .task')].find(
          (item) => item.querySelector('.task__title').textContent === '浏览器测试任务'
        );
        return node.classList.contains('task--completed');
      })()`)) === true,
      "勾选任务会切换完成状态"
    );

    await cdp.evaluate(`(() => {
      const node = [...document.querySelectorAll('#task-list .task')].find(
        (item) => item.querySelector('.task__title').textContent === '浏览器测试任务'
      );
      node.querySelector('[data-action="edit"]').click();
    })()`);
    await delay(250);
    check(await cdp.evaluate("document.getElementById('task-dialog').open"), "编辑按钮会打开任务编辑器");
    await cdp.evaluate(`(() => {
      const title = document.getElementById('task-title');
      title.value = '浏览器测试任务（已编辑）';
      title.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('task-submit').click();
    })()`);
    await delay(350);
    check((await taskCount(cdp, "浏览器测试任务（已编辑）")) === 1, "编辑任务后标题即时更新");

    await cdp.evaluate(`(() => {
      const node = [...document.querySelectorAll('#task-list .task')].find(
        (item) => item.querySelector('.task__title').textContent === '浏览器测试任务（已编辑）'
      );
      node.querySelector('[data-action="delete"]').click();
    })()`);
    await delay(250);
    check((await taskCount(cdp)) === 6, "删除任务后列表数量减少");
    await cdp.evaluate("document.querySelector('.toast__action').click()");
    await delay(300);
    check((await taskCount(cdp, "浏览器测试任务（已编辑）")) === 1, "撤销删除后任务恢复");

    const themeBefore = await cdp.evaluate("document.documentElement.dataset.theme");
    await cdp.evaluate("document.getElementById('theme-toggle').click()");
    await delay(200);
    const themeAfter = await cdp.evaluate("document.documentElement.dataset.theme");
    check(themeBefore !== themeAfter, "主题按钮会在浅色和深色之间切换");
    check(
      (await cdp.evaluate(
        "JSON.parse(localStorage.getItem('study-board-v3')).preferences.theme"
      )) === themeAfter,
      "主题选择会持久化到本地存储"
    );

    await cdp.evaluate("document.getElementById('open-data').click()");
    await delay(200);
    check(await cdp.evaluate("document.getElementById('data-dialog').open"), "数据按钮会打开设置对话框");
    await cdp.evaluate("document.querySelector('#data-dialog [data-close-dialog]').click()");
    await delay(150);
    check(
      !(await cdp.evaluate("document.getElementById('data-dialog').open")),
      "设置对话框可以正常关闭"
    );

    await cdp.evaluate(
      "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))"
    );
    await delay(200);
    check(await cdp.evaluate("document.getElementById('task-dialog').open"), "快捷键 N 可以打开任务编辑器");
    await cdp.evaluate("document.querySelector('#task-dialog [data-close-dialog]').click()");
    await delay(150);

    await cdp.evaluate("document.getElementById('open-data').click()");
    await delay(200);
    await cdp.evaluate("document.getElementById('clear-all').click()");
    await delay(250);
    check(
      await cdp.evaluate("document.getElementById('confirm-dialog').open"),
      "清空看板会先弹出确认对话框"
    );
    await cdp.evaluate("document.getElementById('confirm-submit').click()");
    await delay(350);
    check((await taskCount(cdp)) === 0, "确认后所有任务被清空");
    check(
      !(await cdp.evaluate("document.getElementById('data-dialog').open")),
      "清空后设置对话框关闭"
    );
    await cdp.evaluate("document.querySelector('.toast__action').click()");
    await delay(300);
    check((await taskCount(cdp)) === 7, "清空操作可以从通知中撤销");

    const errors = collectErrors(cdp.events);
    check(errors.length === 0, `浏览器控制台没有运行时错误${errors.length ? `：${errors.join(" | ")}` : ""}`);

    await cdp.send("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
      connectionType: "none",
    });
    const offlineLoad = cdp.waitFor("Page.loadEventFired");
    await cdp.send("Page.navigate", {
      url: `http://127.0.0.1:${serverPort}/index.html`,
    });
    await offlineLoad;
    await delay(900);
    const offline = await cdp.json(`({
      tasks: document.querySelectorAll('#task-list > .task').length,
      title: document.title
    })`);
    check(offline.tasks === 7, "断网后导航仍能打开缓存的看板");
    check(offline.title.includes("课间"), "离线页面标题正常");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
      connectionType: "none",
    });
    await delay(200);

    const dataToolsMarker = cdp.events.length;
    await cdp.evaluate("document.getElementById('open-data').click()");
    await delay(200);
    await cdp.evaluate(`(() => {
      window.__originalAnchorClick = HTMLAnchorElement.prototype.click;
      window.__originalCreateObjectURL = URL.createObjectURL;
      window.__exportCapture = {};
      HTMLAnchorElement.prototype.click = function () {
        window.__exportCapture.download = this.download;
      };
      URL.createObjectURL = (blob) => {
        window.__exportBlob = blob;
        return window.__originalCreateObjectURL(blob);
      };
      document.getElementById('export-data').click();
    })()`);
    await delay(250);
    const exported = await cdp.evaluate(`(async () => {
      const payload = JSON.parse(await window.__exportBlob.text());
      const result = {
        download: window.__exportCapture.download,
        app: payload.app,
        schemaVersion: payload.schemaVersion,
        count: payload.tasks.length
      };
      HTMLAnchorElement.prototype.click = window.__originalAnchorClick;
      URL.createObjectURL = window.__originalCreateObjectURL;
      return JSON.stringify(result);
    })()`);
    const exportInfo = JSON.parse(exported);
    check(exportInfo.download.startsWith("study-board-backup-"), "导出按钮生成带日期的 JSON 文件名");
    check(exportInfo.app === "study-board" && exportInfo.count === 7, "导出内容包含全部 7 项任务");
    check(
      !(await cdp.evaluate("document.getElementById('data-dialog').open")),
      "导出完成后设置对话框关闭"
    );

    await cdp.evaluate("document.getElementById('open-data').click()");
    await delay(200);
    await cdp.evaluate(`(() => {
      const raw = JSON.parse(localStorage.getItem('study-board-v3') || '{}');
      const payload = {
        app: 'study-board',
        schemaVersion: 3,
        exportedAt: new Date().toISOString(),
        tasks: raw.tasks.slice(0, 2)
      };
      const file = new File([JSON.stringify(payload)], 'e2e-backup.json', {
        type: 'application/json'
      });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const input = document.getElementById('import-file');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await delay(350);
    check(
      await cdp.evaluate("document.getElementById('confirm-dialog').open"),
      "导入备份会先弹出确认对话框"
    );
    await cdp.evaluate("document.getElementById('confirm-submit').click()");
    await delay(400);
    check((await taskCount(cdp)) === 2, "确认后导入任务替换当前任务列表");
    check(
      !(await cdp.evaluate("document.getElementById('data-dialog').open")),
      "导入完成后设置对话框关闭"
    );
    check(
      collectErrors(cdp.events.slice(dataToolsMarker)).length === 0,
      "导入导出流程没有运行时错误"
    );

    const migrationMarker = cdp.events.length;
    const migrationLoad = cdp.waitFor("Page.loadEventFired");
    await cdp.evaluate(`(() => {
      localStorage.clear();
      localStorage.setItem('study-board-v2', JSON.stringify({
        schemaVersion: 2,
        tasks: [
          {
            id: 'legacy-v2',
            title: '旧版任务',
            notes: '迁移测试',
            dueDate: null,
            priority: 'medium',
            completed: false,
            createdAt: '2026-12-01T08:00:00.000Z',
            updatedAt: '2026-12-01T08:00:00.000Z',
            completedAt: null
          }
        ],
        preferences: { theme: 'light' }
      }));
      location.reload();
    })()`);
    await migrationLoad;
    await delay(1300);
    const migrated = await cdp.json(`({
      tasks: document.querySelectorAll('#task-list > .task').length,
      title: document.querySelector('#task-list .task__title')?.textContent,
      subjectHidden: document.querySelector('#task-list .task__subject')?.hidden,
      theme: document.documentElement.dataset.theme,
      storedV3: Boolean(localStorage.getItem('study-board-v3')),
      legacyV2Gone: localStorage.getItem('study-board-v2') === null
    })`);
    check(migrated.tasks === 1, "v2 数据会自动迁移到 v3");
    check(migrated.title === "旧版任务", "迁移后的任务保持原内容");
    check(migrated.subjectHidden === true, "旧任务未设置科目时会保持无标签状态");
    check(migrated.theme === "light", "v2 的主题偏好会在迁移时保留");
    check(migrated.storedV3, "迁移结果会立即写入 v3 存储键");
    check(migrated.legacyV2Gone, "迁移成功后清理旧的 v2 存储键");
    check(
      collectErrors(cdp.events.slice(migrationMarker)).length === 0,
      "v2 数据迁移流程没有运行时错误"
    );

    const standaloneMarker = cdp.events.length;
    const standaloneUrl = `${pathToFileURL(resolve(ROOT, "dist", "study-board-standalone.html")).href}?demo=1`;
    const standaloneLoad = cdp.waitFor("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: standaloneUrl });
    await standaloneLoad;
    await delay(1300);
    const standalone = await cdp.json(`({
      tasks: document.querySelectorAll('#task-list > .task').length,
      brandWidth: getComputedStyle(document.querySelector('.brand__mark')).width,
      standalone: document.documentElement.dataset.standalone
    })`);
    check(standalone.tasks === 6, "单文件版双击打开即可加载示例任务");
    check(standalone.brandWidth === "40px", "单文件版内联样式正常生效");
    check(standalone.standalone === "true", "单文件版会跳过 Service Worker 注册");
    check(
      collectErrors(cdp.events.slice(standaloneMarker)).length === 0,
      "单文件版没有运行时错误"
    );

    console.log("浏览器冒烟测试通过：");
    for (const message of passed) console.log(`  ✓ ${message}`);
    if (TAKE_SCREENSHOTS) console.log("截图已写入 docs/screenshots/。");
  } finally {
    try {
      if (browser) {
        await browser.cdp.send("Browser.close").catch(() => {});
      }
    } catch {
      /* 浏览器可能已经退出。 */
    }
    if (browser) browser.child.kill();
    serverProcess.kill();
    await delay(700);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

async function setViewport(cdp, width, height, mobile) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
  });
  await delay(350);
}

async function capture(cdp, file) {
  await cdp.evaluate("window.scrollTo(0, 0)");
  await delay(200);
  const { data } = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
  });
  await writeFile(file, Buffer.from(data, "base64"));
}

async function reloadWithTheme(cdp, theme) {
  const loaded = cdp.waitFor("Page.loadEventFired");
  await cdp.evaluate(`(() => {
    const raw = JSON.parse(localStorage.getItem('study-board-v3') || '{}');
    raw.preferences = { theme: '${theme}' };
    localStorage.setItem('study-board-v3', JSON.stringify(raw));
    location.reload();
  })()`);
  await loaded;
  await delay(1200);
}

async function reloadPage(cdp) {
  const loaded = cdp.waitFor("Page.loadEventFired");
  await cdp.evaluate("location.reload()");
  await loaded;
  await delay(1200);
}

async function taskCount(cdp, title) {
  const expression = title
    ? `(() => [...document.querySelectorAll('#task-list .task__title')].filter((node) => node.textContent === ${JSON.stringify(title)}).length)()`
    : "document.querySelectorAll('#task-list > .task').length";
  return cdp.evaluate(expression);
}

function collectErrors(events) {
  return events
    .filter((event) => {
      if (event.method === "Runtime.exceptionThrown") return true;
      if (event.method === "Runtime.consoleAPICalled") return event.params.type === "error";
      if (event.method === "Log.entryAdded") return event.params.entry.level === "error";
      return false;
    })
    .map((event) => {
      if (event.method === "Runtime.exceptionThrown") {
        return event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text;
      }
      if (event.method === "Runtime.consoleAPICalled") {
        return event.params.args.map((argument) => argument.value || argument.description).join(" ");
      }
      return event.params.entry.text;
    });
}

main().catch((error) => {
  console.error(`浏览器冒烟测试失败：${error.message}`);
  if (passed.length) {
    console.error("在此之前已通过：");
    for (const message of passed) console.error(`  ✓ ${message}`);
  }
  process.exitCode = 1;
});
