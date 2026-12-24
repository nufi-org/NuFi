import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "dist");
const BASELINE_PATH = path.join(ROOT, "scripts", "bundle-baseline.json");
const UPDATE_BASELINE = process.argv.includes("--update-baseline");

const collectFiles = (dir) => {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
};

const routeExistsInDist = (route) => {
  const clean = route.replace(/^\/+/, "");
  const candidates =
    clean.length === 0
      ? [path.join(DIST_DIR, "index.html")]
      : [
          path.join(DIST_DIR, `${clean}.html`),
          path.join(DIST_DIR, clean, "index.html"),
        ];
  return candidates.some((candidate) => fs.existsSync(candidate));
};

const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

if (!fs.existsSync(BASELINE_PATH)) {
  console.error(`Bundle smoke FAILED: missing baseline file ${BASELINE_PATH}`);
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"));
const allFiles = collectFiles(DIST_DIR);

if (allFiles.length === 0) {
  console.error("Bundle smoke FAILED: dist/ is missing or empty. Run `npm run build` first.");
  process.exit(1);
}

const htmlFiles = allFiles.filter((f) => f.endsWith(".html"));
const jsFiles = allFiles.filter((f) => f.includes(`${path.sep}_expo${path.sep}static${path.sep}js${path.sep}`) && f.endsWith(".js"));
const distBytes = allFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
const jsBytes = jsFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
const routeCount = htmlFiles.length;

const errors = [];

for (const route of baseline.criticalRoutes ?? []) {
  if (!routeExistsInDist(route)) {
    errors.push(`Missing critical exported route in dist/: ${route}`);
  }
}

if (jsFiles.length === 0) {
  errors.push("Missing exported web JS bundles under dist/_expo/static/js/");
}

// Verify en/ar locale source files and exported bundle markers
const enLocalePath = path.join(ROOT, "src/i18n/locales/en.ts");
const arLocalePath = path.join(ROOT, "src/i18n/locales/ar.ts");
if (!fs.existsSync(enLocalePath) || !fs.existsSync(arLocalePath)) {
  errors.push("Missing src/i18n/locales/en.ts or ar.ts source locale asset");
}

const combinedJs = jsFiles
  .map((f) => fs.readFileSync(f, "utf8"))
  .join("\n");

for (const [lang, markers] of Object.entries(baseline.requiredLocaleMarkers ?? {})) {
  for (const marker of markers) {
    if (!combinedJs.includes(marker)) {
      errors.push(`Exported web JS missing ${lang} locale marker: "${marker}"`);
    }
  }
}

// Verify exported JS contains Arabic script (raw UTF-8 or minified \u06xx escapes)
const hasArabicRaw = /[\u0600-\u06FF]{3,}/.test(combinedJs);
const hasArabicEscaped = /(?:\\u06[0-9a-fA-F]{2}){3,}/.test(combinedJs);
if (!hasArabicRaw && !hasArabicEscaped) {
  errors.push("Exported web JS missing Arabic (RTL) locale strings");
}

if (UPDATE_BASELINE && errors.length === 0) {
  const updated = {
    ...baseline,
    recordedAt: new Date().toISOString().slice(0, 10),
    displaySize: `${Math.round(distBytes / (1024 * 1024))}M`,
    routeCount,
    distBytes,
    jsBytes,
  };
  fs.writeFileSync(BASELINE_PATH, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  console.log(
    `Bundle baseline UPDATED: dist=${formatMb(distBytes)} (${updated.displaySize}), ` +
      `js=${formatMb(jsBytes)}, routes=${routeCount}.`,
  );
  process.exit(0);
}

if (typeof baseline.distBytes === "number" && baseline.distBytes > 0) {
  const deltaPct = ((distBytes - baseline.distBytes) / baseline.distBytes) * 100;
  if (deltaPct > baseline.maxSizeGrowthPct) {
    errors.push(
      `Bundle dist/ grew +${deltaPct.toFixed(1)}% (${formatMb(distBytes)} vs baseline ${formatMb(baseline.distBytes)}, max +${baseline.maxSizeGrowthPct}%)`,
    );
  }
}

if (typeof baseline.jsBytes === "number" && baseline.jsBytes > 0) {
  const jsDeltaPct = ((jsBytes - baseline.jsBytes) / baseline.jsBytes) * 100;
  if (jsDeltaPct > baseline.maxJsGrowthPct) {
    errors.push(
      `Web JS grew +${jsDeltaPct.toFixed(1)}% (${formatMb(jsBytes)} vs baseline ${formatMb(baseline.jsBytes)}, max +${baseline.maxJsGrowthPct}%)`,
    );
  }
}

if (typeof baseline.routeCount === "number" && routeCount < baseline.routeCount) {
  errors.push(`Route count regressed: ${routeCount} < baseline ${baseline.routeCount}`);
}

if (errors.length > 0) {
  console.error("Bundle smoke FAILED:\n" + errors.map((e) => ` - ${e}`).join("\n"));
  process.exit(1);
}

const distDeltaLabel =
  typeof baseline.distBytes === "number"
    ? `${(((distBytes - baseline.distBytes) / baseline.distBytes) * 100).toFixed(1)}%`
    : "initial";
const jsDeltaLabel =
  typeof baseline.jsBytes === "number"
    ? `${(((jsBytes - baseline.jsBytes) / baseline.jsBytes) * 100).toFixed(1)}%`
    : "initial";

console.log(
  `Bundle smoke PASSED: dist=${formatMb(distBytes)} (delta ${distDeltaLabel}), ` +
    `js=${formatMb(jsBytes)} (delta ${jsDeltaLabel}), routes=${routeCount} ` +
    `(baseline ${baseline.routeCount}), criticalRoutes=${baseline.criticalRoutes.length} OK, en/ar locales OK.`,
);
