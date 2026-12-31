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

const SPACING_LITERAL = /\b(gap|rowGap|columnGap|padding|paddingHorizontal|paddingVertical|paddingTop|paddingBottom|margin|marginHorizontal|marginVertical|marginTop|marginBottom|marginStart|marginEnd)\s*:\s*-?\d+(?:\.\d+)?\b/g;
const ORDER_LITERAL = /orderItems\(\s*\[/g;

const errors = [];
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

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

const TOKEN_CONSUMERS = [
  ...collectFiles(path.join(ROOT, "src/components")),
  ...collectFiles(path.join(ROOT, "src/screens")),
]
  .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))
  .filter((file) => {
    const source = read(file);
    return source.includes("useModeTokens()");
  })
  .sort();

for (const file of TOKEN_CONSUMERS) {
  const source = read(file);
  const hookIndex = source.indexOf("useModeTokens()");
  const afterHook = source.slice(hookIndex);
  if (!/\b(?:tokens|modeTokens)\b/.test(afterHook)) {
    errors.push(`${file}: calls useModeTokens() but never reads tokens`);
  }
}


for (const [file, needle] of REQUIRED_WIRING) {
  if (!read(file).includes(needle)) {
    errors.push(`${file}: missing required token wiring "${needle}"`);
  }
}

for (const file of TOUCHED_SURFACES) {
  const source = read(file);
  const lines = source.split("\n");
  lines.forEach((line, index) => {
    if (SPACING_LITERAL.test(line)) {
      errors.push(`${file}:${index + 1}: hardcoded spacing literal: ${line.trim()}`);
    }
    SPACING_LITERAL.lastIndex = 0;
    if (ORDER_LITERAL.test(line)) {
      errors.push(`${file}:${index + 1}: hardcoded order literal: ${line.trim()}`);
    }
    ORDER_LITERAL.lastIndex = 0;
  });
}

if (errors.length > 0) {
  console.error("Mode token hygiene check failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Mode token hygiene check passed: ${REQUIRED_WIRING.length} wirings, ${TOUCHED_SURFACES.length} touched surfaces, ${TOKEN_CONSUMERS.length} useModeTokens consumers audited.`,
);
