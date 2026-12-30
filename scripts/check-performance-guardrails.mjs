import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "dist");
const BUDGET_PATH = path.join(ROOT, "scripts", "performance-budgets.json");
const STATIC_ONLY = process.argv.includes("--static-only");

const errors = [];
const notes = [];

const fail = (message) => errors.push(message);
const formatBytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
const toPosix = (value) => value.split(path.sep).join("/");

const budgets = JSON.parse(fs.readFileSync(BUDGET_PATH, "utf8"));
const webBudget = budgets.web ?? {};
const nativeBudget = budgets.native ?? {};

const collectFiles = (dir, predicate = () => true) => {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(full, predicate));
    else if (entry.isFile() && predicate(full)) files.push(full);
  }
  return files;
};

const sourceFiles = collectFiles(path.join(ROOT, "src"), (file) => {
  if (!/\.(?:ts|tsx|js|jsx)$/.test(file)) return false;
  const normalized = toPosix(file);
  return (
    !normalized.includes("/__tests__/") &&
    !normalized.includes("/__mocks__/") &&
    !/\.(?:test|spec)\.(?:ts|tsx|js|jsx)$/.test(normalized)
  );
});

const barrelRequirePattern = /require\(\s*["']@expo\/vector-icons["']\s*\)/g;
let barrelImportCount = 0;
const fontFamilies = new Set();

const readQuotedSpecifier = (text, start) => {
  let index = start;
  while (index < text.length && /\s/.test(text[index])) index += 1;
  const quote = text[index];
  if (quote !== '"' && quote !== "'") return null;
  const closing = text.indexOf(quote, index + 1);
  return closing === -1 ? null : text.slice(index + 1, closing);
};

const readImportStatement = (text, offset) => {
  const rest = text.slice(offset);
  const semicolon = rest.indexOf(";");
  const newline = rest.indexOf("\n");
  const end =
    semicolon !== -1 ? semicolon : newline !== -1 ? newline : rest.length;
  return rest.slice(0, end);
};

const readRuntimeImportSpecifier = (statement) => {
  if (statement.trimStart().startsWith("import type")) return null;
  const fromIndex = statement.lastIndexOf("from");
  return fromIndex === -1
    ? null
    : readQuotedSpecifier(statement, fromIndex + 4);
};

const collectRuntimeImportSpecifiers = (text) => {
  const specifiers = [];
  let offset = 0;
  for (const line of text.split("\n")) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith("import ") || trimmed.startsWith("import{")) {
      const specifier = readRuntimeImportSpecifier(
        readImportStatement(text, offset),
      );
      if (specifier) specifiers.push(specifier);
    }
    offset += line.length + 1;
  }
  return specifiers;
};

for (const file of sourceFiles) {
  const text = fs.readFileSync(file, "utf8");
  const barrelImports = collectRuntimeImportSpecifiers(text).filter(
    (specifier) => specifier === "@expo/vector-icons",
  );
  const matches = [
    ...barrelImports,
    ...(text.match(barrelRequirePattern) ?? []),
  ];
  if (matches.length > 0) {
    barrelImportCount += matches.length;
    fail(
      `Runtime barrel import from @expo/vector-icons in ${toPosix(path.relative(ROOT, file))}`,
    );
  }
  for (const match of text.matchAll(/@expo\/vector-icons\/([A-Za-z0-9_]+)/g)) {
    fontFamilies.add(match[1]);
  }
}

if (barrelImportCount > (nativeBudget.maxRuntimeBarrelIconImports ?? 0)) {
  fail(
    `Runtime @expo/vector-icons barrel imports ${barrelImportCount} exceed budget ${nativeBudget.maxRuntimeBarrelIconImports ?? 0}`,
  );
}

const allowedFamilies = new Set(
  nativeBudget.allowlistInitialFontFamilies ??
    webBudget.allowlistInitialFontFamilies ??
    [],
);
for (const family of fontFamilies) {
  if (!allowedFamilies.has(family)) {
    fail(`Runtime icon font family "${family}" is not in the allowlist`);
  }
}
const nativeFamilyLimit = nativeBudget.maxInitialFontFamilies ?? 1;
if (fontFamilies.size > nativeFamilyLimit) {
  fail(
    `Runtime icon font families ${fontFamilies.size} exceed native budget ${nativeFamilyLimit}`,
  );
} else {
  notes.push(
    `native icon font families (${[...fontFamilies].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(", ") || "none"}) within budget ${nativeFamilyLimit}`,
  );
}

const rootLayoutPath = path.join(ROOT, "src", "app", "_layout.tsx");
const rootLayout = fs.existsSync(rootLayoutPath)
  ? fs.readFileSync(rootLayoutPath, "utf8")
  : "";
if (!rootLayout) fail("Missing src/app/_layout.tsx");
const eagerScreenImports = collectRuntimeImportSpecifiers(rootLayout).filter(
  (specifier) => specifier.includes("screens/"),
);
if (eagerScreenImports.length > (nativeBudget.maxEagerHeavyRouteImportsInRootLayout ?? 0)) {
  fail(
    `Root layout statically imports ${eagerScreenImports.length} screen module(s); keep routes behind dynamic/router boundaries`,
  );
} else {
  notes.push("root layout has zero eager screen imports");
}

if (!rootLayout.includes("Ionicons.font")) {
  fail("Root layout must load the Ionicons font from the subpath package");
}
if (rootLayout.includes("MaterialIcons")) {
  fail("Root layout must not preload MaterialIcons");
}

if (STATIC_ONLY) {
  if (errors.length > 0) {
    for (const error of errors) console.error(`FAIL ${error}`);
    process.exit(1);
  }
  console.log(`Performance guardrails PASSED (static only): ${notes.join("; ")}`);
  process.exit(0);
}

const indexPath = path.join(DIST_DIR, "index.html");
if (!fs.existsSync(indexPath)) {
  fail("dist/index.html is missing. Run `npm run build` before guardrail checks.");
} else {
  const html = fs.readFileSync(indexPath, "utf8");
  const scriptSrcs = [
    ...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g),
  ].map((match) => match[1]);
  const preloadHrefs = [
    ...html.matchAll(/<link\b[^>]*>/g),
  ]
    .map((match) => match[0])
    .filter((tag) => /\bas=["']font["']/.test(tag))
    .map((tag) => tag.match(/\bhref=["']([^"']+)["']/)?.[1])
    .filter(Boolean);

  if (scriptSrcs.length === 0) {
    fail("dist/index.html contains no script tags");
  }
  const scriptLimit = webBudget.maxInitialScriptTags ?? 6;
  if (scriptSrcs.length > scriptLimit) {
    fail(
      `Initial script tag count ${scriptSrcs.length} exceeds budget ${scriptLimit}`,
    );
  }

  const resolveDistAsset = (url) => {
    if (/^https?:\/\//i.test(url)) return null;
    const clean = url.replace(/^\/+/, "").split("?")[0];
    return path.join(DIST_DIR, clean);
  };

  let rawBytes = 0;
  let gzipBytes = 0;
  const initialTexts = [];
  for (const src of scriptSrcs) {
    const assetPath = resolveDistAsset(src);
    if (!assetPath || !fs.existsSync(assetPath)) {
      fail(`Initial script asset missing from dist: ${src}`);
      continue;
    }
    const buffer = fs.readFileSync(assetPath);
    rawBytes += buffer.length;
    gzipBytes += zlib.gzipSync(buffer, { level: 6 }).length;
    initialTexts.push(buffer.toString("utf8"));
  }

  const maxRaw = webBudget.maxInitialJsBytes ?? 0;
  const maxGzip = webBudget.maxInitialJsGzipBytes ?? 0;
  if (rawBytes > maxRaw) {
    fail(
      `Initial JS ${formatBytes(rawBytes)} exceeds budget ${formatBytes(maxRaw)}`,
    );
  } else {
    notes.push(`initial JS ${formatBytes(rawBytes)} <= ${formatBytes(maxRaw)}`);
  }
  if (gzipBytes > maxGzip) {
    fail(
      `Initial JS gzip ${formatBytes(gzipBytes)} exceeds budget ${formatBytes(maxGzip)}`,
    );
  } else {
    notes.push(
      `initial JS gzip ${formatBytes(gzipBytes)} <= ${formatBytes(maxGzip)}`,
    );
  }

  const fontPreloads = preloadHrefs.filter((href) =>
    /\.(?:ttf|otf|woff2?)(?:$|\?)/i.test(href),
  );
  const fontPreloadLimit = webBudget.maxInitialFontPreloads ?? 1;
  if (fontPreloads.length > fontPreloadLimit) {
    fail(
      `Initial font preload count ${fontPreloads.length} exceeds budget ${fontPreloadLimit}`,
    );
  } else {
    notes.push(`initial font preloads ${fontPreloads.length} <= ${fontPreloadLimit}`);
  }
  for (const href of fontPreloads) {
    const family = href.split("/").pop()?.split(".")[0] ?? "";
    if (!allowedFamilies.has(family)) {
      fail(`Initial font preload "${family}" is not allowlisted`);
    }
  }

  const allFontFiles = collectFiles(DIST_DIR, (file) =>
    /\.(?:ttf|otf|woff2?)$/i.test(file),
  );
  const fontFileLimit = webBudget.maxFontFiles ?? 1;
  if (allFontFiles.length > fontFileLimit) {
    fail(`Exported font file count ${allFontFiles.length} exceeds budget ${fontFileLimit}`);
  }
  const totalFontBytes = allFontFiles.reduce(
    (sum, file) => sum + fs.statSync(file).size,
    0,
  );
  const fontBytesLimit = webBudget.maxInitialFontBytes ?? 0;
  if (fontBytesLimit > 0 && totalFontBytes > fontBytesLimit) {
    fail(
      `Exported font bytes ${formatBytes(totalFontBytes)} exceed budget ${formatBytes(fontBytesLimit)}`,
    );
  } else {
    notes.push(
      `${allFontFiles.length} font file(s), ${formatBytes(totalFontBytes)} <= ${formatBytes(fontBytesLimit)}`,
    );
  }

  const initialLower = initialTexts.join("\n").toLowerCase();
  for (const marker of webBudget.forbiddenInitialEntryMarkers ?? []) {
    if (initialLower.includes(marker.toLowerCase())) {
      fail(`Initial entry bundle contains heavy-route marker "${marker}"`);
    }
  }
  notes.push("no heavy-route markers in initial entry bundle");

  const jsDir = path.join(DIST_DIR, "_expo", "static", "js", "web");
  const chunkNames = fs.existsSync(jsDir) ? fs.readdirSync(jsDir) : [];
  for (const routeChunk of webBudget.requiredHeavyRouteChunks ?? []) {
    if (!chunkNames.some((name) => name.startsWith(`${routeChunk}-`) && name.endsWith(".js"))) {
      fail(`Missing split route chunk for heavy route "${routeChunk}"`);
    }
  }
  for (const htmlFile of webBudget.requiredHeavyRouteHtml ?? []) {
    if (!fs.existsSync(path.join(DIST_DIR, htmlFile))) {
      fail(`Missing exported heavy route HTML "${htmlFile}"`);
    }
  }
  if ((webBudget.requiredHeavyRouteChunks ?? []).length > 0) {
    notes.push("heavy routes remain split into separate chunks");
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`FAIL ${error}`);
  console.error(`Performance guardrails FAILED (${errors.length} issue(s)).`);
  process.exit(1);
}

console.log(`Performance guardrails PASSED: ${notes.join("; ")}`);
