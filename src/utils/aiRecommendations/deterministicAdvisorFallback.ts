import type { AIRecommendation } from "./types";
import { RULESET_VERSION, SCHEMA_VERSION, TAXONOMY_VERSION } from "./contracts";

export interface DeterministicAdvisorFallbackParams {
  date: string;
  loggedMealsCount: number;
  timeBindingApplied?: boolean;
  timeBasis?: AIRecommendation["dailyContext"]["timeBasis"];
  remainingBudgetRatio?: number | null;
  budgetState?: AIRecommendation["dailyContext"]["budgetState"];
  targetsConfigured?: boolean;
  appliedPrecedenceOrder?: string[];
  language?: string;
  failureReason?: "transient_generation_error" | "lookup_unavailable";
}

interface FallbackPolicy {
  date: string;
  count: number;
  isAr: boolean;
  evaluationScope: AIRecommendation["evaluationScope"];
  verdictMode: AIRecommendation["dailyContext"]["verdictMode"];
  timeBindingApplied: boolean;
  timeBasis: AIRecommendation["dailyContext"]["timeBasis"];
  targetsConfigured: boolean;
  budgetState: AIRecommendation["dailyContext"]["budgetState"];
  remainingBudgetRatio: number | null;
  appliedPrecedenceOrder: string[];
  failureReason: "transient_generation_error" | "lookup_unavailable";
  lookupFailureCount: number;
  missingTimestampCount: number;
}

interface FallbackSharedDiagnostics {
  dataGapsSummary: AIRecommendation["dailyContext"]["dataGapsSummary"];
  sourceBasisCaveats: AIRecommendation["dailyContext"]["sourceBasisCaveats"];
  signalCounts: AIRecommendation["dailyContext"]["signalCounts"];
}

const FALLBACK_COPY = {
  ar: {
    openingDay:
      "تعذّر إكمال التحليل التفصيلي حاليًا؛ يمكنك البدء بخطة يومك المتوازنة وتسجيل وجبتك الأولى دون فقدان البيانات.",
    partialDay:
      "تعذّر الوصول لبعض تفاصيل التحليل أو المراجع؛ يستمر العرض كملخص جزئي متحفّظ دون إصدار حكم نهائي على اليوم.",
    sequenceVerified: (count: number) =>
      `عدد الوجبات المسجلة: ${count} (حالة التوقيت متحققة).`,
    sequenceUnverified: (count: number) =>
      `عدد الوجبات المسجلة: ${count} (التوقيت غير متحقق).`,
  },
  en: {
    openingDay:
      "Detailed analysis is temporarily unavailable; your opening day plan remains active with no fabricated targets or citations.",
    partialDay:
      "Some lookup or formatting details are temporarily unavailable; guidance remains a cautious partial-day summary with no final-day verdict.",
    sequenceVerified: (count: number) =>
      `Logged meals: ${count} (timing verified).`,
    sequenceUnverified: (count: number) =>
      `Logged meals: ${count} (time unverified).`,
  },
} as const;

const EMPTY_MACROS = { calories: 0, protein: 0, carbs: 0, fat: 0 };

const EMPTY_SCORE_BREAKDOWN: AIRecommendation["scoreBreakdown"] = {
  overall: null,
  macroAlignment: null,
  foodQuality: null,
  hydration: null,
  micronutrients: null,
  recoveryAndTiming: null,
};

const EMPTY_HISTORY_INSIGHTS: AIRecommendation["historyInsights"] = {
  recentDaysCount: 0,
  recentEntriesCount: 0,
  uniqueFoodsCount: 0,
  diversityCategoriesCount: 0,
  ultraProcessedDaysCount: 0,
  ultraProcessedSharePct: 0,
  lowProduceDaysCount: 0,
  hasFishInHistory: false,
  repeatedFoods: [],
};

const EMPTY_TARGETS_SNAPSHOT: AIRecommendation["targetsSnapshot"] = {
  caloriesTarget: 0,
  caloriesConsumed: 0,
  proteinTarget: 0,
  proteinConsumed: 0,
  carbsTarget: 0,
  carbsConsumed: 0,
  fatTarget: 0,
  fatConsumed: 0,
  fiberTarget: 0,
  fiberConsumed: 0,
  waterTargetMl: 0,
  waterConsumedMl: 0,
  caffeineLimitMg: 0,
  caffeineMg: 0,
};

const DEFAULT_STATE_FLAGS: AIRecommendation["dailyContext"]["stateFlags"] = {
  lateCaffeineFlag: false,
  ramadanFasting: false,
  nightShift: false,
  giRefluxOrIbs: false,
  poorSleep: false,
  lateNightCaveatActive: false,
  isFastingPattern: false,
};

function resolveFallbackBudgetState(
  params: DeterministicAdvisorFallbackParams,
  targetsConfigured: boolean,
): FallbackPolicy["budgetState"] {
  if (!targetsConfigured) return "unconfigured";
  return params.budgetState ?? "within_budget";
}

function resolveFallbackPrecedenceOrder(
  params: DeterministicAdvisorFallbackParams,
  budgetState: FallbackPolicy["budgetState"],
): string[] {
  if (params.appliedPrecedenceOrder) return params.appliedPrecedenceOrder;
  const order = ["failure_safe_guardrail"];
  if (budgetState === "over_budget") order.push("over_budget_goal_guardrails");
  order.push("first_meal_partial_day_framing");
  return order;
}

function resolveFallbackTimeBasis(
  params: DeterministicAdvisorFallbackParams,
  timeBindingApplied: boolean,
): FallbackPolicy["timeBasis"] {
  if (!timeBindingApplied) return "time_unverified";
  return params.timeBasis ?? "local_clock";
}

function resolveFallbackRemainingRatio(
  params: DeterministicAdvisorFallbackParams,
  targetsConfigured: boolean,
): number | null {
  if (!targetsConfigured) return null;
  return params.remainingBudgetRatio ?? null;
}

function resolveFallbackIsArabic(language?: string): boolean {
  return language?.startsWith("ar") === true;
}

function resolveFallbackFailureReason(
  params: DeterministicAdvisorFallbackParams,
): FallbackPolicy["failureReason"] {
  return params.failureReason ?? "transient_generation_error";
}

const resolveFallbackPolicy = (
  params: DeterministicAdvisorFallbackParams,
): FallbackPolicy => {
  const count = Math.max(0, Math.floor(params.loggedMealsCount));
  const timeBindingApplied = params.timeBindingApplied === true;
  const targetsConfigured = params.targetsConfigured === true;
  const budgetState = resolveFallbackBudgetState(params, targetsConfigured);
  const failureReason = resolveFallbackFailureReason(params);
  const evaluationScope = count === 0 ? "day_plan" : "partial_day";
  const verdictMode = count === 0 ? "opening_plan" : "provisional";
  return {
    date: params.date,
    count,
    isAr: resolveFallbackIsArabic(params.language),
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis: resolveFallbackTimeBasis(params, timeBindingApplied),
    targetsConfigured,
    budgetState,
    remainingBudgetRatio: resolveFallbackRemainingRatio(params, targetsConfigured),
    appliedPrecedenceOrder: resolveFallbackPrecedenceOrder(params, budgetState),
    failureReason,
    lookupFailureCount: failureReason === "lookup_unavailable" ? count : 0,
    missingTimestampCount: timeBindingApplied ? 0 : count,
  };
};
const buildFallbackCopy = (
  policy: FallbackPolicy,
): { comments: string; sequenceFact: string } => {
  const locale = policy.isAr ? FALLBACK_COPY.ar : FALLBACK_COPY.en;
  return {
    comments: policy.count === 0 ? locale.openingDay : locale.partialDay,
    sequenceFact: policy.timeBindingApplied
      ? locale.sequenceVerified(policy.count)
      : locale.sequenceUnverified(policy.count),
  };
};

const buildFallbackSharedDiagnostics = (
  policy: FallbackPolicy,
): FallbackSharedDiagnostics => ({
  dataGapsSummary: {
    lookupFailureCount: policy.lookupFailureCount,
    unverifiedItemsCount: policy.count,
    lowConfidenceCount: 0,
    missingTimestampCount: policy.missingTimestampCount,
    missingIngredientCount: 0,
    loqGapCount: 0,
    timezoneShiftDetected: false,
    targetsConfigured: policy.targetsConfigured,
    hasAnyGap: true,
  },
  sourceBasisCaveats: [
    {
      dataType: "unknown",
      count: Math.max(1, policy.count),
      noteKey:
        policy.failureReason === "lookup_unavailable"
          ? "aiRecommendation.ui.degradedLookupNotice"
          : "aiRecommendation.lookup.unverifiedLimitNote",
      affectsPrecision: true,
    },
  ],
  signalCounts: {
    critical: 0,
    caution: 1,
    info: 0,
    dataGaps: 1,
    unverified: policy.count,
  },
});

const buildFallbackMealTimeline = (): AIRecommendation["dailyContext"]["mealTimeline"] => ({
  entries: [],
  mealTimestampsLocal: [],
  mealSpacingHours: [],
  lastMealSpacingHours: null,
  maxGapHours: null,
  minGapHours: null,
  spacingPattern: "unverified",
  pacingStatus: "unverified",
  cumulativeCaloriesSoFar: 0,
  cumulativeMacrosSoFar: { ...EMPTY_MACROS },
  remainingDayFraction: null,
  consumedBudgetPct: null,
  hasVerifiedMealTimestamps: false,
  timezoneShiftDetected: false,
  detectedTimezoneOffsets: [],
  dayFitAdjusted: false,
  dayFitDelta: 0,
  sequenceFactRef: { key: "aiRecommendation.ui.timeUnverifiedBadge" },
});

const buildEmptyFoodQualitySummary = (
  count: number,
): AIRecommendation["foodQualitySummary"] => ({
  totalFoodItems: 0,
  wholeCount: 0,
  moderateCount: 0,
  cautionCount: 0,
  ultraProcessedCount: 0,
  contextDependentCount: 0,
  lowConfidenceCount: 0,
  unverifiedCount: count,
  supplementCount: 0,
  groundingStatus: "unverified",
  wholeCaloriesPct: 0,
  moderateCaloriesPct: 0,
  processedCaloriesPct: 0,
  unverifiedCaloriesPct: 0,
  fiberPer1000Kcal: 0,
  freeSugarPctOfEnergy: 0,
  satFatPctOfEnergy: 0,
  transFatGrams: 0,
  sodiumMg: 0,
  potassiumMg: 0,
  caffeineMg: 0,
  alcoholG: 0,
  omega3G: 0,
});

const buildFallbackDailyContext = (
  policy: FallbackPolicy,
  shared: FallbackSharedDiagnostics,
): AIRecommendation["dailyContext"] => ({
  evaluationScope: policy.evaluationScope,
  verdictMode: policy.verdictMode,
  timeBindingApplied: policy.timeBindingApplied,
  timeBasis: policy.timeBasis,
  localTime: null,
  timezone: null,
  timeOfDay: policy.timeBindingApplied ? "morning" : "unverified",
  firstMealLocalTime: null,
  hoursSinceLastMeal: null,
  loggedMealsCount: policy.count,
  mealSequenceIndex: null,
  mealTimestampsLocal: [],
  mealSpacingHours: [],
  cumulativeCaloriesSoFar: 0,
  cumulativeMacrosSoFar: { ...EMPTY_MACROS },
  remainingDayFraction: null,
  mealTimeline: buildFallbackMealTimeline(),
  isFirstMealOfDay: policy.count === 1,
  isEarlyInDay: policy.timeBindingApplied,
  suppressDayVerdict: true,
  targetsConfigured: policy.targetsConfigured,
  remainingCalories: null,
  remainingMacros: null,
  remainingProtein: null,
  remainingCarbs: null,
  remainingFat: null,
  remainingBudgetRatio: policy.remainingBudgetRatio,
  budgetState: policy.budgetState,
  expectedRemainingMeals: policy.count === 0 ? 3 : 2,
  timezoneShiftDetected: false,
  detectedTimezoneOffsets: [],
  appliedConflictPrecedence: policy.appliedPrecedenceOrder,
  appliedPrecedenceOrder: policy.appliedPrecedenceOrder,
  suppressedCaveats: [],
  dataGapsSummary: shared.dataGapsSummary,
  sourceBasisCaveats: shared.sourceBasisCaveats,
  signalCounts: shared.signalCounts,
  stateFlags: { ...DEFAULT_STATE_FLAGS },
  circadianSchedule: null,
  hoursUntilBedtime: null,
  unmappedInputs: [policy.failureReason],
});

const buildFallbackDiagnostics = (
  policy: FallbackPolicy,
  shared: FallbackSharedDiagnostics,
): AIRecommendation["diagnostics"] => ({
  evaluationScope: policy.evaluationScope,
  verdictMode: policy.verdictMode,
  timeBindingApplied: policy.timeBindingApplied,
  timeBasis: policy.timeBasis,
  targetsConfigured: policy.targetsConfigured,
  remainingBudgetRatio: policy.remainingBudgetRatio,
  budgetState: policy.budgetState,
  groundingStatus: "unverified",
  lookupFailureCount: policy.lookupFailureCount,
  unverifiedItemsCount: policy.count,
  conflictPrecedence: policy.appliedPrecedenceOrder,
  appliedPrecedenceOrder: policy.appliedPrecedenceOrder,
  suppressedCaveats: [],
  dataGapsSummary: shared.dataGapsSummary,
  sourceBasisCaveats: shared.sourceBasisCaveats,
  signalCounts: shared.signalCounts,
  timezoneShiftDetected: false,
  detectedTimezoneOffsets: [],
  mealSequenceCount: 0,
  mealSpacingHours: [],
  remainingDayFraction: null,
  pacingStatus: "unverified",
  spacingPattern: "unverified",
  sequenceVerified: false,
  dayFitDelta: 0,
  unmappedInputs: [policy.failureReason],
  schemaVersion: SCHEMA_VERSION,
  taxonomyVersion: TAXONOMY_VERSION,
  rulesetVersion: RULESET_VERSION,
});

export const buildDeterministicAdvisorFallback = (
  params: DeterministicAdvisorFallbackParams,
): AIRecommendation => {
  const policy = resolveFallbackPolicy(params);
  const { comments, sequenceFact } = buildFallbackCopy(policy);
  const shared = buildFallbackSharedDiagnostics(policy);

  return {
    date: policy.date,
    timeOfDayPhase: policy.timeBindingApplied ? "morning" : "unverified",
    evaluationScope: policy.evaluationScope,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
    dailyContext: buildFallbackDailyContext(policy, shared),
    diagnostics: buildFallbackDiagnostics(policy, shared),
    comments,
    sequenceFact,
    "healthiness-point": null,
    suggestions: comments,
    scoreBreakdown: { ...EMPTY_SCORE_BREAKDOWN },
    activeScenarios: [],
    foodImpacts: [],
    foodQualitySummary: buildEmptyFoodQualitySummary(policy.count),
    recommendations: [],
    historySummary: sequenceFact,
    historyInsights: { ...EMPTY_HISTORY_INSIGHTS, repeatedFoods: [] },
    targetsSnapshot: { ...EMPTY_TARGETS_SNAPSHOT },
    inputsActiveCount: 0,
  };
};
