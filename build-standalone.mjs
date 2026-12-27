#!/usr/bin/env node
/*
 * 生成可直接双击打开的单文件版本：dist/study-board-standalone.html
 * 样式、脚本和 favicon 会全部内联，不再依赖 styles/、js/、assets/ 目录。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (relativePath) => readFileSync(resolve(ROOT, relativePath), "utf8");

function escapeScript(source) {
  return source.replace(/<\/script/gi, "<\\/script");
}

let html = read("index.html");
html = html.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-standalone="true">');

html = html.replace(/\s*<link rel="manifest"[^>]*>\s*/g, "\n");
html = html.replace(/\s*<link rel="apple-touch-icon"[^>]*>\s*/g, "\n");

const favicon = Buffer.from(read("assets/favicon.svg"), "utf8").toString("base64");
html = html.replace(
  /\s*<link rel="icon"[^>]*>\s*/,
  `\n    <link rel="icon" href="data:image/svg+xml;base64,${favicon}" />\n`
);

html = html.replace(
  /\s*<link rel="stylesheet" href="(styles\/[^"]+)" \/>/g,
  (_, file) => `\n    <style>\n${read(file)}\n    </style>`
);

html = html.replace(
  /\s*<script src="(js\/[^"]+)"><\/script>/g,
  (_, file) => `\n    <script>\n${escapeScript(read(file))}\n    </script>`
);

const outputDir = resolve(ROOT, "dist");
mkdirSync(outputDir, { recursive: true });
const outputPath = resolve(outputDir, "study-board-standalone.html");
writeFileSync(outputPath, html, "utf8");
console.log(`已生成单文件版：${outputPath}`);
