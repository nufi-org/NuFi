import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createGzip } from "node:zlib";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, "dist");

let buildProcess = null;
let lastBuildError = null;

const ensureWebBuild = () => {
  if (fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    return;
  }
  if (buildProcess) {
    return;
  }
  lastBuildError = null;
  buildProcess = spawn(process.execPath, [path.resolve(ROOT_DIR, "node_modules/expo/bin/cli"), "export", "--platform", "web"], {
    cwd: ROOT_DIR,
    stdio: "inherit",
  });
  buildProcess.on("exit", (code) => {
    if (code !== 0) {
      lastBuildError = `Web bundle build exited with code ${code ?? "unknown"}.`;
      console.error(lastBuildError);
    }
    buildProcess = null;
  });
  buildProcess.on("error", (err) => {
    lastBuildError = err.message;
    console.error("Failed to start web bundle build:", err);
    buildProcess = null;
  });
};

const MIME_TYPES = {
  ".bin": "application/octet-stream",
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".otf": "font/otf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".tflite": "application/octet-stream",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const COMPRESSIBLE_EXTENSIONS = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".mjs",
]);

const buildDistCandidates = (normalized) => {
  if (!normalized) return ["index.html"];
  const hasExtension = Boolean(path.extname(normalized));
  const isAssetPath =
    normalized.startsWith("_expo/") || normalized.startsWith("assets/");
  if (hasExtension || isAssetPath) return [normalized];
  return [
    normalized,
    `${normalized}.html`,
    path.join(normalized, "index.html"),
    "index.html",
  ];
};

const isInsideDist = (abs) =>
  abs === DIST_DIR || abs.startsWith(DIST_DIR + path.sep);

const isExistingFile = (abs) =>
  fs.existsSync(abs) && fs.statSync(abs).isFile();

const resolveDistFile = (pathname) => {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const normalized = decoded.replace(/^\/+/, "");
  for (const rel of buildDistCandidates(normalized)) {
    const abs = path.resolve(DIST_DIR, rel);
    if (!isInsideDist(abs)) continue;
    if (isExistingFile(abs)) return abs;
  }
  return null;
};

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  const filePath = resolveDistFile(reqUrl.pathname);

  if (!filePath) {
    if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
      ensureWebBuild();
      const message = lastBuildError
        ? `Unable to build NuFi web bundle: ${lastBuildError}`
        : "Building NuFi web preview... This page will refresh automatically.";
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(
        `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>NuFi</title></head><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px">${message}</body></html>`,
      );
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const acceptsGzip = (req.headers["accept-encoding"] ?? "")
    .split(",")
    .some((encoding) => encoding.trim().split(";")[0] === "gzip");
  const shouldCompress =
    acceptsGzip && COMPRESSIBLE_EXTENSIONS.has(ext);

  res.writeHead(200, {
    "Content-Type": contentType,
    ...(shouldCompress
      ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" }
      : {}),
    ...(ext === ".html" ? { "Cache-Control": "no-cache" } : {}),
  });
  const fileStream = fs.createReadStream(filePath);
  if (shouldCompress) {
    fileStream.pipe(createGzip()).pipe(res);
  } else {
    fileStream.pipe(res);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Expo web preview serving ${DIST_DIR} on http://${HOST}:${PORT}`);
  ensureWebBuild();
});
