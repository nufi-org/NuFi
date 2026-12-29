import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

const COMPONENT_TARGET_DIRS = [
  "src/components/DailyTips",
  "src/components/VoicePreviewModal",
  "src/components/Overview",
  "src/components/FoodListItem",
  "src/components/AIRecommendation",
  "src/components/shared",
];

const NUTRITION_SYSTEM_DIR = "src/screens/nutritionSystem";
const MAX_FACADE_LOC = 250;
const MAX_MODULE_LOC = 300;
const EXPIRY_WARNING_DAYS = 45;

const PATH_POLICIES = [
  ...[
    "src/screens/nutritionSystem/index.tsx",
    "src/screens/nutritionSystem/components/FormControls.tsx",
    "src/screens/nutritionSystem/components/ScheduleSection.tsx",
    "src/screens/nutritionSystem/components/RecommendedTierSection.tsx",
    "src/screens/nutritionSystem/components/PhysiologySection.tsx",
  ].map((path) => ({ path, match: "exact", policy: "facade" })),
  ...[
    "src/screens/nutritionSystem/shared",
    "src/screens/nutritionSystem/components/formControls",
    "src/screens/nutritionSystem/components/schedule",
    "src/screens/nutritionSystem/components/recommendedTier",
    "src/screens/nutritionSystem/components/physiology",
    "src/screens/nutritionSystem/components/screenChrome",
  ].map((path) => ({ path, match: "prefix", policy: "module" })),
  ...[
    ["CalibrationSection.tsx", "NS-RATCHET-01", 478, 390],
    ["MealPreferencesSection.tsx", "NS-RATCHET-02", 472, 385],
    ["BodyFatSection.tsx", "NS-RATCHET-03", 393, 345],
    ["StandardTierSection.tsx", "NS-RATCHET-04", 338, 315],
  ].map(([file, ticket, baselineLoc, checkpointLoc]) => ({
    path: `src/screens/nutritionSystem/components/${file}`,
    match: "exact",
    policy: "ratchet",
    ticket,
    baselineLoc,
    checkpointLoc,
    checkpointDate: "2027-02-15",
    target: 300,
    expiresOn: "2027-03-31",
  })),
];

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

const isComponentFacade = (file) =>
  file.startsWith("src/components/") &&
  file.endsWith("/index.tsx") &&
  file.split("/").length === 4;

const policyFor = (file) =>
  PATH_POLICIES.find(({ path: target, match }) =>
    match === "exact" ? file === target : file.startsWith(`${target}/`),
  );

const LOC_RULES = [
  {
    appliesTo: (file) =>
      COMPONENT_TARGET_DIRS.some((dir) => file.startsWith(`${dir}/`)) ||
      ["facade", "module"].includes(policyFor(file)?.policy),
    collect(file, loc) {
      const ceiling =
        isComponentFacade(file) || policyFor(file)?.policy === "facade"
          ? MAX_FACADE_LOC
          : MAX_MODULE_LOC;
      return loc > ceiling
        ? { errors: [`LOC ceiling exceeded: ${file} has ${loc} lines (max ${ceiling})`] }
        : {};
    },
  },
  {
    appliesTo: (file) => policyFor(file)?.policy === "ratchet",
    collect(file, loc, { today }) {
      const cap = policyFor(file);
      const errors = [];
      const warnings = [];
      if (loc > cap.baselineLoc) {
        errors.push(
          `[${cap.ticket}] Ratchet-down violation: ${file} grew to ${loc} LOC (locked baseline ${cap.baselineLoc}, target ${cap.target})`,
        );
      }
      if (today > cap.expiresOn && loc > cap.target) {
        errors.push(
          `[${cap.ticket}] Expired cap: ${file} has ${loc} LOC (target ${cap.target}, expired ${cap.expiresOn})`,
        );
      } else if (today >= cap.checkpointDate && loc > cap.checkpointLoc) {
        const message = `[${cap.ticket}] Checkpoint missed: ${file} is ${loc} LOC (checkpoint ${cap.checkpointLoc} on ${cap.checkpointDate}, target ${cap.target})`;
        warnings.push(message);
      } else if (
        loc > cap.target &&
        daysBetween(today, cap.expiresOn) <= EXPIRY_WARNING_DAYS
      ) {
        const message = `[${cap.ticket}] Approaching expiry (${cap.expiresOn}): ${file} is ${loc} LOC (target ${cap.target})`;
        warnings.push(message);
      }
      return { errors, warnings };
    },
  },
];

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

function collectRawInventory() {
  const componentFiles = COMPONENT_TARGET_DIRS.flatMap(collectFiles);
  const nutritionFiles = collectFiles(NUTRITION_SYSTEM_DIR);
  const checkedFiles = [...new Set([...componentFiles, ...nutritionFiles])];
  const records = checkedFiles.map((file) => {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    const deps = [...content.matchAll(/from\s+["']([^"']+)["']/g)]
      .map(([, spec]) => resolveRelativeImport(file, spec))
      .filter((dependency) => checkedFiles.includes(dependency));
    return {
      file,
      loc: content.replace(/\r?\n$/, "").split(/\r?\n/).length,
      deps,
    };
  });
  const sourceImports = scanAllSrc("src").flatMap((file) => {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    return [...content.matchAll(/from\s+["'](@\/src\/[^"']+)["']/g)]
      .map(([, spec]) => ({ file, spec }));
  });
  return { componentFiles, nutritionFiles, records, sourceImports };
}

function collectLocFindings(records, today) {
  const errors = [];
  const warnings = [];
  for (const { file, loc } of records) {
    for (const rule of LOC_RULES) {
      if (!rule.appliesTo(file)) continue;
      const findings = rule.collect(file, loc, { today });
      errors.push(...(findings.errors ?? []));
      warnings.push(...(findings.warnings ?? []));
    }
  }
  return { errors, warnings };
}

function collectCycleErrors(records) {
  const errors = [];
  const graph = new Map(records.map(({ file, deps }) => [file, deps]));
  const visiting = new Set();
  const visited = new Set();
  const detectCycle = (node, stack = []) => {
    if (visiting.has(node)) {
      errors.push(`Circular dependency: ${[...stack.slice(stack.indexOf(node)), node].join(" -> ")}`);
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    for (const dependency of graph.get(node) ?? []) detectCycle(dependency, [...stack, node]);
    visiting.delete(node);
    visited.add(node);
  };
  for (const { file } of records) detectCycle(file);
  return errors;
}

function collectBoundaryErrors(sourceImports) {
  const errors = [];
  for (const { file, spec } of sourceImports) {
    const inComponentTarget = COMPONENT_TARGET_DIRS.some((dir) => file.startsWith(`${dir}/`));
    if (isRestrictedComponentImport({ file, spec, inComponentTarget })) {
      errors.push(`Restricted internal component import in ${file}: ${spec}`);
    }
    if (isRestrictedNutritionImport({ file, spec })) {
      errors.push(`Restricted internal nutritionSystem import in ${file}: ${spec}`);
    }
  }
  return errors;
}

function isRestrictedComponentImport({ spec, inComponentTarget }) {
  if (inComponentTarget) return false;
  if (!restrictedComponentPrefix.test(spec)) return false;
  return !ALLOWED_EXTERNAL_SUBPATHS.has(spec);
}

function isRestrictedNutritionImport({ file, spec }) {
  if (file.startsWith(`${NUTRITION_SYSTEM_DIR}/`)) return false;
  return restrictedNutritionPrefix.test(spec);
}

function evaluateInventory(inventory, { today }) {
  const locFindings = collectLocFindings(inventory.records, today);
  const errors = [
    ...locFindings.errors,
    ...collectCycleErrors(inventory.records),
    ...collectBoundaryErrors(inventory.sourceImports),
  ];
  return { errors, warnings: locFindings.warnings };
}

const applyStrictExpiry = (findings, strictExpiry) =>
  strictExpiry && findings.warnings.length > 0
    ? { errors: [...findings.errors, ...findings.warnings], warnings: [] }
    : findings;

function emitReport({ errors, warnings }, inventory) {
  if (warnings.length > 0) {
    console.warn("Architecture ratchet WARNINGS:\n" + warnings.map((warning) => ` - ${warning}`).join("\n"));
  }
  if (errors.length > 0) {
    console.error("Architecture ratchet FAILED:\n" + errors.map((error) => ` - ${error}`).join("\n"));
    process.exitCode = 1;
    return;
  }
  console.log(
    `Architecture ratchet PASSED across ${inventory.records.length} files ` +
    `(${inventory.componentFiles.length} component/shared + ${inventory.nutritionFiles.length} nutritionSystem; ` +
      `0 legacy component exemptions, 4 ratcheting-down nutritionSystem siblings, 0 cycles, 0 boundary violations).`,
  );
}

const inventory = collectRawInventory();
const findings = evaluateInventory(inventory, {
  today: new Date().toISOString().slice(0, 10),
});
emitReport(
  applyStrictExpiry(findings, process.argv.includes("--strict-expiry")),
  inventory,
);
