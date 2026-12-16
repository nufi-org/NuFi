import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const PORT = 3000;
const HOST = "0.0.0.0";
const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, "dist");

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

const resolveDistFile = (pathname) => {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const normalized = decoded.replace(/^\/+/, "");
  const hasExtension = Boolean(path.extname(normalized));
  const isAssetPath =
    normalized.startsWith("_expo/") || normalized.startsWith("assets/");
  const candidates = [];

  if (!normalized) {
    candidates.push("index.html");
  } else {
    candidates.push(normalized);
    if (!hasExtension && !isAssetPath) {
      candidates.push(`${normalized}.html`);
      candidates.push(path.join(normalized, "index.html"));
      candidates.push("index.html");
    }
  }

  for (const rel of candidates) {
    const abs = path.resolve(DIST_DIR, rel);
    if (abs !== DIST_DIR && !abs.startsWith(DIST_DIR + path.sep)) {
      continue;
    }
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return abs;
    }
  }

  return null;
};

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  const filePath = resolveDistFile(reqUrl.pathname);

  if (!filePath) {
    if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
      res.writeHead(503, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache",
      });
      res.end(
        '<!doctype html><html><head><meta charset="utf-8"><title>NuFi</title></head><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">NuFi web bundle is not built yet. Run npm run build directly.</body></html>',
      );
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  res.writeHead(200, {
    "Content-Type": contentType,
    ...(ext === ".html" ? { "Cache-Control": "no-cache" } : {}),
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Expo web preview serving ${DIST_DIR} on http://${HOST}:${PORT}`);
});
