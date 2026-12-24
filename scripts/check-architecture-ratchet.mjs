import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const STRICT_EXPIRY = process.argv.includes("--strict-expiry");

const COMPONENT_TARGET_DIRS = [
  "src/components/DailyTips",
  "src/components/VoicePreviewModal",
  "src/components/Overview",
  "src/components/FoodListItem",
  "src/components/AIRecommendation",
  "src/components/shared",
];

const NUTRITION_SYSTEM_DIR = "src/screens/nutritionSystem";
const NUTRITION_SYSTEM_REFACTORED_DIRS = [
  "src/screens/nutritionSystem/shared",
  "src/screens/nutritionSystem/components/formControls",
  "src/screens/nutritionSystem/components/schedule",
  "src/screens/nutritionSystem/components/recommendedTier",
  "src/screens/nutritionSystem/components/physiology",
  "src/screens/nutritionSystem/components/screenChrome",
];

const MAX_FACADE_LOC = 250;
const MAX_MODULE_LOC = 300;
const EXPIRY_WARNING_DAYS = 45;

// Zero permanent legacy exemptions for refactored component modules.
// Untouched nutritionSystem siblings carry strict ratcheting-down caps:
// - Cannot grow by even 1 line above `baselineLoc`.
// - Must reach `target` LOC by `expiresOn`.
// - Warns (or fails with --strict-expiry) when within 45 days of expiry without reduction.
const RATCHET_DOWN_SIBLING_CAPS = {
  "src/screens/nutritionSystem/components/CalibrationSection.tsx": {
    ticket: "NS-RATCHET-01",
    baselineLoc: 478,
    checkpointLoc: 390,
    checkpointDate: "2027-02-15",
    target: 300,
    expiresOn: "2027-03-31",
  },
  "src/screens/nutritionSystem/components/MealPreferencesSection.tsx": {
    ticket: "NS-RATCHET-02",
    baselineLoc: 472,
    checkpointLoc: 385,
    checkpointDate: "2027-02-15",
    target: 300,
    expiresOn: "2027-03-31",
  },
  "src/screens/nutritionSystem/components/BodyFatSection.tsx": {
    ticket: "NS-RATCHET-03",
    baselineLoc: 393,
    checkpointLoc: 345,
    checkpointDate: "2027-02-15",
    target: 300,
    expiresOn: "2027-03-31",
  },
  "src/screens/nutritionSystem/components/StandardTierSection.tsx": {
    ticket: "NS-RATCHET-04",
    baselineLoc: 338,
    checkpointLoc: 315,
    checkpointDate: "2027-02-15",
    target: 300,
    expiresOn: "2027-03-31",
  },
};

const ALLOWED_EXTERNAL_SUBPATHS = new Set([
  "@/src/components/FoodListItem/macroVisuals",
  "@/src/components/VoicePreviewModal/VoiceUndoToast",
]);

const collectFiles = (dir) => {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  const results = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const entryPath = path.join(full, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      results.push(...collectFiles(path.relative(ROOT, entryPath)));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      results.push(path.relative(ROOT, entryPath));
    }
  }
  return results;
};

const resolveRelativeImport = (fromFile, spec) => {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(path.join(ROOT, fromFile)), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.relative(ROOT, candidate);
    }
  }
  return null;
};

const daysBetween = (fromIso, toIso) =>
  Math.ceil((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);

const componentFiles = COMPONENT_TARGET_DIRS.flatMap(collectFiles);
const nutritionFiles = collectFiles(NUTRITION_SYSTEM_DIR);
const allCheckedFiles = [...new Set([...componentFiles, ...nutritionFiles])];
const errors = [];
const warnings = [];
const graph = new Map();
const today = new Date().toISOString().slice(0, 10);

const isComponentFacade = (file) =>
  file.startsWith("src/components/") &&
  file.endsWith("/index.tsx") &&
  file.split("/").length === 4;

const isNutritionFacade = (file) => file === "src/screens/nutritionSystem/index.tsx";

const isRefactoredNutritionFile = (file) =>
  isNutritionFacade(file) ||
  NUTRITION_SYSTEM_REFACTORED_DIRS.some((d) => file.startsWith(`${d}/`)) ||
  [
    "src/screens/nutritionSystem/components/FormControls.tsx",
    "src/screens/nutritionSystem/components/ScheduleSection.tsx",
    "src/screens/nutritionSystem/components/RecommendedTierSection.tsx",
    "src/screens/nutritionSystem/components/PhysiologySection.tsx",
  ].includes(file);

for (const file of allCheckedFiles) {
  const content = fs.readFileSync(path.join(ROOT, file), "utf8");
  const loc = content.replace(/\r?\n$/, "").split(/\r?\n/).length;

  const isInComponentScope = COMPONENT_TARGET_DIRS.some((d) => file.startsWith(`${d}/`));
  const ratchetCap = RATCHET_DOWN_SIBLING_CAPS[file];

  if (isInComponentScope || isRefactoredNutritionFile(file)) {
    const ceiling =
      isComponentFacade(file) || isNutritionFacade(file) ? MAX_FACADE_LOC : MAX_MODULE_LOC;
    if (loc > ceiling) {
      errors.push(`LOC ceiling exceeded: ${file} has ${loc} lines (max ${ceiling})`);
    }
  } else if (ratchetCap) {
    if (loc > ratchetCap.baselineLoc) {
      errors.push(
        `[${ratchetCap.ticket}] Ratchet-down violation: ${file} grew to ${loc} LOC (locked baseline ${ratchetCap.baselineLoc}, target ${ratchetCap.target})`,
      );
    }
    if (today > ratchetCap.expiresOn && loc > ratchetCap.target) {
      errors.push(
        `[${ratchetCap.ticket}] Expired cap: ${file} has ${loc} LOC (target ${ratchetCap.target}, expired ${ratchetCap.expiresOn})`,
      );
    } else if (today >= ratchetCap.checkpointDate && loc > ratchetCap.checkpointLoc) {
      const msg = `[${ratchetCap.ticket}] Checkpoint missed: ${file} is ${loc} LOC (checkpoint ${ratchetCap.checkpointLoc} on ${ratchetCap.checkpointDate}, target ${ratchetCap.target})`;
      if (STRICT_EXPIRY) errors.push(msg);
      else warnings.push(msg);
    } else if (loc > ratchetCap.target && daysBetween(today, ratchetCap.expiresOn) <= EXPIRY_WARNING_DAYS) {
      const msg = `[${ratchetCap.ticket}] Approaching expiry (${ratchetCap.expiresOn}): ${file} is ${loc} LOC (target ${ratchetCap.target})`;
      if (STRICT_EXPIRY) errors.push(msg);
      else warnings.push(msg);
    }
  }

  const deps = [];
  const importRegex = /from\s+["']([^"']+)["']/g;
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    const resolved = resolveRelativeImport(file, match[1]);
    if (resolved && allCheckedFiles.includes(resolved)) deps.push(resolved);
  }
  graph.set(file, deps);
}

const visiting = new Set();
const visited = new Set();
const detectCycle = (node, stack = []) => {
  if (visiting.has(node)) {
    const idx = stack.indexOf(node);
    errors.push(`Circular dependency: ${[...stack.slice(idx), node].join(" -> ")}`);
    return;
  }
  if (visited.has(node)) return;
  visiting.add(node);
  stack.push(node);
  for (const dep of graph.get(node) ?? []) {
    detectCycle(dep, stack);
  }
  stack.pop();
  visiting.delete(node);
  visited.add(node);
};

for (const file of allCheckedFiles) detectCycle(file);

const scanAllSrc = (dir) => {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  const out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const p = path.join(full, entry.name);
    if (entry.isDirectory()) out.push(...scanAllSrc(path.relative(ROOT, p)));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path.relative(ROOT, p));
  }
  return out;
};

const restrictedComponentPrefix =
  /^@\/src\/components\/(DailyTips|VoicePreviewModal|Overview|FoodListItem|AIRecommendation)\/.+/;
const restrictedNutritionPrefix =
  /^@\/src\/screens\/nutritionSystem\/(shared|components\/(formControls|schedule|recommendedTier|physiology|screenChrome))\/.+/;

for (const file of scanAllSrc("src")) {
  const content = fs.readFileSync(path.join(ROOT, file), "utf8");
  const importRegex = /from\s+["'](@\/src\/[^"']+)["']/g;
  let m;
  while ((m = importRegex.exec(content)) !== null) {
    const spec = m[1];
    const inComponentTarget = COMPONENT_TARGET_DIRS.some((d) => file.startsWith(`${d}/`));
    if (
      !inComponentTarget &&
      restrictedComponentPrefix.test(spec) &&
      !ALLOWED_EXTERNAL_SUBPATHS.has(spec)
    ) {
      errors.push(`Restricted internal component import in ${file}: ${spec}`);
    }
    if (!file.startsWith(`${NUTRITION_SYSTEM_DIR}/`) && restrictedNutritionPrefix.test(spec)) {
      errors.push(`Restricted internal nutritionSystem import in ${file}: ${spec}`);
    }
  }
}

if (warnings.length > 0) {
  console.warn("Architecture ratchet WARNINGS:\n" + warnings.map((w) => ` - ${w}`).join("\n"));
}

if (errors.length > 0) {
  console.error("Architecture ratchet FAILED:\n" + errors.map((e) => ` - ${e}`).join("\n"));
  process.exit(1);
}

console.log(
  `Architecture ratchet PASSED across ${allCheckedFiles.length} files ` +
    `(${componentFiles.length} component/shared + ${nutritionFiles.length} nutritionSystem; ` +
    `0 legacy component exemptions, 4 ratcheting-down nutritionSystem siblings, 0 cycles, 0 boundary violations).`,
);
