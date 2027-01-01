// External headless Chromium discovery and DOM fetching (fallback only).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const CANDIDATE_BINARIES = [
  "chromium",
  "chromium-browser",
  "google-chrome",
  "google-chrome-stable",
  "chrome",
  "chrome-headless-shell",
];

const PLAYWRIGHT_CACHE = path.join(os.homedir(), ".cache", "ms-playwright");
const PUPPETEER_CACHE = path.join(os.homedir(), ".cache", "puppeteer");

function isExecutable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function findInDir(dir, depth = 4) {
  if (depth <= 0 || !fs.existsSync(dir)) return null;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findInDir(full, depth - 1);
      if (nested) return nested;
    } else if (CANDIDATE_BINARIES.includes(entry.name) && isExecutable(full)) {
      return full;
    }
  }
  return null;
}

/** Locate an installed Chromium-family executable. Returns null when absent. */
export function findChromiumExecutable() {
  const fromEnv = process.env.CHROMIUM_PATH || process.env.CHROME_PATH;
  if (fromEnv && isExecutable(fromEnv)) return fromEnv;
  const bins = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  for (const bin of bins) {
    for (const name of CANDIDATE_BINARIES) {
      const full = path.join(bin, name);
      if (isExecutable(full)) return full;
    }
  }
  for (const cache of [PLAYWRIGHT_CACHE, PUPPETEER_CACHE]) {
    const found = findInDir(cache);
    if (found) return found;
  }
  return null;
}

/**
 * Install a headless Chromium shell into a local cache directory.
 * Authorized only as a fallback when direct fetch is insufficient or blocked.
 */
export function installChromium({ cacheDir = PLAYWRIGHT_CACHE, timeoutMs = 300_000 } = {}) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const result = spawnSync(
    "npx",
    [
      "--yes",
      "@puppeteer/browsers",
      "install",
      "chrome-headless-shell@stable",
      "--path",
      cacheDir,
    ],
    { encoding: "utf8", timeout: timeoutMs },
  );
  if (result.status !== 0) {
    throw new Error(`chromium install failed: ${(result.stderr || result.error?.message || "").trim()}`);
  }
  const executable = findInDir(cacheDir);
  if (!executable) throw new Error("chromium install finished without an executable");
  return executable;
}

/** Load a public page DOM with headless Chromium. */
export function dumpDom(executable, url, { timeoutMs = 20_000, maxBytes = 400_000 } = {}) {
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-background-networking",
    "--virtual-time-budget=8000",
    "--user-agent=NufiDishPipeline/2.2 (research; local nutrition catalog)",
    "--dump-dom",
    url,
  ];
  const result = spawnSync(executable, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: maxBytes * 4,
  });
  if (result.error) throw new Error(`chromium launch failed: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`chromium exited with code ${result.status}`);
  }
  const html = String(result.stdout ?? "").slice(0, maxBytes);
  if (!html.trim()) throw new Error("chromium returned empty DOM");
  return html;
}
