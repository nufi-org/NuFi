import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

const REQUIRED_WIRING = [
  ["src/components/Overview/index.tsx", "tokens.context.sectionOrder"],
  ["src/components/Overview/index.tsx", "tokens.context.fieldOrder"],
  ["src/components/Overview/OverviewMetrics.tsx", "orderItems(fieldOrder"],
  ["src/components/FoodListItem/FoodListItemViews.tsx", "tokens.context.cardOrder"],
  ["src/components/FoodListItem/FoodListItemViews.tsx", "tokens.context.actionPriority"],
  ["src/components/SearchBar/index.tsx", "tokens.context.actionPriority"],
  ["src/components/SearchBar/SearchBarField.tsx", "orderItems(actionOrder"],
  ["src/components/ModeQuickAddButton.tsx", "tokens.quickAdd"],
  ["src/screens/addMeal/useAddMealController.ts", "tokens.quickAdd"],
  ["src/screens/modes/ModeContextRationale.tsx", "tokens.context.rationaleKey"],
  ["src/screens/foods/useFoodsScreenParts.ts", "resolveZeroRedundantEntryEnabled(tokens)"],
  ["src/components/customizableScreenLayout/CustomizableScreenSections.tsx", "resolveNonDragAlternativesEnabled(tokens)"],
  ["src/screens/nutritionLabelLab/NutritionFieldReview.tsx", "resolveManualNutrientConfirmation(tokens)"],
  ["src/components/Overview/OverviewModeParts.tsx", "resolveFocusRingStyle(tokens)"],
];

const TOUCHED_SURFACES = [
  "src/components/Overview/index.tsx",
  "src/components/Overview/OverviewMetrics.tsx",
  "src/components/Overview/OverviewModeParts.tsx",
  "src/components/FoodListItem/FoodListItemViews.tsx",
  "src/components/SearchBar/index.tsx",
  "src/components/SearchBar/SearchBarField.tsx",
  "src/components/ModeQuickAddButton.tsx",
  "src/components/AIRecommendation/index.tsx",
  "src/components/DailyTips/index.tsx",
  "src/components/DatePickerSlider/index.tsx",
  "src/components/InstalledAddonPlacements.tsx",
  "src/components/Meals/index.tsx",
  "src/components/NumberSelector/index.tsx",
  "src/components/WaterOverview/index.tsx",
  "src/components/customizableScreenLayout/CustomizableScreenSections.tsx",
  "src/screens/modes/ModeScreen.tsx",
  "src/screens/modes/ModeContextRationale.tsx",
  "src/screens/addMeal/components/QuickAddModeBanner.tsx",
  "src/screens/addMeal/index.tsx",
  "src/screens/addMeal/useAddMealController.ts",
  "src/screens/home/HomeWidgetRenderer.tsx",
  "src/screens/home/HomeWidgetSection.tsx",
  "src/screens/home/index.tsx",
  "src/screens/home/components/HomeNutritionInsightsCard.tsx",
  "src/screens/nutritionLabelLab/NutritionFieldReview.tsx",
  "src/screens/foods/useFoodsScreenParts.ts",
];

const SPACING_LITERAL = /\b(gap|rowGap|columnGap|padding|paddingHorizontal|paddingVertical|paddingTop|paddingBottom|margin|marginHorizontal|marginVertical|marginTop|marginBottom|marginStart|marginEnd)\s*:\s*-?\d+(?:\.\d+)?\b/;
const ORDER_LITERAL = /orderItems\(\s*\[/;
const USE_MODE_TOKENS_CALL = /\buseModeTokens\s*\(\s*\)/;
const USE_MODE_TOKENS_CALL_GLOBAL = /\buseModeTokens\s*\(\s*\)/g;

const fileCache = new Map();
const readErrorCache = new Map();
const reportedReadErrors = new Set();
const errors = [];

const pushError = (entry) => errors.push({ file: entry.file, ...entry });

const recordReadError = (file, failure) => {
  if (reportedReadErrors.has(file)) return;
  reportedReadErrors.add(file);
  pushError({
    file,
    code: failure.code,
    message: `${file}: unable to read file (${failure.reason})`,
  });
};

const readSource = (file) => {
  if (fileCache.has(file)) return { ok: true, source: fileCache.get(file) };
  if (readErrorCache.has(file)) return { ok: false, error: readErrorCache.get(file) };
  try {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    fileCache.set(file, source);
    return { ok: true, source };
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "READ_ERROR";
    const detail = error instanceof Error ? error.message : String(error);
    const reason = detail.startsWith(`${code}:`) ? detail : `${code}: ${detail}`;
    const failure = { code, reason };
    readErrorCache.set(file, failure);
    return { ok: false, error: failure };
  }
};

// Code-unit comparator keeps ordering deterministic and locale-independent across Node/ICU versions.
const compareFilePaths = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function collectFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      collectFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) {
      acc.push(full);
    }
  }
  return acc;
}

const collectorFiles = [
  ...collectFiles(path.join(ROOT, "src/components")),
  ...collectFiles(path.join(ROOT, "src/screens")),
];

const TOKEN_CONSUMERS = collectorFiles
  .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))
  .filter((file) => {
    const result = readSource(file);
    if (!result.ok) {
      recordReadError(file, result.error);
      return false;
    }
    return USE_MODE_TOKENS_CALL.test(result.source);
  })
  .sort(compareFilePaths);

for (const file of TOKEN_CONSUMERS) {
  const result = readSource(file);
  if (!result.ok) {
    recordReadError(file, result.error);
    continue;
  }
  const source = result.source;
  for (const callMatch of source.matchAll(USE_MODE_TOKENS_CALL_GLOBAL)) {
    const callIndex = callMatch.index;
    const bindingMatch = /\b(?:const|let|var)\s+(tokens|modeTokens)\s*=\s*$/.exec(
      source.slice(0, callIndex),
    );
    if (!bindingMatch) {
      pushError({
        file,
        message: `${file}: calls useModeTokens() but never reads tokens`,
      });
      continue;
    }
    const afterCall = source.slice(callIndex + callMatch[0].length);
    const binding = bindingMatch[1];
    const usagePattern = new RegExp(
      `\\b${binding}\\b(?!\\s*=\\s*useModeTokens\\s*\\()`,
    );
    if (!usagePattern.test(afterCall)) {
      pushError({
        file,
        message: `${file}: calls useModeTokens() but never reads tokens`,
      });
    }
  }
}

for (const [file, needle] of REQUIRED_WIRING) {
  const result = readSource(file);
  if (!result.ok) {
    recordReadError(file, result.error);
    continue;
  }
  if (!result.source.includes(needle)) {
    pushError({
      file,
      needle,
      message: `${file}: missing required token wiring "${needle}"`,
    });
  }
}

for (const file of TOUCHED_SURFACES) {
  const result = readSource(file);
  if (!result.ok) {
    recordReadError(file, result.error);
    continue;
  }
  const lines = result.source.split("\n");
  lines.forEach((line, index) => {
    if (SPACING_LITERAL.test(line)) {
      pushError({
        file,
        line: index + 1,
        message: `${file}:${index + 1}: hardcoded spacing literal: ${line.trim()}`,
      });
    }
    if (ORDER_LITERAL.test(line)) {
      pushError({
        file,
        line: index + 1,
        message: `${file}:${index + 1}: hardcoded order literal: ${line.trim()}`,
      });
    }
  });
}

if (errors.length > 0) {
  console.error("Mode token hygiene check failed:");
  for (const error of errors) console.error(`- ${error.message}`);
  process.exit(1);
}

console.log(
  `Mode token hygiene check passed: ${REQUIRED_WIRING.length} wirings, ${TOUCHED_SURFACES.length} touched surfaces, ${TOKEN_CONSUMERS.length} useModeTokens consumers audited.`,
);
