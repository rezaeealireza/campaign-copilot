#!/usr/bin/env node
/**
 * Minimal static preview server for the exported `out/` directory.
 * It mirrors GitHub Pages project-site hosting: the site is mounted at the
 * configured base path and asset requests below it map to the artifact root.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = resolve(ROOT, "out");
const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number.parseInt(process.env.PORT ?? "4173", 10);

function normalizeBasePath(raw) {
  const value = (raw ?? "/campaign-copilot").trim().replace(/\/+$/, "");
  if (value === "" || value === "/") return "";
  if (!value.startsWith("/") || value.includes("//") || value.includes("?") || value.includes("#")) {
    throw new Error(`Invalid NEXT_PUBLIC_BASE_PATH: "${raw}"`);
  }
  return value;
}

const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
const SITE_ROOT = BASE_PATH || "/";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

if (!existsSync(join(OUT_DIR, "index.html"))) {
  console.error("No static export found in out/. Run `pnpm build` before `pnpm preview`.");
  process.exit(1);
}

/** @param {string} filePath */
function isFile(filePath) {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * @param {import("node:http").ServerResponse} response
 * @param {number} status
 * @param {string} filePath
 * @param {boolean} headOnly
 */
function sendFile(response, status, filePath, headOnly) {
  const type = MIME_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream";
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (headOnly) {
    response.end();
    return;
  }
  createReadStream(filePath).pipe(response);
}

const server = createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method Not Allowed");
    return;
  }

  const headOnly = request.method === "HEAD";
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Bad Request");
    return;
  }

  if (BASE_PATH && pathname === BASE_PATH) {
    response.writeHead(308, { Location: `${BASE_PATH}/` });
    response.end();
    return;
  }

  if (BASE_PATH && !pathname.startsWith(`${BASE_PATH}/`)) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(`Not Found. The preview site is mounted at ${BASE_PATH}/`);
    return;
  }

  const relativeUrl = BASE_PATH ? pathname.slice(BASE_PATH.length) : pathname;
  const relativePath = relativeUrl.replace(/^\/+/, "");
  const resolvedPath = resolve(OUT_DIR, relativePath);

  if (resolvedPath !== OUT_DIR && !resolvedPath.startsWith(`${OUT_DIR}${sep}`)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  if (existsSync(resolvedPath) && statSync(resolvedPath).isDirectory()) {
    if (!pathname.endsWith("/")) {
      response.writeHead(308, { Location: `${pathname}/` });
      response.end();
      return;
    }
    const indexPath = join(resolvedPath, "index.html");
    if (isFile(indexPath)) {
      sendFile(response, 200, indexPath, headOnly);
      return;
    }
  } else if (isFile(resolvedPath)) {
    sendFile(response, 200, resolvedPath, headOnly);
    return;
  }

  const notFoundPage = join(OUT_DIR, "404.html");
  if (isFile(notFoundPage)) {
    sendFile(response, 404, notFoundPage, headOnly);
  } else {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not Found");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Campaign Copilot preview: http://${HOST}:${PORT}${SITE_ROOT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
