#!/usr/bin/env node
/*
 * 课间 · 本地静态服务器
 * 无第三方依赖，适合本地预览和局域网调试。
 *   node server.mjs
 *   node server.mjs --port 8000 --host 0.0.0.0
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const args = process.argv.slice(2);

function argValue(name, fallback) {
  const index = args.indexOf(name);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  const inline = args.find((argument) => argument.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  return fallback;
}

const rawPort = process.env.PORT || argValue("--port", "4173");
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`无效的端口：${rawPort}`);
  process.exit(1);
}
const host = process.env.HOST || argValue("--host", "127.0.0.1");

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".txt", "text/plain; charset=utf-8"],
  [".md", "text/markdown; charset=utf-8"],
]);

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'sha256-PAakmpoXxdS0OBlCIzcldMgC4DJfeDHlcDkK/KT/3m4=' 'sha256-HId8oPUhD1vzDA8SQAoREVB9mJkmmq0mI7m8QSVqANk=' 'sha256-sgSc16XNrufAnbu3z4HaqlE1txjrScMowON8L1rscyo='; script-src 'self' 'sha256-Le1bu8IpYx/XUV/vFJhAl/XQv8GsAzBDwO83SViDIdo=' 'sha256-c1TZTVYuw3dAUvPCwflAW53Uz1lyhYO8lihxezBToJs=' 'sha256-6uWBExJjPFN+OLu66qU9vpDOyrvGGQaGwww184WXIJ0='; connect-src 'self'; manifest-src 'self'; worker-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function sendHead(response, status, contentType, length) {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": length,
    "Cache-Control": "no-store",
  });
}

const server = createServer(async (request, response) => {
  const method = request.method || "GET";
  if (method !== "GET" && method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD", ...SECURITY_HEADERS });
    response.end("Method Not Allowed");
    return;
  }

  let pathname;
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400, SECURITY_HEADERS);
    response.end("Bad Request");
    return;
  }

  if (pathname.includes("\0")) {
    response.writeHead(400, SECURITY_HEADERS);
    response.end("Bad Request");
    return;
  }

  let filePath = resolve(ROOT, `.${normalize(pathname)}`);
  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${sep}`)) {
    response.writeHead(403, SECURITY_HEADERS);
    response.end("Forbidden");
    return;
  }

  try {
    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = join(filePath, "index.html");
      info = await stat(filePath);
    }
    if (!info.isFile()) {
      response.writeHead(404, SECURITY_HEADERS);
      response.end("Not Found");
      return;
    }

    const contentType = MIME_TYPES.get(extname(filePath).toLowerCase()) || "application/octet-stream";
    sendHead(response, 200, contentType, info.size);
    if (method === "HEAD") {
      response.end();
      return;
    }
    response.end(await readFile(filePath));
  } catch (error) {
    if (error && (error.code === "ENOENT" || error.code === "ENOTDIR")) {
      response.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not Found");
      return;
    }
    console.error(error);
    response.writeHead(500, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    response.end("Internal Server Error");
  }
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`端口 ${port} 已被占用，请换一个端口：node server.mjs --port 8001`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  const shownHost = host === "0.0.0.0" ? "localhost" : host;
  console.log(`课间已启动：http://${shownHost}:${port}`);
  console.log("按 Ctrl+C 停止服务器。");
});
