import {
  buildDeterministicAdvisorFallback,
  generateStructuredAIRecommendation,
  localizeAIRecommendation,
  type AIRecommendation,
  type FoodReferenceLookupProvider,
  type StructuredAIRecommendation,
  type SurfaceConsumerScope,
} from "@/src/utils/aiRecommendations";
import { getEffectiveFoodLogHistory } from "@/src/utils/foodSearchHistory";
import {
  analyzeMicronutrients,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import { fetchMeals, readMeals } from "./mealsService";
import { fetchWater } from "./waterService";

export type DailyTip = {
  id: number;
  title: string;
  content: string;
  image: string;
};

export const fetchDailyTips = async (): Promise<DailyTip[]> => [
  {
    id: 1,
    title: "Build a balanced plate",
    content:
      "Include a source of protein, whole grains, and vegetables in your meals.",
    image: "",
  },
  {
    id: 2,
    title: "Stay hydrated",
    content: "Keep water nearby and drink regularly throughout the day.",
    image: "",
  },
  {
    id: 3,
    title: "Choose whole foods",
    content:
      "Fruits, vegetables, and minimally processed foods add useful nutrients.",
    image: "",
  },
];

export type FetchAiRecommendationOptions = {
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  language?: string;
  surfaceScope?: SurfaceConsumerScope;
  referenceLookup?: FoodReferenceLookupProvider;
};

type NormalizedRecommendationInput = {
  targetDate: string;
  effectiveNow: Date | null | undefined;
  language: string;
  resolvedTimezone: string | null | undefined;
  timeVerified: boolean | undefined;
  surfaceScope: SurfaceConsumerScope;
  referenceLookup: FoodReferenceLookupProvider | undefined;
  i18n: typeof import("@/src/i18n").default;
  storeState: ReturnType<
    typeof import("@/src/store/nutritionSystemStore").useNutritionSystemStore.getState
  >;
  readAppUsageSignalsFromStorage: typeof import("@/src/store/nutritionSystemStore").readAppUsageSignalsFromStorage;
};

type RecommendationContext = {
  input: NormalizedRecommendationInput;
  meals: Awaited<ReturnType<typeof fetchMeals>>;
  water: Awaited<ReturnType<typeof fetchWater>>;
  appSignals: ReturnType<
    typeof import("@/src/store/nutritionSystemStore").readAppUsageSignalsFromStorage
  >;
  micronutrientAnalysis: ReturnType<typeof analyzeMicronutrients>;
  foodHistory: ReturnType<typeof getEffectiveFoodLogHistory>;
};

type RecommendationCacheEntry = {
  version: string;
  expiresAt: number;
  value: AIRecommendation;
};

const CACHE_VERSION = "v1";
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 32;
const recommendationCache = new Map<string, RecommendationCacheEntry>();

export const clearAIRecommendationCache = (): void => {
  recommendationCache.clear();
};

const resolveDeviceTimezone = (): string | null => {
  try {
    return typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
      : null;
  } catch {
    return null;
  }
};

const resolveEffectiveNow = (
  options?: FetchAiRecommendationOptions,
): Date | null | undefined => {
  if (!options) return new Date();
  if ("now" in options) return options.now;
  return new Date();
};

const isValidDateValue = (value: unknown): value is Date => {
  if (!(value instanceof Date)) return false;
  return !Number.isNaN(value.getTime());
};

const resolveTargetDate = (options: {
  date: string;
  effectiveNow: Date | null | undefined;
}): string => {
  const { date, effectiveNow } = options;
  if (date && /^\d{4}-\d{2}-\d{2}/.test(date)) return date.slice(0, 10);
  if (isValidDateValue(effectiveNow)) return formatLocalDateKey(effectiveNow);
  return formatLocalDateKey(new Date());
};

const resolveRecommendationLanguage = (options: {
  requested?: string;
  current?: string;
}): string => {
  if (options.requested != null) return options.requested;
  if (options.current != null) return options.current;
  return "en";
};

const resolveTimezoneOption = (
  options?: FetchAiRecommendationOptions,
): string | null | undefined => {
  if (!options) return resolveDeviceTimezone();
  if ("timezone" in options) return options.timezone;
  return resolveDeviceTimezone();
};

const loadRecommendationRuntime = () => {
  const { useNutritionSystemStore, readAppUsageSignalsFromStorage } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@/src/store/nutritionSystemStore") as typeof import("@/src/store/nutritionSystemStore");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const i18nModule = require("@/src/i18n") as typeof import("@/src/i18n");
  return {
    useNutritionSystemStore,
    readAppUsageSignalsFromStorage,
    i18n: i18nModule.default,
  };
};

function normalizeRecommendationInput(
  date: string,
  options?: FetchAiRecommendationOptions,
): NormalizedRecommendationInput {
  const effectiveNow = resolveEffectiveNow(options);
  const targetDate = resolveTargetDate({ date, effectiveNow });
  const runtime = loadRecommendationRuntime();
  const storeState = runtime.useNutritionSystemStore.getState();
  const language = resolveRecommendationLanguage({
    requested: options?.language,
    current: runtime.i18n.language,
  });
  return {
    targetDate,
    effectiveNow,
    language,
    resolvedTimezone: resolveTimezoneOption(options),
    timeVerified: options?.timeVerified,
    surfaceScope: options?.surfaceScope ?? "primary_advisor",
    referenceLookup: options?.referenceLookup,
    i18n: runtime.i18n,
    storeState,
    readAppUsageSignalsFromStorage: runtime.readAppUsageSignalsFromStorage,
  };
}

async function buildRecommendationContext(
  input: NormalizedRecommendationInput,
): Promise<RecommendationContext> {
  const [meals, water] = await Promise.all([
    fetchMeals({ startDate: input.targetDate, endDate: input.targetDate }),
    fetchWater(input.targetDate),
  ]);

  const appSignals = input.readAppUsageSignalsFromStorage();
  const micronutrientAnalysis = analyzeMicronutrients({
    state: input.storeState.state,
    isoDate: input.targetDate,
    appSignals: {
      ...appSignals,
      todayWaterMl: water.daily_total,
    },
    evaluationMode: "selected_day_only",
  });

  const foodHistory = getEffectiveFoodLogHistory(
    readMeals() as unknown as Parameters<typeof getEffectiveFoodLogHistory>[0],
  );

  return {
    input,
    meals,
    water,
    appSignals,
    micronutrientAnalysis,
    foodHistory,
  };
}

function buildRecommendationCacheKey(context: RecommendationContext): string {
  const { input, meals, water, appSignals, foodHistory } = context;
  const nowKey =
    input.effectiveNow instanceof Date &&
    !Number.isNaN(input.effectiveNow.getTime())
      ? input.effectiveNow.toISOString()
      : String(input.effectiveNow ?? "null");

  const mealSignature = Object.entries(meals)
    .map(([slot, list]) => {
      const items = Array.isArray(list)
        ? list
            .map(
              (item) =>
                `${item.id}:${item.multiplier ?? 1}:${item.consumedAt ?? item.loggedAt ?? ""}`,
            )
            .join(",")
        : "";
      return `${slot}=[${items}]`;
    })
    .join("|");

  const profile = input.storeState.state.profile;
  const profileKey = `${profile.mealsPerDay ?? ""}:${(profile.mainMealOrder ?? []).join(",")}:${profile.showWorkoutMeals ?? ""}:${profile.showDrinkShortcut ?? ""}`;
  const planKey = JSON.stringify(input.storeState.plan ?? null);
  const stateKey = JSON.stringify(input.storeState.state ?? null);
  const dailyLogCount = Object.keys(appSignals.dailyLogs ?? {}).length;

  return [
    CACHE_VERSION,
    input.targetDate,
    nowKey,
    input.resolvedTimezone ?? "",
    String(input.timeVerified ?? ""),
    input.language,
    input.surfaceScope,
    mealSignature,
    `w:${water.daily_total}:${water.daily_intakes.length}`,
    `h:${foodHistory.length}:${foodHistory[foodHistory.length - 1]?.timestamp ?? ""}`,
    `d:${dailyLogCount}`,
    profileKey,
    planKey,
    stateKey,
  ].join("::");
}

function readFromCache(
  key: string,
  nowMs: number,
): AIRecommendation | undefined {
  const entry = recommendationCache.get(key);
  if (!entry) return undefined;
  if (entry.version !== CACHE_VERSION || entry.expiresAt <= nowMs) {
    recommendationCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function storeInCache(
  key: string,
  value: AIRecommendation,
  nowMs: number,
): void {
  if (recommendationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = recommendationCache.keys().next().value;
    if (oldestKey !== undefined) {
      recommendationCache.delete(oldestKey);
    }
  }
  recommendationCache.set(key, {
    version: CACHE_VERSION,
    expiresAt: nowMs + CACHE_TTL_MS,
    value,
  });
}

const loadRecommendationRequestModules = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nutritionSystemMod = require("@/src/utils/nutritionSystem") as typeof import("@/src/utils/nutritionSystem");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const routingStoreMod = require("@/src/screens/addMeal/mealRoutingStore") as typeof import("@/src/screens/addMeal/mealRoutingStore");
  return { nutritionSystemMod, routingStoreMod };
};

const resolveConfiguredLiveSlots = (options: {
  nutritionSystemMod: ReturnType<typeof loadRecommendationRequestModules>["nutritionSystemMod"];
  profile: NormalizedRecommendationInput["storeState"]["state"]["profile"];
}) => {
  const { nutritionSystemMod, profile } = options;
  const mainSlots = nutritionSystemMod.resolveConfiguredMainMealSlots(
    profile.mealsPerDay,
    profile.mainMealOrder,
  );
  return nutritionSystemMod.normalizeLiveSlots([
    ...mainSlots,
    "snack",
    ...(profile.showWorkoutMeals ? ["pre_workout", "post_workout"] : []),
    ...(profile.showDrinkShortcut !== false ? ["drink"] : []),
  ]);
};

const buildRequestLiveMealContext = (options: {
  context: RecommendationContext;
  nutritionSystemMod: ReturnType<typeof loadRecommendationRequestModules>["nutritionSystemMod"];
  routingStoreMod: ReturnType<typeof loadRecommendationRequestModules>["routingStoreMod"];
  routingPrefs: ReturnType<
    ReturnType<typeof loadRecommendationRequestModules>["routingStoreMod"]["loadAddMealRoutingPreferences"]
  >;
}) => {
  const { context, nutritionSystemMod, routingStoreMod, routingPrefs } = options;
  const { input, meals, water, appSignals } = context;
  const { storeState, targetDate, effectiveNow } = input;
  const validNow = isValidDateValue(effectiveNow) ? effectiveNow : null;
  const todayDateKey = formatLocalDateKey(validNow ?? new Date());
  const activeTargets = nutritionSystemMod.resolveActiveDailyTargets(
    storeState.state,
    storeState.plan,
    targetDate,
  );
  const liveSlots = resolveConfiguredLiveSlots({
    nutritionSystemMod,
    profile: storeState.state.profile,
  });
  const liveSnapshot = nutritionSystemMod.buildLiveMealSnapshot({
    date: targetDate,
    todayDate: todayDateKey,
    dailyGoalKcal: activeTargets.targetCalories,
    liveSlots,
    mealsBySlot: meals,
    preferences: routingPrefs,
    waterMl: water.daily_total,
    waterTargetMl: activeTargets.hydrationTargetMl,
    dailyLogs: appSignals.dailyLogs,
    isDraft: false,
    generatedAt: validNow ? validNow.toISOString() : undefined,
  });
  return nutritionSystemMod.buildAdvisorContextFromSnapshot(liveSnapshot, {
    now: effectiveNow,
    postSaveMovesCount: routingStoreMod.getPostSaveMovesCount(),
  });
};

function requestRecommendationPayload(
  context: RecommendationContext,
): StructuredAIRecommendation {
  const { input, meals, water, appSignals, micronutrientAnalysis, foodHistory } =
    context;
  const { storeState, targetDate, effectiveNow, language } = input;
  const { nutritionSystemMod, routingStoreMod } =
    loadRecommendationRequestModules();
  const routingPrefs = routingStoreMod.loadAddMealRoutingPreferences();
  const liveMealContext = buildRequestLiveMealContext({
    context,
    nutritionSystemMod,
    routingStoreMod,
    routingPrefs,
  });
  return generateStructuredAIRecommendation(
    {
      date: targetDate,
      now: effectiveNow,
      timezone: input.resolvedTimezone,
      timeVerified: input.timeVerified,
      surfaceScope: input.surfaceScope,
      meals,
      waterMl: water.daily_total,
      waterEntriesCount: water.daily_intakes.length,
      foodHistory,
      nutritionState: storeState.state,
      nutritionPlan: storeState.plan,
      micronutrientAnalysis,
      dailyLogs: appSignals.dailyLogs,
      referenceLookup: input.referenceLookup,
      liveMealContext,
    },
    language,
  );
}

const hasStringKeyRef = (ref: unknown): boolean => {
  if (!ref) return false;
  if (typeof ref !== "object") return false;
  return typeof (ref as { key?: unknown }).key === "string";
};

const hasRequiredStructuredRefs = (
  candidate: Partial<StructuredAIRecommendation>,
): boolean => {
  if (!hasStringKeyRef(candidate.commentsRef)) return false;
  if (!hasStringKeyRef(candidate.sequenceFactRef)) return false;
  return hasStringKeyRef(candidate.suggestionsRef);
};

const hasRequiredStructuredArrays = (
  candidate: Partial<StructuredAIRecommendation>,
): boolean => {
  if (!Array.isArray(candidate.extraCommentRefs)) return false;
  if (!Array.isArray(candidate.activeScenarios)) return false;
  return Array.isArray(candidate.foodImpacts);
};

const hasRequiredStructuredSections = (
  candidate: Partial<StructuredAIRecommendation>,
): boolean => {
  if (!candidate.diagnostics) return false;
  if (!candidate.historyInsights) return false;
  return Boolean(candidate.sportContext);
};

function isCompleteStructuredPayload(
  payload: unknown,
): payload is StructuredAIRecommendation {
  if (payload === null) return false;
  if (typeof payload !== "object") return false;
  const candidate = payload as Partial<StructuredAIRecommendation>;
  if (!hasRequiredStructuredRefs(candidate)) return false;
  if (!hasRequiredStructuredArrays(candidate)) return false;
  return hasRequiredStructuredSections(candidate);
}

function isCompleteLocalizedRecommendation(
  value: unknown,
): value is AIRecommendation {
  if (!value || typeof value !== "object") return false;
  const rec = value as Partial<AIRecommendation>;
  return (
    typeof rec.date === "string" &&
    rec.date.length > 0 &&
    typeof rec.comments === "string" &&
    typeof rec.suggestions === "string"
  );
}

function parseAndNormalizeRecommendation(
  payload: unknown,
  input: NormalizedRecommendationInput,
): AIRecommendation {
  if (!isCompleteStructuredPayload(payload)) {
    throw new Error("AI recommendation response is incomplete.");
  }

  const { i18n, language } = input;
  const fixedT = i18n.getFixedT ? i18n.getFixedT(language) : i18n.t.bind(i18n);

  const normalized = localizeAIRecommendation(
    payload,
    (key, params) => String(params ? fixedT(key, params) : fixedT(key)),
    language,
  );

  if (!isCompleteLocalizedRecommendation(normalized)) {
    throw new Error("Localized AI recommendation is incomplete.");
  }

  return normalized;
}

function buildFallbackRecommendation(
  input: NormalizedRecommendationInput,
  meals: RecommendationContext["meals"] | undefined,
): AIRecommendation {
  const loggedMealsCount = Object.values(meals ?? {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0,
  );
  return buildDeterministicAdvisorFallback({
    date: input.targetDate,
    loggedMealsCount,
    timeBindingApplied: false,
    timeBasis: "time_unverified",
    targetsConfigured: false,
    language: input.language,
    failureReason: "transient_generation_error",
  });
}

export const fetchAiRecommendation = async (
  date: string,
  options?: FetchAiRecommendationOptions,
): Promise<AIRecommendation> => {
  const input = normalizeRecommendationInput(date, options);
  let context: RecommendationContext | undefined;

  try {
    context = await buildRecommendationContext(input);
    const cacheable = !input.referenceLookup;
    const cacheKey = cacheable
      ? buildRecommendationCacheKey(context)
      : undefined;
    const nowMs = Date.now();

    if (cacheKey) {
      const cached = readFromCache(cacheKey, nowMs);
      if (cached) {
        return cached;
      }
    }

    const payload = requestRecommendationPayload(context);
    const recommendation = parseAndNormalizeRecommendation(payload, input);

    if (cacheKey) {
      storeInCache(cacheKey, recommendation, nowMs);
    }

    return recommendation;
  } catch {
    return buildFallbackRecommendation(input, context?.meals);
  }
};
