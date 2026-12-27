#!/usr/bin/env node
/*
 * 课间 · 静态一致性检查
 * 不依赖任何 npm 包，检查页面引用、ID 唯一性、图标尺寸、版本号和 PWA 外壳。
 */
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const errors = [];
const passed = [];

function fail(message) {
  errors.push(message);
}

function ok(message) {
  passed.push(message);
}

async function exists(relativePath) {
  try {
    const info = await stat(resolve(ROOT, relativePath));
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

async function read(relativePath) {
  return readFile(resolve(ROOT, relativePath), "utf8");
}

function localPath(value) {
  const withoutQuery = value.split("#")[0].split("?")[0];
  if (!withoutQuery || /^(?:[a-z]+:)?\/\//i.test(withoutQuery) || withoutQuery.startsWith("mailto:")) {
    return null;
  }
  return withoutQuery.replace(/^\.\//, "");
}

function pngDimensions(buffer) {
  if (buffer.length < 24) return null;
  const signature = buffer.subarray(0, 8).toString("hex");
  if (signature !== "89504e470d0a1a0a") return null;
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

async function checkRequiredFiles() {
  const required = [
    "index.html",
    "styles/tokens.css",
    "styles/base.css",
    "styles/app.css",
    "js/theme-init.js",
    "js/core.js",
    "js/app.js",
    "manifest.webmanifest",
    "sw.js",
    "server.mjs",
    "dist/study-board-standalone.html",
    "package.json",
    "README.md",
    "SUBMISSION.md",
    "LICENSE",
    "assets/favicon.svg",
    "assets/icon.svg",
    "assets/icon-192.png",
    "assets/icon-512.png",
    "assets/apple-touch-icon.png",
  ];
  for (const file of required) {
    if (!(await exists(file))) fail(`缺少必要文件：${file}`);
  }
  if (!errors.length) ok("必要文件齐全");
}

async function checkHtml() {
  const html = await read("index.html");

  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) {
    fail(`index.html 中存在重复 ID：${[...new Set(duplicates)].join(", ")}`);
  } else {
    ok("HTML ID 唯一");
  }

  const references = [...html.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)]
    .map((match) => match[1])
    .map(localPath)
    .filter(Boolean);
  for (const reference of new Set(references)) {
    if (!(await exists(reference))) {
      fail(`HTML 引用了不存在的文件：${reference}`);
    }
  }

  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
    fail("index.html 中存在未使用外部文件的脚本，会破坏严格的内容安全策略");
  }
  if (/\son[a-z]+\s*=/i.test(html)) {
    fail("index.html 中存在内联事件属性");
  }
  if (/\sstyle\s*=/i.test(html)) {
    fail("index.html 中存在内联样式属性");
  }

  const app = await read("js/app.js");
  const referencedIds = new Set(
    [...app.matchAll(/\$\("#([\w-]+)"\)/g)].map((match) => match[1])
  );
  for (const id of referencedIds) {
    if (!ids.includes(id)) fail(`app.js 引用了 HTML 中不存在的 ID：${id}`);
  }

  if (!errors.length) ok("HTML 引用与脚本选择器一致");
}

async function checkVersions() {
  const pkg = JSON.parse(await read("package.json"));
  const app = await read("js/app.js");
  const sw = await read("sw.js");
  const html = await read("index.html");

  const appVersion = /const APP_VERSION = "([^"]+)"/.exec(app);
  if (!appVersion) fail("app.js 中缺少 APP_VERSION");
  else if (appVersion[1] !== pkg.version) {
    fail(`package.json 版本 ${pkg.version} 与 app.js 版本 ${appVersion[1]} 不一致`);
  }

  const cacheName = /const CACHE_NAME = "([^"]+)"/.exec(sw);
  if (!cacheName) fail("sw.js 中缺少 CACHE_NAME");
  else if (!cacheName[1].includes(`v${pkg.version}`)) {
    fail(`sw.js 的缓存版本 ${cacheName[1]} 未包含 v${pkg.version}`);
  }

  if (!html.includes(`v${pkg.version}`)) {
    fail(`index.html 中没有显示版本 v${pkg.version}`);
  }

  if (appVersion && cacheName && !errors.length) ok(`版本号一致：v${pkg.version}`);
}

async function checkManifest() {
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  if (!manifest.name || !manifest.short_name) fail("manifest 缺少 name 或 short_name");
  if (!manifest.start_url || !manifest.scope) fail("manifest 缺少 start_url 或 scope");
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    fail("manifest 缺少图标");
    return;
  }

  for (const icon of manifest.icons) {
    if (!(await exists(icon.src))) {
      fail(`manifest 引用了不存在的图标：${icon.src}`);
      continue;
    }
    const buffer = await readFile(resolve(ROOT, icon.src));
    const dimensions = pngDimensions(buffer);
    const expected = icon.sizes.split(" ").map((size) => size.split("x").map(Number));
    if (dimensions && expected.some(([width, height]) => width !== dimensions.width || height !== dimensions.height)) {
      fail(`图标 ${icon.src} 的实际尺寸 ${dimensions.width}x${dimensions.height} 与 manifest 中的 ${icon.sizes} 不一致`);
    }
  }

  if (Array.isArray(manifest.screenshots)) {
    for (const screenshot of manifest.screenshots) {
      if (!screenshot.src || !screenshot.sizes || !screenshot.label) {
        fail("manifest screenshot 缺少 src、sizes 或 label");
        continue;
      }
      if (!(await exists(screenshot.src))) {
        fail(`manifest 引用了不存在的截图：${screenshot.src}`);
        continue;
      }
      const buffer = await readFile(resolve(ROOT, screenshot.src));
      const dimensions = pngDimensions(buffer);
      const [width, height] = screenshot.sizes.split("x").map(Number);
      if (dimensions && (dimensions.width !== width || dimensions.height !== height)) {
        fail(
          `截图 ${screenshot.src} 的实际尺寸 ${dimensions.width}x${dimensions.height} 与 manifest 中的 ${screenshot.sizes} 不一致`
        );
      }
    }
  }

  if (Array.isArray(manifest.shortcuts)) {
    for (const shortcut of manifest.shortcuts) {
      if (!shortcut.url || !shortcut.name) fail("manifest shortcut 缺少 url 或 name");
    }
  }
  if (!errors.length) ok("manifest 与图标、截图资源一致");
}

async function checkServiceWorkerAssets() {
  const sw = await read("sw.js");
  const shellMatch = /const APP_SHELL = \[([\s\S]*?)\];/.exec(sw);
  if (!shellMatch) {
    fail("sw.js 中缺少 APP_SHELL");
    return;
  }
  const assets = [...shellMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  for (const asset of assets) {
    const file = asset === "./" ? "index.html" : localPath(asset);
    if (file && !(await exists(file))) fail(`Service Worker 预缓存了不存在的文件：${asset}`);
  }
  if (!errors.length) ok("Service Worker 预缓存清单有效");
}

async function checkGeneratedAssets() {
  for (const icon of ["assets/icon-192.png", "assets/icon-512.png", "assets/apple-touch-icon.png"]) {
    const buffer = await readFile(resolve(ROOT, icon));
    if (!pngDimensions(buffer)) fail(`${icon} 不是有效的 PNG`);
  }
  if (!errors.length) ok("PNG 图标格式有效");
}

async function checkSafety() {
  const app = await read("js/app.js");
  if (/\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/.test(app)) {
    fail("app.js 中出现了直接写入 HTML 的 API，请改用 textContent");
  } else {
    ok("用户内容通过 DOM API 写入，没有使用 innerHTML");
  }
}

async function checkStandalone() {
  const standalone = await read("dist/study-board-standalone.html");
  if (!standalone.includes('data-standalone="true"')) {
    fail("单文件版缺少 data-standalone 标记");
  }
  if (/href=["']styles\//.test(standalone) || /src=["']js\//.test(standalone)) {
    fail("单文件版仍引用了外部样式或脚本");
  }
  const inlineStyle = (standalone.match(/<style>/g) || []).length;
  const inlineScript = (standalone.match(/<script>/g) || []).length;
  if (inlineStyle < 3 || inlineScript < 3) {
    fail("单文件版没有完整内联样式和脚本");
  }
  if (!errors.length) ok("单文件版自包含，可直接双击打开");
}

await checkRequiredFiles();
await checkHtml();
await checkVersions();
await checkManifest();
await checkServiceWorkerAssets();
await checkGeneratedAssets();
await checkSafety();
await checkStandalone();

for (const line of passed) console.log(`✓ ${line}`);
for (const line of errors) console.error(`✗ ${line}`);

if (errors.length) {
  console.error(`\n检查未通过：${errors.length} 个问题。`);
  process.exit(1);
}

console.log(`\n全部检查通过（${passed.length} 项）。`);
