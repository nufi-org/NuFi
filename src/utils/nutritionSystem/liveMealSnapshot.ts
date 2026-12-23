/**
 * LiveMealSnapshot — Single pure, deterministic, memoizable contract for:
 * - Dynamic live-list meal routing (any slot count, arbitrary ordering)
 * - Confidence-gated, serving-aware learned item-to-slot affinity
 * - Realistic per-slot calorie budgets (including Beverages & Snacks)
 * - Zero-sum rebalancing with slot locks, safe calorie floor & rounding
 * - Off-Day / Social Mode, flexibility margin, weekly budget smoothing
 * - Historical target immutability & read-only hydration cross-signals
 * - Adjacent-surface & nutrition advisor context sync with nudge dedupe
 *
 * Pure module ONLY: zero React/UI/storage/network side effects.
 * Never mutates persisted meal logs, WaterIntake, or public enums.
 */

import { MealTime, type Food } from "@/src/screens/home/types";
import { isFoodAllowedForDrinkSearch } from "./drinkFoodFilter";
import { isPureMicronutrientSupplement } from "./supplementUtils";
import type { DailyTrackedNutritionTotals } from "./capabilities";

export const ADD_MEAL_ROUTING_SCHEMA_VERSION = 1;
export const LIVE_MEAL_SNAPSHOT_SCHEMA_VERSION = "1.0.0";

export const DEFAULT_MIN_SLOT_CALORIE_FLOOR = 80;
export const DEFAULT_FLEXIBILITY_MARGIN_KCAL = 150;
export const MAX_FLEXIBILITY_MARGIN_KCAL = 600;
export const RAPID_FOLLOWUP_WINDOW_MINUTES = 25;
export const LEARNED_WINDOW_DAYS = 45;
export const MAX_HISTORY_EVAL_LOGS = 240;
export const MAX_TARGET_SNAPSHOT_DAYS = 60;
export const LEARNED_HIGH_CONFIDENCE_THRESHOLD = 0.62;
export const LEARNED_SWITCH_COST_PENALTY = 0.14;
export const LEARNED_ANTI_THRASH_MIN_EDITS = 2;
export const LEARNED_RECENCY_HALF_LIFE_DAYS = 14;
export const HYDRATION_OVERFLOW_ML_THRESHOLD = 2500;

export type SemanticMealTag =
  | "beverage"
  | "fruit_snack"
  | "compound_item"
  | "main_meal"
  | "supplement";

export type ServingBucket = "light" | "standard" | "large";

export type RoutingIntent = "main_entry" | "follow_up_addon";

export type RoutingResolutionSource =
  | "manual_override"
  | "learned_preference"
  | "semantic_beverage"
  | "semantic_snack"
  | "sequential_live_scan"
  | "off_day_logged"
  | "soft_fallback";

export type RoutingNoticeKind =
  | "off_day_active"
  | "over_cap_learned_kept"
  | "strict_overflow_rerouted"
  | "all_slots_full_fallback"
  | "follow_up_addon_hint"
  | "switch_cost_held"
  | "anti_thrash_held"
  | "slot_missing_fallback"
  | "low_confidence_suggestion"
  | "locked_overflow_warning"
  | "real_daily_overage";

export interface RoutingNotice {
  id: string;
  kind: RoutingNoticeKind;
  severity: "info" | "warning";
  slotId?: string;
  suggestedSlotId?: string;
  deltaKcal?: number;
  count?: number;
}

export interface LiveSlotDescriptor {
  /** Stable slot identifier (built-in MealTime or arbitrary custom runtime slot ID). */
  id: string;
  /** Optional display label override for custom/renamed runtime slots. */
  label?: string;
  /** Slot role used for semantic matching and realistic default weights. */
  role: "main" | "snack" | "beverage" | "workout" | "quick" | "supplement" | "custom";
  /** True if the user configured it as an active routable slot. */
  active?: boolean;
  /** Original/known legacy label for fallback diagnostics when renamed. */
  previousLabel?: string;
}

export interface DecoupledMealMetadata {
  destinationSlot: string;
  actualTime: string;
  semanticTag: SemanticMealTag;
  routingSource?: RoutingResolutionSource;
  intent?: RoutingIntent;
  servingBucket?: ServingBucket;
}

export interface LearnedPreferenceEntry {
  itemKey: string;
  slotId: string;
  slotLabelSnapshot?: string;
  totalCount: number;
  weekdayCount: number;
  weekendCount: number;
  lastTimestampMs: number;
  /** Typical hour of day (0..23.99) rolling average. */
  typicalHour: number | null;
  typicalWeekendHour: number | null;
  servingBucketCounts: Partial<Record<ServingBucket, Partial<Record<string, number>>>>;
  slotCounts: Record<string, number>;
  /** Rolling switch/edit counter to resist single-edit flip-flops. */
  pendingSwitch?: {
    candidateSlotId: string;
    consecutiveCount: number;
    lastAtMs: number;
  } | null;
  /** Explicit timestamps per slot for deterministic decay calculation (bounded). */
  recentEvents?: {
    slotId: string;
    tsMs: number;
    isWeekend: boolean;
    servingBucket: ServingBucket;
    hour: number;
  }[];
  /** If true, this preference was explicitly pinned by the user for this item. */
  pinned?: boolean;
}

export interface HistoricalTargetSnapshot {
  date: string; // YYYY-MM-DD
  dailyGoalKcal: number;
  slotTargets: Record<string, number>;
  snapshotVersion: string;
  capturedAt: string;
  isLocked: boolean;
}

export interface AddMealRoutingPreferences {
  schemaVersion: number;
  learnedPreferences: Record<string, LearnedPreferenceEntry>;
  slotTargetOverrides: Record<string, number>;
  lockedSlots: string[];
  strictNoOverflow: boolean;
  flexibilityMarginKcal: number;
  weeklySmoothingEnabled: boolean;
  offDayDates: string[];
  targetSnapshotsByDate: Record<string, HistoricalTargetSnapshot>;
  lastNudgeSnapshotBySurface: Record<string, string>;
}

export interface SlotBudgetSnapshot {
  slotId: string;
  label?: string;
  role: LiveSlotDescriptor["role"];
  orderIndex: number;
  /** Stable reference plan allocation before flexible edits/rebalance. */
  referenceTarget: number;
  /** Active target after manual overrides & zero-sum rebalancing. */
  target: number;
  /** Actual consumed calories (strictly ignoring NaN/negative/supplements). */
  consumed: number;
  /** Positive = over target, negative = remaining budget. */
  delta: number;
  /** Remaining >= 0 before hitting target. */
  remaining: number;
  isLocked: boolean;
  isOverCap: boolean;
  isReached: boolean;
  status: "under" | "on_target" | "over" | "locked_over";
  macros: {
    protein: number;
    carbs: number;
    fat: number;
  };
  itemCount: number;
}

export interface WeeklySmoothingSummary {
  enabled: boolean;
  evaluatedDays: number;
  rollingAverageKcal: number;
  rollingGoalKcal: number;
  dailySmoothedDeltaKcal: number;
  overageStreakDays: number;
  trendStatus: "balanced" | "mild_overage" | "multi_day_overage" | "insufficient_data";
}

export interface ReadOnlyHydrationSummary {
  totalMl: number;
  targetMl: number;
  progressPct: number;
  isOverflow: boolean;
}

export interface RoutedItemDecision {
  itemKey: string;
  destinationSlot: string;
  actualTime: string;
  semanticTag: SemanticMealTag;
  routingSource: RoutingResolutionSource;
  intent: RoutingIntent;
  servingBucket: ServingBucket;
  confidence: number;
  reasonCode: RoutingNoticeKind | RoutingResolutionSource;
  isSoftSuggestion: boolean;
  suggestedAlternateSlot?: string;
  fallbackUsed: boolean;
  overCapWarning: boolean;
  slotDeletedOrRenamedFallback: boolean;
  notices: RoutingNotice[];
}

export interface LiveMealSnapshot {
  schemaVersion: string;
  snapshotVersion: string;
  date: string;
  todayDate: string;
  isPastDay: boolean;
  isDraft: boolean;
  generatedAt: string;
  /** Version hash of the live slot list (detects reorder/add/remove/rename). */
  slotListVersion: string;
  orderedSlots: LiveSlotDescriptor[];
  slotBudgets: SlotBudgetSnapshot[];
  dailyGoalKcal: number;
  referenceGoalKcal: number;
  totalConsumedKcal: number;
  realOverageKcal: number;
  isOverDailyGoal: boolean;
  hasLockedOverflow: boolean;
  lockedOverflowKcal: number;
  flexibilityMarginKcal: number;
  isWithinFlexibilityMargin: boolean;
  totalMacros: {
    protein: number;
    carbs: number;
    fat: number;
  };
  beverageCalories: number;
  beverageCalorieSharePct: number;
  hydrationSummary: ReadOnlyHydrationSummary;
  offDayMode: boolean;
  strictNoOverflow: boolean;
  weeklySmoothing: WeeklySmoothingSummary;
  repeatedGapSlots: string[];
  historicalSnapshotUsed: boolean;
  routingPreview?: RoutedItemDecision | null;
  notices: RoutingNotice[];
  degradedSignals: {
    missingMacros: boolean;
    missingHistory: boolean;
    invalidLogsIgnored: number;
  };
}

export interface AdvisorLiveMealContext {
  schemaVersion: string;
  snapshotVersion: string;
  isDraft: boolean;
  generatedAt: string;
  date: string;
  slotListVersion: string;
  slots: {
    slotId: string;
    label?: string;
    role: LiveSlotDescriptor["role"];
    orderIndex: number;
    referenceTarget: number;
    target: number;
    consumed: number;
    delta: number;
    isLocked: boolean;
    status: SlotBudgetSnapshot["status"];
  }[];
  dailyGoalKcal: number;
  referenceGoalKcal: number;
  totalConsumedKcal: number;
  realOverageKcal: number;
  beverageCalories: number;
  beverageCalorieSharePct: number;
  hydrationSummary: ReadOnlyHydrationSummary;
  totalMacros: LiveMealSnapshot["totalMacros"];
  repeatedGapSlots: string[];
  offDayMode: boolean;
  weeklySmoothing: WeeklySmoothingSummary;
  timingPattern: {
    isWeekend: boolean;
    localHour: number | null;
  };
  routingMeta: {
    destinationSlot: string | null;
    semanticTag: SemanticMealTag | null;
    source: RoutingResolutionSource | null;
    intent: RoutingIntent | null;
    wasOverridden: boolean;
    postSaveMovesCount: number;
  };
  nudgeSignature: string;
  historicalSnapshotUsed: boolean;
  isOverDailyGoal: boolean;
}

export interface LiveFoodCandidate {
  id?: string;
  name?: string;
  name_en?: string;
  name_ar?: string;
  foodName?: string;
  categoryId?: number;
  category_id?: number;
  energy?: number;
  protein?: number;
  carbohydrate?: number;
  fat?: number;
  total_fat?: number;
  multiplier?: number;
  quantity?: number;
  ingredients_text?: string;
  source?: string;
  consumedAt?: string;
  loggedAt?: string;
}

/* ---------- Deterministic Helpers & Hashing ---------- */

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const finiteNonNegative = (value: unknown, fallback = 0): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
};

const safeRound = (value: number): number => Math.round(finiteNonNegative(value, 0));

const round1 = (value: number): number =>
  Number.isFinite(value) ? Math.round(value * 10) / 10 : 0;

export const computeDeterministicHash = (input: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

export const createDefaultAddMealRoutingPreferences =
  (): AddMealRoutingPreferences => ({
    schemaVersion: ADD_MEAL_ROUTING_SCHEMA_VERSION,
    learnedPreferences: {},
    slotTargetOverrides: {},
    lockedSlots: [],
    strictNoOverflow: false,
    flexibilityMarginKcal: DEFAULT_FLEXIBILITY_MARGIN_KCAL,
    weeklySmoothingEnabled: true,
    offDayDates: [],
    targetSnapshotsByDate: {},
    lastNudgeSnapshotBySurface: {},
  });

/**
 * Normalizes a food item into a stable, cross-language key for learned affinity
 * so searches, quick-adds, recents, and edits share identical preference keys.
 */
export const normalizeItemKey = (item: LiveFoodCandidate | string | null | undefined): string => {
  if (!item) return "";
  if (typeof item === "string") {
    return item
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "_")
      .replace(/^_+|_+$/g, "");
  }
  const idPart = typeof item.id === "string" ? item.id.trim() : "";
  if (idPart) {
    return `id:${idPart.toLowerCase().replace(/\s+/g, "_")}`;
  }
  const namePart = (item.name_en || item.name || item.foodName || item.name_ar || "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
  return namePart ? `name:${namePart}` : "";
};

export const inferServingBucket = (
  quantity?: number | null,
  caloriesPerServing?: number | null,
): ServingBucket => {
  const qty = typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const cal = typeof caloriesPerServing === "number" && Number.isFinite(caloriesPerServing) && caloriesPerServing > 0
    ? caloriesPerServing * qty
    : 0;
  if (qty <= 0.75 || (cal > 0 && cal <= 120)) return "light";
  if (qty >= 1.75 || cal >= 450) return "large";
  return "standard";
};

const FRUIT_OR_SNACK_RE =
  /\b(banana|apple|orange|berry|berries|strawberry|blueberry|grape|pear|peach|plum|mango|kiwi|date|dates|fig|almond|almonds|walnut|cashew|pistachio|peanut|nut|nuts|seed|seeds|snack|bar|cracker|popcorn|yogurt|dark chocolate|cookie|biscuit|chips|raisin|raisins|granola bar|protein bar)\b|موز|تفاح|برتقال|توت|فراولة|عنب|كمثرى|خوخ|مانجو|كيوي|تمر|تين|لوز|جوز|كاجو|فستق|فول سوداني|مكسرات|بذور|سناك|وجبة خفيفة|زبادي|بسكويت|شيبس|زبيب|شوكولاتة داكنة/i;

const COMPOUND_ITEM_RE =
  /\b(combo|bowl|platter|plate|sandwich|wrap|burger|pizza|smoothie bowl|meal prep|with |and )\b|وجبة|طبق|ساندويتش|شطيرة|برجر|بيتزا|لفافة|مع /i;

/**
 * Classifies a food item into a decoupled semantic tag without forcing
 * rigid meal slot assumptions.
 */
export const classifySemanticTag = (
  food: LiveFoodCandidate,
  context?: { slotId?: string },
): SemanticMealTag => {
  if (
    food.source === "supplement" ||
    context?.slotId === MealTime.Supplements ||
    isPureMicronutrientSupplement(food as Record<string, unknown>, {
      mealTime: context?.slotId,
    })
  ) {
    return "supplement";
  }

  const text = `${food.name_en ?? ""} ${food.name ?? ""} ${food.foodName ?? ""} ${food.name_ar ?? ""}`.trim();
  const catId = food.categoryId ?? food.category_id ?? 0;

  // Clear beverages (reusing the existing drinkFoodFilter predicate)
  if (
    catId === 14 ||
    (isFoodAllowedForDrinkSearch(food) &&
      /\b(juice|coffee|tea|latte|espresso|milk|shake|smoothie|soda|cola|drink|beverage|cocoa|matcha|lemonade|kefir|water|infusion|cappuccino|americano)\b|عصير|قهوة|شاي|لاتيه|إسبريسو|حليب|لبن|سموذي|مشروب|كاكاو|ليموناضة|كابتشينو/i.test(
        text,
      ))
  ) {
    return "beverage";
  }

  const energy = finiteNonNegative(food.energy, 0);
  const qty = finiteNonNegative(food.multiplier ?? food.quantity, 1) || 1;
  const effectiveKcal = energy * qty;

  if (COMPOUND_ITEM_RE.test(text) && effectiveKcal >= 260) {
    return "compound_item";
  }

  if (
    catId === 9 ||
    catId === 12 ||
    (FRUIT_OR_SNACK_RE.test(text) && effectiveKcal <= 260) ||
    (effectiveKcal > 0 && effectiveKcal <= 180 && qty <= 1.25 && catId !== 14)
  ) {
    return "fruit_snack";
  }

  return "main_meal";
};

export const inferSlotRole = (slotId: string): LiveSlotDescriptor["role"] => {
  if (slotId === MealTime.Drink || /drink|beverage|juice/i.test(slotId)) {
    return "beverage";
  }
  if (slotId === MealTime.Snack || /snack/i.test(slotId)) {
    return "snack";
  }
  if (slotId === MealTime.PreWorkout || slotId === MealTime.PostWorkout) {
    return "workout";
  }
  if (slotId === MealTime.QuickMeal) {
    return "quick";
  }
  if (slotId === MealTime.Supplements) {
    return "supplement";
  }
  if (
    slotId === MealTime.Breakfast ||
    slotId === MealTime.Lunch ||
    slotId === MealTime.Dinner ||
    slotId === MealTime.Meal4 ||
    slotId === MealTime.Meal5 ||
    slotId === MealTime.Meal6
  ) {
    return "main";
  }
  return "custom";
};

/**
 * Normalizes any runtime slot list (any length: 1, 3, 5, 7, >6, custom IDs,
 * pre-breakfast slots) into deduplicated active `LiveSlotDescriptor` entries.
 */
export const normalizeLiveSlots = (
  rawSlots: readonly (string | LiveSlotDescriptor)[],
  labelOverrides?: Readonly<Record<string, string>>,
): LiveSlotDescriptor[] => {
  const seen = new Set<string>();
  const out: LiveSlotDescriptor[] = [];
  for (const entry of rawSlots) {
    const id = (typeof entry === "string" ? entry : entry.id).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const descriptor: LiveSlotDescriptor =
      typeof entry === "string"
        ? {
            id,
            role: inferSlotRole(id),
            active: true,
            ...(labelOverrides?.[id] ? { label: labelOverrides[id] } : {}),
          }
        : {
            ...entry,
            id,
            role: entry.role ?? inferSlotRole(id),
            active: entry.active !== false,
            ...(labelOverrides?.[id] ? { label: labelOverrides[id] } : {}),
          };
    if (descriptor.active === false) continue;
    if (descriptor.role === "supplement") continue;
    out.push(descriptor);
  }
  return out;
};

export const computeSlotListVersion = (
  slots: readonly LiveSlotDescriptor[],
): string =>
  computeDeterministicHash(
    slots.map((s, idx) => `${idx}:${s.id}:${s.role}:${s.label ?? ""}`).join("|"),
  );

/* ---------- Realistic Default Budgets & Zero-Sum Rebalancing ---------- */

const ROLE_WEIGHT: Record<LiveSlotDescriptor["role"], number> = {
  main: 0.28,
  snack: 0.11, // science-aligned snack share (~10-12%)
  beverage: 0.055, // realistic beverage/juice calorie budget (~5-6%)
  workout: 0.14,
  quick: 0.12,
  custom: 0.2,
  supplement: 0,
};

const BUILTIN_SLOT_WEIGHT: Partial<Record<string, number>> = {
  [MealTime.Breakfast]: 0.26,
  [MealTime.Lunch]: 0.34,
  [MealTime.Dinner]: 0.26,
  [MealTime.Meal4]: 0.18,
  [MealTime.Meal5]: 0.18,
  [MealTime.Meal6]: 0.16,
  [MealTime.Snack]: 0.11,
  [MealTime.Drink]: 0.055,
  [MealTime.PreWorkout]: 0.11,
  [MealTime.PostWorkout]: 0.14,
  [MealTime.QuickMeal]: 0.12,
  [MealTime.Supplements]: 0,
};

/**
 * Computes realistic default calorie budgets across ANY live slot list
 * (including Beverages & Snacks so they are never zeroed or omitted).
 * Guarantees exact sum === `dailyGoalKcal` via deterministic remainder rounding.
 */
export const computeRealisticDefaultSlotTargets = (
  dailyGoalKcal: number,
  slots: readonly LiveSlotDescriptor[],
  minFloor: number = DEFAULT_MIN_SLOT_CALORIE_FLOOR,
): Record<string, number> => {
  const result: Record<string, number> = {};
  const safeGoal = safeRound(dailyGoalKcal);
  if (slots.length === 0 || safeGoal <= 0) {
    slots.forEach((s) => {
      result[s.id] = 0;
    });
    return result;
  }

  const effectiveFloor = Math.min(
    Math.max(0, Math.floor(minFloor)),
    Math.floor(safeGoal / slots.length),
  );
  const rawWeights = slots.map(
    (slot) => BUILTIN_SLOT_WEIGHT[slot.id] ?? ROLE_WEIGHT[slot.role] ?? 0.2,
  );
  const positiveWeights = rawWeights.map((w) => (w > 0 ? w : 0.05));
  const weightSum = positiveWeights.reduce((acc, w) => acc + w, 0) || 1;

  // Initial floor-aware proportional split
  const allocs = positiveWeights.map((w) =>
    Math.max(effectiveFloor, Math.round((safeGoal * w) / weightSum)),
  );
  let diff = safeGoal - allocs.reduce((acc, v) => acc + v, 0);

  // Distribute rounding / floor-clamping remainder deterministically from last slot backwards
  let guard = 0;
  while (diff !== 0 && guard < slots.length * 4) {
    guard += 1;
    let progressed = false;
    for (let i = allocs.length - 1; i >= 0 && diff !== 0; i -= 1) {
      if (diff > 0) {
        allocs[i] += 1;
        diff -= 1;
        progressed = true;
      } else if (allocs[i] > effectiveFloor) {
        allocs[i] -= 1;
        diff += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  // Final guaranteed remainder assignment to last slot if anything remains
  if (diff !== 0 && allocs.length > 0) {
    allocs[allocs.length - 1] = Math.max(0, allocs[allocs.length - 1] + diff);
  }

  slots.forEach((slot, idx) => {
    result[slot.id] = allocs[idx];
  });
  return result;
};

export interface RebalanceResult {
  targets: Record<string, number>;
  sum: number;
  hasLockedOverflow: boolean;
  lockedOverflowKcal: number;
  minFloorApplied: number;
}

/**
 * Zero-sum deterministic rebalance respecting:
 * - Locked/pinned slots (never overwritten)
 * - Manual overrides on unlocked slots
 * - Safe minimum calorie floor per active unlocked slot
 * - Remainder assigned to the last unlocked slot so `sum === dailyGoalKcal`
 *   (unless locked slots alone exceed `dailyGoalKcal`, surfaced explicitly).
 */
export const rebalanceSlotTargets = (params: {
  dailyGoalKcal: number;
  slots: readonly LiveSlotDescriptor[];
  baseTargets?: Readonly<Record<string, number>>;
  overrides?: Readonly<Record<string, number>>;
  lockedSlotIds?: readonly string[];
  minFloor?: number;
}): RebalanceResult => {
  const safeGoal = safeRound(params.dailyGoalKcal);
  const { slots, overrides = {}, lockedSlotIds = [] } = params;
  if (slots.length === 0 || safeGoal <= 0) {
    const empty: Record<string, number> = {};
    slots.forEach((s) => {
      empty[s.id] = 0;
    });
    return {
      targets: empty,
      sum: 0,
      hasLockedOverflow: false,
      lockedOverflowKcal: 0,
      minFloorApplied: 0,
    };
  }

  const base =
    params.baseTargets && Object.keys(params.baseTargets).length > 0
      ? params.baseTargets
      : computeRealisticDefaultSlotTargets(safeGoal, slots, params.minFloor);

  const lockedSet = new Set(lockedSlotIds.filter((id) => slots.some((s) => s.id === id)));
  const targets: Record<string, number> = {};

  // 1. Apply locked slots verbatim (never mutated)
  let lockedSum = 0;
  for (const slot of slots) {
    if (lockedSet.has(slot.id)) {
      const overrideVal = overrides[slot.id];
      const val =
        typeof overrideVal === "number" && Number.isFinite(overrideVal) && overrideVal >= 0
          ? Math.round(overrideVal)
          : safeRound(base[slot.id] ?? 0);
      targets[slot.id] = val;
      lockedSum += val;
    }
  }

  const unlockedSlots = slots.filter((s) => !lockedSet.has(s.id));
  if (unlockedSlots.length === 0) {
    const overflow = Math.max(0, lockedSum - safeGoal);
    return {
      targets,
      sum: lockedSum,
      hasLockedOverflow: overflow > 0,
      lockedOverflowKcal: overflow,
      minFloorApplied: 0,
    };
  }

  const remainingGoal = Math.max(0, safeGoal - lockedSum);
  const lockedOverflowKcal = Math.max(0, lockedSum - safeGoal);
  const hasLockedOverflow = lockedOverflowKcal > 0;
  const requestedFloor =
    typeof params.minFloor === "number" && Number.isFinite(params.minFloor) && params.minFloor >= 0
      ? Math.floor(params.minFloor)
      : DEFAULT_MIN_SLOT_CALORIE_FLOOR;
  const effectiveFloor = hasLockedOverflow
    ? 0
    : Math.min(requestedFloor, Math.floor(remainingGoal / unlockedSlots.length));

  // Separate explicit unlocked overrides from flexible unlocked slots ONLY when there are flexible peers;
  // otherwise scale all unlocked slots proportionally.
  const unlockedWithOverride = unlockedSlots.filter(
    (s) =>
      typeof overrides[s.id] === "number" &&
      Number.isFinite(overrides[s.id]) &&
      overrides[s.id] >= 0,
  );
  const flexibleSlots = unlockedSlots.filter(
    (s) => !unlockedWithOverride.some((o) => o.id === s.id),
  );

  if (flexibleSlots.length > 0 && unlockedWithOverride.length > 0) {
    const minNeededForFlexible = effectiveFloor * flexibleSlots.length;
    const maxForOverrides = Math.max(0, remainingGoal - minNeededForFlexible);
    let overrideSum = unlockedWithOverride.reduce(
      (acc, s) => acc + Math.max(effectiveFloor, Math.round(overrides[s.id])),
      0,
    );

    if (overrideSum <= maxForOverrides) {
      unlockedWithOverride.forEach((s) => {
        targets[s.id] = Math.max(effectiveFloor, Math.round(overrides[s.id]));
      });
    } else {
      // Scale overrides proportionally so flexible slots retain at least effectiveFloor
      const scale = overrideSum > 0 ? maxForOverrides / overrideSum : 0;
      overrideSum = 0;
      unlockedWithOverride.forEach((s, idx) => {
        const rawVal = Math.max(effectiveFloor, Math.round(overrides[s.id]));
        const scaled =
          idx === unlockedWithOverride.length - 1
            ? Math.max(effectiveFloor, maxForOverrides - overrideSum)
            : Math.max(effectiveFloor, Math.round(rawVal * scale));
        targets[s.id] = scaled;
        overrideSum += scaled;
      });
    }

    const flexPool = Math.max(0, remainingGoal - overrideSum);
    const flexBaseSum = flexibleSlots.reduce(
      (acc, s) => acc + Math.max(1, safeRound(base[s.id] ?? 1)),
      0,
    );
    let allocatedFlex = 0;
    flexibleSlots.forEach((s, idx) => {
      if (idx === flexibleSlots.length - 1) {
        targets[s.id] = Math.max(0, flexPool - allocatedFlex);
      } else {
        const weight = Math.max(1, safeRound(base[s.id] ?? 1)) / (flexBaseSum || 1);
        const val = Math.max(effectiveFloor, Math.round(flexPool * weight));
        targets[s.id] = val;
        allocatedFlex += val;
      }
    });
  } else {
    const sourceWeights = unlockedSlots.map((s) => {
      const ov = overrides[s.id];
      if (typeof ov === "number" && Number.isFinite(ov) && ov >= 0) return Math.max(1, ov);
      return Math.max(1, safeRound(base[s.id] ?? 1));
    });
    const sumWeights = sourceWeights.reduce((acc, w) => acc + w, 0) || 1;
    let allocated = 0;
    unlockedSlots.forEach((s, idx) => {
      if (idx === unlockedSlots.length - 1) {
        targets[s.id] = Math.max(0, remainingGoal - allocated);
      } else {
        const val = Math.max(
          effectiveFloor,
          Math.round((remainingGoal * sourceWeights[idx]) / sumWeights),
        );
        targets[s.id] = val;
        allocated += val;
      }
    });
  }

  // Deterministic final rounding adjustment assigned to the LAST unlocked slot
  const lastUnlocked = unlockedSlots[unlockedSlots.length - 1];
  const currentUnlockedSum = unlockedSlots.reduce(
    (acc, s) => acc + safeRound(targets[s.id] ?? 0),
    0,
  );
  const diff = remainingGoal - currentUnlockedSum;
  if (diff !== 0 && lastUnlocked) {
    targets[lastUnlocked.id] = Math.max(0, (targets[lastUnlocked.id] ?? 0) + diff);
  }

  // Ensure exact floor on earlier unlocked slots only if sum permits
  const finalSum = slots.reduce((acc, s) => acc + (targets[s.id] ?? 0), 0);
  return {
    targets,
    sum: finalSum,
    hasLockedOverflow,
    lockedOverflowKcal,
    minFloorApplied: effectiveFloor,
  };
};

/**
 * One-tap "absorb delta across remaining unlocked slots" helper.
 * Shifts `deltaKcal` from an edited/over-consumed slot across the remaining
 * unlocked slots while preserving locked slots and the daily goal total.
 */
export const absorbDeltaAcrossUnlockedSlots = (params: {
  sourceSlotId: string;
  deltaKcal: number;
  dailyGoalKcal: number;
  slots: readonly LiveSlotDescriptor[];
  currentTargets: Readonly<Record<string, number>>;
  lockedSlotIds?: readonly string[];
  minFloor?: number;
}): RebalanceResult => {
  const safeDelta = Number.isFinite(params.deltaKcal) ? Math.round(params.deltaKcal) : 0;
  const currentSource = safeRound(params.currentTargets[params.sourceSlotId] ?? 0);
  const nextSource = Math.max(0, currentSource + safeDelta);
  const nextLocked = Array.from(
    new Set([...(params.lockedSlotIds ?? []), params.sourceSlotId]),
  );
  return rebalanceSlotTargets({
    dailyGoalKcal: params.dailyGoalKcal,
    slots: params.slots,
    baseTargets: params.currentTargets,
    overrides: {
      ...params.currentTargets,
      [params.sourceSlotId]: nextSource,
    },
    lockedSlotIds: nextLocked,
    minFloor: params.minFloor,
  });
};

/* ---------- Confidence-Gated Learned Preference Engine ---------- */

const isValidPositiveTimestamp = (ms: unknown): ms is number =>
  typeof ms === "number" && Number.isFinite(ms) && ms > 0;

export const isWeekendDate = (date: Date): boolean => {
  const day = date.getDay();
  return day === 0 || day === 6 || day === 5; // Fri/Sat/Sun friendly across EN/AR locales
};

const decayWeight = (eventMs: number, nowMs: number): number => {
  const ageDays = Math.max(0, (nowMs - eventMs) / (1000 * 60 * 60 * 24));
  if (ageDays > LEARNED_WINDOW_DAYS) return 0;
  return Math.pow(0.5, ageDays / LEARNED_RECENCY_HALF_LIFE_DAYS);
};

export interface LearnedAffinityScore {
  bestSlotId: string | null;
  confidence: number;
  runnerUpSlotId: string | null;
  runnerUpScore: number;
  usedFallbackForMissingSlot: boolean;
  switchCostHeld: boolean;
  antiThrashHeld: boolean;
  totalDecayedWeight: number;
}

/**
 * Evaluates a single item's learned preference against the LIVE ordered slot list.
 * - Uses normalized item key, serving bucket, weekday/weekend rolling window,
 *   recency exponential decay, switch-cost damping, anti-thrashing stability guard,
 *   and deterministic tie-breaking by live slot order then lexical ID.
 */
export const evaluateLearnedAffinity = (params: {
  entry: LearnedPreferenceEntry | null | undefined;
  liveSlots: readonly LiveSlotDescriptor[];
  now: Date;
  servingBucket: ServingBucket;
  currentSlotId?: string | null;
}): LearnedAffinityScore => {
  const { entry, liveSlots, now, servingBucket, currentSlotId } = params;
  if (!entry || liveSlots.length === 0) {
    return {
      bestSlotId: null,
      confidence: 0,
      runnerUpSlotId: null,
      runnerUpScore: 0,
      usedFallbackForMissingSlot: false,
      switchCostHeld: false,
      antiThrashHeld: false,
      totalDecayedWeight: 0,
    };
  }

  const liveSlotMap = new Map(liveSlots.map((s, idx) => [s.id, idx]));
  const nowMs = now.getTime();
  const weekend = isWeekendDate(now);
  const currentHour = now.getHours() + now.getMinutes() / 60;

  const scores = new Map<string, number>();
  let totalWeight = 0;

  const events = Array.isArray(entry.recentEvents)
    ? entry.recentEvents.slice(-MAX_HISTORY_EVAL_LOGS)
    : [];

  if (events.length > 0) {
    for (const ev of events) {
      if (!ev || typeof ev.slotId !== "string" || !isValidPositiveTimestamp(ev.tsMs)) {
        continue;
      }
      const w = decayWeight(ev.tsMs, nowMs);
      if (w <= 0) continue;
      // Context boosts: same weekday/weekend pattern & same serving bucket & similar hour window
      const dayBoost = ev.isWeekend === weekend ? 1.25 : 0.8;
      const servingBoost = ev.servingBucket === servingBucket ? 1.3 : 0.85;
      const hourDiff = Math.min(
        Math.abs(ev.hour - currentHour),
        24 - Math.abs(ev.hour - currentHour),
      );
      const timeBoost = hourDiff <= 2 ? 1.25 : hourDiff <= 4 ? 1.0 : 0.75;
      const weighted = w * dayBoost * servingBoost * timeBoost;
      scores.set(ev.slotId, (scores.get(ev.slotId) ?? 0) + weighted);
      totalWeight += weighted;
    }
  } else {
    // Fallback to aggregate counters when only summary metadata exists
    const bucketCounts = entry.servingBucketCounts?.[servingBucket];
    const sourceMap = bucketCounts && Object.keys(bucketCounts).length > 0
      ? bucketCounts
      : entry.slotCounts;
    const baseDecay = isValidPositiveTimestamp(entry.lastTimestampMs)
      ? Math.max(0.25, decayWeight(entry.lastTimestampMs, nowMs))
      : 0.5;
    for (const [slotId, count] of Object.entries(sourceMap ?? {})) {
      const safeCount = finiteNonNegative(count, 0);
      if (safeCount <= 0) continue;
      const weighted = safeCount * baseDecay;
      scores.set(slotId, weighted);
      totalWeight += weighted;
    }
  }

  if (totalWeight <= 0 || scores.size === 0) {
    return {
      bestSlotId: null,
      confidence: 0,
      runnerUpSlotId: null,
      runnerUpScore: 0,
      usedFallbackForMissingSlot: false,
      switchCostHeld: false,
      antiThrashHeld: false,
      totalDecayedWeight: 0,
    };
  }

  // Deterministic ranking: score desc, then live slot order asc, then slotId asc
  const rankedAll = Array.from(scores.entries()).sort((a, b) => {
    if (Math.abs(b[1] - a[1]) > 0.0001) return b[1] - a[1];
    const aIdx = liveSlotMap.get(a[0]) ?? 9999;
    const bIdx = liveSlotMap.get(b[0]) ?? 9999;
    if (aIdx !== bIdx) return aIdx - bIdx;
    return a[0].localeCompare(b[0]);
  });

  const topHistoricalSlot = rankedAll[0][0];
  const topSlotMissing = !liveSlotMap.has(topHistoricalSlot);

  const rankedLive = rankedAll.filter(([slotId]) => liveSlotMap.has(slotId));
  if (rankedLive.length === 0) {
    return {
      bestSlotId: null,
      confidence: 0,
      runnerUpSlotId: null,
      runnerUpScore: 0,
      usedFallbackForMissingSlot: topSlotMissing,
      switchCostHeld: false,
      antiThrashHeld: false,
      totalDecayedWeight: round1(totalWeight),
    };
  }

  const [bestId, bestScore] = rankedLive[0];
  const [runnerId, runnerScore] = rankedLive[1] ?? [null, 0];
  const rawConfidence = entry.pinned ? 0.99 : clamp(bestScore / totalWeight, 0, 1);

  let resolvedBestId = bestId;
  let switchCostHeld = false;
  let antiThrashHeld = false;

  // Switch-cost damping: avoid noisy flip-flop if user currently holds a strong valid slot
  if (
    !entry.pinned &&
    currentSlotId &&
    liveSlotMap.has(currentSlotId) &&
    currentSlotId !== bestId
  ) {
    const currentShare = (scores.get(currentSlotId) ?? 0) / totalWeight;
    if (rawConfidence - currentShare < LEARNED_SWITCH_COST_PENALTY) {
      resolvedBestId = currentSlotId;
      switchCostHeld = true;
    }
  }

  // Anti-thrashing stability guard: require repeated intentional edits before flipping away from entry.slotId
  if (
    !entry.pinned &&
    !switchCostHeld &&
    entry.slotId &&
    liveSlotMap.has(entry.slotId) &&
    entry.slotId !== bestId &&
    entry.pendingSwitch &&
    entry.pendingSwitch.candidateSlotId === bestId &&
    entry.pendingSwitch.consecutiveCount < LEARNED_ANTI_THRASH_MIN_EDITS
  ) {
    resolvedBestId = entry.slotId;
    antiThrashHeld = true;
  }

  return {
    bestSlotId: resolvedBestId,
    confidence: round1(rawConfidence * 100) / 100,
    runnerUpSlotId: runnerId,
    runnerUpScore: round1(runnerScore),
    usedFallbackForMissingSlot: topSlotMissing,
    switchCostHeld,
    antiThrashHeld,
    totalDecayedWeight: round1(totalWeight),
  };
};

/**
 * Records a valid committed meal log OR post-save move into the learned preference
 * map without mutating locked slot targets or historical timestamps.
 * Enforces anti-thrashing: a single contradictory edit queues a pending switch
 * instead of immediately overwriting an established preference.
 */
export const updateLearnedPreferenceRecord = (params: {
  existing?: LearnedPreferenceEntry | null;
  itemKey: string;
  targetSlotId: string;
  slotLabelSnapshot?: string;
  timestampMs: number;
  servingBucket: ServingBucket;
  isPostSaveEdit?: boolean;
}): LearnedPreferenceEntry => {
  const {
    existing,
    itemKey,
    targetSlotId,
    slotLabelSnapshot,
    timestampMs,
    servingBucket,
    isPostSaveEdit = false,
  } = params;

  const dateObj = new Date(timestampMs);
  const weekend = isWeekendDate(dateObj);
  const hour = dateObj.getHours() + dateObj.getMinutes() / 60;

  const slotCounts: Record<string, number> = { ...(existing?.slotCounts ?? {}) };
  slotCounts[targetSlotId] = (slotCounts[targetSlotId] ?? 0) + 1;

  const servingBucketCounts: LearnedPreferenceEntry["servingBucketCounts"] = {
    ...(existing?.servingBucketCounts ?? {}),
  };
  const bucketMap = { ...(servingBucketCounts[servingBucket] ?? {}) };
  bucketMap[targetSlotId] = (bucketMap[targetSlotId] ?? 0) + 1;
  servingBucketCounts[servingBucket] = bucketMap;

  const recentEvents = [
    ...(existing?.recentEvents ?? []).filter(
      (ev) => ev && isValidPositiveTimestamp(ev.tsMs),
    ),
    {
      slotId: targetSlotId,
      tsMs: timestampMs,
      isWeekend: weekend,
      servingBucket,
      hour,
    },
  ].slice(-MAX_HISTORY_EVAL_LOGS);

  let nextSlotId = existing?.slotId ?? targetSlotId;
  let pendingSwitch: LearnedPreferenceEntry["pendingSwitch"] = null;

  if (existing?.pinned) {
    nextSlotId = existing.slotId;
  } else if (!existing || existing.slotId === targetSlotId) {
    nextSlotId = targetSlotId;
    pendingSwitch = null;
  } else if (isPostSaveEdit || existing.totalCount >= 2) {
    const prevPending = existing.pendingSwitch;
    const nextCount =
      prevPending && prevPending.candidateSlotId === targetSlotId
        ? prevPending.consecutiveCount + 1
        : 1;
    if (nextCount >= LEARNED_ANTI_THRASH_MIN_EDITS) {
      nextSlotId = targetSlotId;
      pendingSwitch = null;
    } else {
      nextSlotId = existing.slotId;
      pendingSwitch = {
        candidateSlotId: targetSlotId,
        consecutiveCount: nextCount,
        lastAtMs: timestampMs,
      };
    }
  } else {
    nextSlotId = targetSlotId;
  }

  const prevHour = existing?.typicalHour ?? hour;
  const prevWeekendHour = existing?.typicalWeekendHour ?? hour;

  return {
    itemKey,
    slotId: nextSlotId,
    slotLabelSnapshot: slotLabelSnapshot ?? existing?.slotLabelSnapshot,
    totalCount: (existing?.totalCount ?? 0) + 1,
    weekdayCount: (existing?.weekdayCount ?? 0) + (weekend ? 0 : 1),
    weekendCount: (existing?.weekendCount ?? 0) + (weekend ? 1 : 0),
    lastTimestampMs: Math.max(existing?.lastTimestampMs ?? 0, timestampMs),
    typicalHour: weekend ? existing?.typicalHour ?? null : round1((prevHour * 2 + hour) / 3),
    typicalWeekendHour: weekend
      ? round1((prevWeekendHour * 2 + hour) / 3)
      : existing?.typicalWeekendHour ?? null,
    servingBucketCounts,
    slotCounts,
    pendingSwitch,
    recentEvents,
    pinned: existing?.pinned ?? false,
  };
};

/* ---------- Dynamic Routing Priority Chain & Conflict Matrix ---------- */

export const detectRapidFollowUpIntent = (params: {
  semanticTag: SemanticMealTag;
  nowMs: number;
  lastMainMealTimestampMs?: number | null;
}): RoutingIntent => {
  const { semanticTag, nowMs, lastMainMealTimestampMs } = params;
  if (
    (semanticTag === "beverage" || semanticTag === "fruit_snack") &&
    isValidPositiveTimestamp(lastMainMealTimestampMs)
  ) {
    const diffMinutes = (nowMs - lastMainMealTimestampMs) / (1000 * 60);
    if (diffMinutes >= 0 && diffMinutes <= RAPID_FOLLOWUP_WINDOW_MINUTES) {
      return "follow_up_addon";
    }
  }
  return "main_entry";
};

/**
 * Resolves the target meal slot using the strict priority chain and conflict matrix:
 * 1. Explicit user-selected override (ALWAYS wins)
 * 2. Off-Day / Social Mode (pauses automatic spillover & cap nudges)
 * 3. Context-aware learned preference (high confidence; keeps slot with warning unless strictNoOverflow)
 * 4. Semantic match (`beverage` -> beverage slot, `fruit_snack` -> snack slot)
 * 5. Sequential scan through live ordered slots skipping reached/full slots
 * 6. Safe non-blocking fallback / soft suggestion
 */
export const resolveTargetSlot = (params: {
  food: LiveFoodCandidate;
  liveSlots: readonly LiveSlotDescriptor[];
  slotBudgets: readonly SlotBudgetSnapshot[];
  learnedPreferences?: Readonly<Record<string, LearnedPreferenceEntry>>;
  explicitOverrideSlotId?: string | null;
  lastMainMealTimestampMs?: number | null;
  lastMainMealSlotId?: string | null;
  actualTimeIso?: string;
  now?: Date;
  offDayMode?: boolean;
  strictNoOverflow?: boolean;
}): RoutedItemDecision => {
  const {
    food,
    liveSlots,
    slotBudgets,
    learnedPreferences = {},
    explicitOverrideSlotId,
    lastMainMealTimestampMs,
    lastMainMealSlotId,
    now = new Date(),
    offDayMode = false,
    strictNoOverflow = false,
  } = params;

  const actualTime = params.actualTimeIso ?? now.toISOString();
  const itemKey = normalizeItemKey(food);
  const servingBucket = inferServingBucket(
    food.multiplier ?? food.quantity,
    food.energy,
  );
  const semanticTag = classifySemanticTag(food);
  const intent = detectRapidFollowUpIntent({
    semanticTag,
    nowMs: now.getTime(),
    lastMainMealTimestampMs,
  });

  const notices: RoutingNotice[] = [];
  const budgetById = new Map(slotBudgets.map((b) => [b.slotId, b]));
  const liveIds = new Set(liveSlots.map((s) => s.id));
  const firstLiveSlot = liveSlots[0]?.id ?? MealTime.Breakfast;

  const beverageSlot = liveSlots.find((s) => s.role === "beverage")?.id ?? null;
  const snackSlot = liveSlots.find((s) => s.role === "snack")?.id ?? null;
  const nextOpenSlot = (preferredExclude?: string): string | null => {
    for (const slot of liveSlots) {
      if (preferredExclude && slot.id === preferredExclude) continue;
      if (slot.role === "supplement") continue;
      const b = budgetById.get(slot.id);
      if (!b || !b.isReached) {
        return slot.id;
      }
    }
    return null;
  };

  if (offDayMode) {
    notices.push({
      id: "notice-off-day",
      kind: "off_day_active",
      severity: "info",
    });
  }

  if (intent === "follow_up_addon" && lastMainMealSlotId && liveIds.has(lastMainMealSlotId)) {
    notices.push({
      id: `notice-followup-${itemKey}`,
      kind: "follow_up_addon_hint",
      severity: "info",
      suggestedSlotId: lastMainMealSlotId,
    });
  }

  // Priority 1: Explicit manual override always wins (even during Off-Day / over-cap)
  if (explicitOverrideSlotId && liveIds.has(explicitOverrideSlotId)) {
    const budget = budgetById.get(explicitOverrideSlotId);
    const overCap = Boolean(!offDayMode && budget && budget.isReached);
    return {
      itemKey,
      destinationSlot: explicitOverrideSlotId,
      actualTime,
      semanticTag,
      routingSource: "manual_override",
      intent,
      servingBucket,
      confidence: 1,
      reasonCode: "manual_override",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: overCap,
      slotDeletedOrRenamedFallback: false,
      notices,
    };
  }

  // Check if explicit override referenced a deleted/renamed slot
  let slotDeletedOrRenamedFallback = false;
  if (explicitOverrideSlotId && !liveIds.has(explicitOverrideSlotId)) {
    slotDeletedOrRenamedFallback = true;
    notices.push({
      id: `notice-missing-slot-${explicitOverrideSlotId}`,
      kind: "slot_missing_fallback",
      severity: "warning",
      slotId: explicitOverrideSlotId,
    });
  }

  // Off-Day / Social Mode skips automatic spillover & cap nudges
  if (offDayMode) {
    const target =
      (semanticTag === "beverage" && beverageSlot) ||
      (semanticTag === "fruit_snack" && snackSlot) ||
      (lastMainMealSlotId && liveIds.has(lastMainMealSlotId) ? lastMainMealSlotId : firstLiveSlot);
    return {
      itemKey,
      destinationSlot: target,
      actualTime,
      semanticTag,
      routingSource: "off_day_logged",
      intent,
      servingBucket,
      confidence: 1,
      reasonCode: "off_day_active",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: false,
      slotDeletedOrRenamedFallback,
      notices,
    };
  }

  // Priority 2: Confidence-gated learned preference
  const prefEntry = itemKey ? learnedPreferences[itemKey] : undefined;
  const affinity = evaluateLearnedAffinity({
    entry: prefEntry,
    liveSlots,
    now,
    servingBucket,
    currentSlotId: prefEntry?.slotId ?? null,
  });

  if (affinity.usedFallbackForMissingSlot) {
    slotDeletedOrRenamedFallback = true;
    notices.push({
      id: `notice-pref-missing-${itemKey}`,
      kind: "slot_missing_fallback",
      severity: "warning",
      slotId: prefEntry?.slotId,
    });
  }

  if (affinity.switchCostHeld) {
    notices.push({
      id: `notice-switch-held-${itemKey}`,
      kind: "switch_cost_held",
      severity: "info",
      slotId: affinity.bestSlotId ?? undefined,
    });
  }

  if (affinity.antiThrashHeld) {
    notices.push({
      id: `notice-antithrash-${itemKey}`,
      kind: "anti_thrash_held",
      severity: "info",
      slotId: affinity.bestSlotId ?? undefined,
    });
  }

  if (
    affinity.bestSlotId &&
    affinity.confidence >= LEARNED_HIGH_CONFIDENCE_THRESHOLD &&
    liveIds.has(affinity.bestSlotId)
  ) {
    const learnedBudget = budgetById.get(affinity.bestSlotId);
    const isFull = Boolean(learnedBudget && learnedBudget.isReached);

    if (isFull && strictNoOverflow) {
      const rerouted = nextOpenSlot(affinity.bestSlotId);
      if (rerouted) {
        notices.push({
          id: `notice-strict-reroute-${itemKey}`,
          kind: "strict_overflow_rerouted",
          severity: "warning",
          slotId: affinity.bestSlotId,
          suggestedSlotId: rerouted,
        });
        return {
          itemKey,
          destinationSlot: rerouted,
          actualTime,
          semanticTag,
          routingSource: "sequential_live_scan",
          intent,
          servingBucket,
          confidence: affinity.confidence,
          reasonCode: "strict_overflow_rerouted",
          isSoftSuggestion: false,
          suggestedAlternateSlot: affinity.bestSlotId,
          fallbackUsed: true,
          overCapWarning: false,
          slotDeletedOrRenamedFallback,
          notices,
        };
      }
    }

    if (isFull) {
      notices.push({
        id: `notice-overcap-kept-${affinity.bestSlotId}`,
        kind: "over_cap_learned_kept",
        severity: "warning",
        slotId: affinity.bestSlotId,
      });
    }

    return {
      itemKey,
      destinationSlot: affinity.bestSlotId,
      actualTime,
      semanticTag,
      routingSource: "learned_preference",
      intent,
      servingBucket,
      confidence: affinity.confidence,
      reasonCode: isFull ? "over_cap_learned_kept" : "learned_preference",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: isFull,
      slotDeletedOrRenamedFallback,
      notices,
    };
  }

  // Priority 3: Semantic matching for clear Beverages / Snacks cases
  if (semanticTag === "beverage" && beverageSlot) {
    const bevBudget = budgetById.get(beverageSlot);
    const isFull = Boolean(bevBudget && bevBudget.isReached);
    if (isFull && strictNoOverflow) {
      const rerouted = nextOpenSlot(beverageSlot);
      if (rerouted) {
        notices.push({
          id: `notice-strict-bev-${itemKey}`,
          kind: "strict_overflow_rerouted",
          severity: "warning",
          slotId: beverageSlot,
          suggestedSlotId: rerouted,
        });
        return {
          itemKey,
          destinationSlot: rerouted,
          actualTime,
          semanticTag,
          routingSource: "sequential_live_scan",
          intent,
          servingBucket,
          confidence: 0.72,
          reasonCode: "strict_overflow_rerouted",
          isSoftSuggestion: false,
          suggestedAlternateSlot: beverageSlot,
          fallbackUsed: true,
          overCapWarning: false,
          slotDeletedOrRenamedFallback,
          notices,
        };
      }
    }
    if (isFull) {
      notices.push({
        id: `notice-overcap-bev-${beverageSlot}`,
        kind: "over_cap_learned_kept",
        severity: "warning",
        slotId: beverageSlot,
      });
    }
    return {
      itemKey,
      destinationSlot: beverageSlot,
      actualTime,
      semanticTag,
      routingSource: "semantic_beverage",
      intent,
      servingBucket,
      confidence: 0.86,
      reasonCode: "semantic_beverage",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: isFull,
      slotDeletedOrRenamedFallback,
      notices,
    };
  }

  if (semanticTag === "fruit_snack" && snackSlot) {
    const snackBudget = budgetById.get(snackSlot);
    const isFull = Boolean(snackBudget && snackBudget.isReached);
    if (isFull && strictNoOverflow) {
      const rerouted = nextOpenSlot(snackSlot);
      if (rerouted) {
        notices.push({
          id: `notice-strict-snack-${itemKey}`,
          kind: "strict_overflow_rerouted",
          severity: "warning",
          slotId: snackSlot,
          suggestedSlotId: rerouted,
        });
        return {
          itemKey,
          destinationSlot: rerouted,
          actualTime,
          semanticTag,
          routingSource: "sequential_live_scan",
          intent,
          servingBucket,
          confidence: 0.7,
          reasonCode: "strict_overflow_rerouted",
          isSoftSuggestion: false,
          suggestedAlternateSlot: snackSlot,
          fallbackUsed: true,
          overCapWarning: false,
          slotDeletedOrRenamedFallback,
          notices,
        };
      }
    }
    if (isFull) {
      notices.push({
        id: `notice-overcap-snack-${snackSlot}`,
        kind: "over_cap_learned_kept",
        severity: "warning",
        slotId: snackSlot,
      });
    }
    return {
      itemKey,
      destinationSlot: snackSlot,
      actualTime,
      semanticTag,
      routingSource: "semantic_snack",
      intent,
      servingBucket,
      confidence: 0.82,
      reasonCode: "semantic_snack",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: isFull,
      slotDeletedOrRenamedFallback,
      notices,
    };
  }

  // Priority 4: Sequential scan through live ordered slots, skipping full slots
  const openSlot = nextOpenSlot();
  if (openSlot) {
    const isLowConfidenceSuggestion =
      affinity.bestSlotId !== null &&
      affinity.confidence > 0 &&
      affinity.confidence < LEARNED_HIGH_CONFIDENCE_THRESHOLD;
    if (isLowConfidenceSuggestion) {
      notices.push({
        id: `notice-lowconf-${itemKey}`,
        kind: "low_confidence_suggestion",
        severity: "info",
        suggestedSlotId: affinity.bestSlotId ?? undefined,
      });
    }
    return {
      itemKey,
      destinationSlot: openSlot,
      actualTime,
      semanticTag,
      routingSource: "sequential_live_scan",
      intent,
      servingBucket,
      confidence: isLowConfidenceSuggestion ? affinity.confidence : 0.65,
      reasonCode: isLowConfidenceSuggestion
        ? "low_confidence_suggestion"
        : "sequential_live_scan",
      isSoftSuggestion: isLowConfidenceSuggestion,
      suggestedAlternateSlot: isLowConfidenceSuggestion
        ? (affinity.bestSlotId ?? undefined)
        : undefined,
      fallbackUsed: false,
      overCapWarning: false,
      slotDeletedOrRenamedFallback,
      notices,
    };
  }

  // Priority 5: Safe non-blocking fallback when all live slots are full
  const fallbackSlot =
    (affinity.bestSlotId && liveIds.has(affinity.bestSlotId)
      ? affinity.bestSlotId
      : firstLiveSlot);
  notices.push({
    id: `notice-all-full-${fallbackSlot}`,
    kind: "all_slots_full_fallback",
    severity: "warning",
    slotId: fallbackSlot,
  });
  return {
    itemKey,
    destinationSlot: fallbackSlot,
    actualTime,
    semanticTag,
    routingSource: "soft_fallback",
    intent,
    servingBucket,
    confidence: 0.4,
    reasonCode: "all_slots_full_fallback",
    isSoftSuggestion: true,
    fallbackUsed: true,
    overCapWarning: true,
    slotDeletedOrRenamedFallback,
    notices,
  };
};

/* ---------- Weekly Budget Smoothing & Trend Indicator ---------- */

export const computeWeeklySmoothingSummary = (params: {
  dailyLogs?: readonly DailyTrackedNutritionTotals[];
  targetDate: string;
  dailyGoalKcal: number;
  enabled?: boolean;
  todayConsumedKcal?: number;
}): WeeklySmoothingSummary => {
  const safeGoal = safeRound(params.dailyGoalKcal);
  const enabled = params.enabled !== false;
  const boundedLogs = Array.isArray(params.dailyLogs)
    ? params.dailyLogs
        .filter(
          (l) =>
            l &&
            typeof l.date === "string" &&
            l.date <= params.targetDate &&
            typeof l.calories === "number" &&
            Number.isFinite(l.calories) &&
            l.calories > 0,
        )
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-7)
    : [];

  const totals = boundedLogs.map((l) => l.calories);
  if (
    typeof params.todayConsumedKcal === "number" &&
    Number.isFinite(params.todayConsumedKcal) &&
    params.todayConsumedKcal > 0 &&
    !boundedLogs.some((l) => l.date === params.targetDate)
  ) {
    totals.push(params.todayConsumedKcal);
  }

  const recentTotals = totals.slice(-7);
  if (recentTotals.length === 0 || safeGoal <= 0) {
    return {
      enabled,
      evaluatedDays: 0,
      rollingAverageKcal: 0,
      rollingGoalKcal: safeGoal,
      dailySmoothedDeltaKcal: 0,
      overageStreakDays: 0,
      trendStatus: "insufficient_data",
    };
  }

  const avg = Math.round(
    recentTotals.reduce((acc, v) => acc + v, 0) / recentTotals.length,
  );
  const smoothedDelta = avg - safeGoal;

  let streak = 0;
  for (let i = recentTotals.length - 1; i >= 0; i -= 1) {
    if (recentTotals[i] > safeGoal) {
      streak += 1;
    } else {
      break;
    }
  }

  const trendStatus: WeeklySmoothingSummary["trendStatus"] =
    streak >= 3
      ? "multi_day_overage"
      : smoothedDelta > 75 || streak >= 1
        ? "mild_overage"
        : "balanced";

  return {
    enabled,
    evaluatedDays: recentTotals.length,
    rollingAverageKcal: avg,
    rollingGoalKcal: safeGoal,
    dailySmoothedDeltaKcal: smoothedDelta,
    overageStreakDays: streak,
    trendStatus,
  };
};

/* ---------- Notice Coalescing ---------- */

export const coalesceRoutingNotices = (
  notices: readonly RoutingNotice[],
): RoutingNotice[] => {
  const byKey = new Map<string, RoutingNotice>();
  for (const notice of notices) {
    const key = `${notice.kind}:${notice.slotId ?? ""}:${notice.suggestedSlotId ?? ""}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.count = (existing.count ?? 1) + 1;
    } else {
      byKey.set(key, { ...notice, count: notice.count ?? 1 });
    }
  }
  return Array.from(byKey.values());
};

/* ---------- Snapshot Builder (Memoized Single Source of Truth) ---------- */

export interface BuildLiveMealSnapshotInput {
  date: string;
  todayDate: string;
  dailyGoalKcal: number;
  liveSlots: readonly (string | LiveSlotDescriptor)[];
  labelOverrides?: Readonly<Record<string, string>>;
  mealsBySlot?: Partial<Record<string, readonly Food[]>>;
  preferences?: Partial<AddMealRoutingPreferences> | null;
  waterMl?: number;
  waterTargetMl?: number;
  dailyLogs?: readonly DailyTrackedNutritionTotals[];
  isDraft?: boolean;
  generatedAt?: string;
  routingPreview?: RoutedItemDecision | null;
}

const snapshotMemoCache = new Map<string, LiveMealSnapshot>();
const MAX_MEMO_ENTRIES = 24;

export const clearLiveMealSnapshotCache = (): void => {
  snapshotMemoCache.clear();
};

export const buildLiveMealSnapshot = (
  input: BuildLiveMealSnapshotInput,
): LiveMealSnapshot => {
  const prefs: AddMealRoutingPreferences = {
    ...createDefaultAddMealRoutingPreferences(),
    ...(input.preferences ?? {}),
  };
  const date = input.date.slice(0, 10);
  const todayDate = input.todayDate.slice(0, 10);
  const isPastDay = date < todayDate;
  const isDraft = Boolean(input.isDraft);
  const orderedSlots = normalizeLiveSlots(input.liveSlots, input.labelOverrides);
  const slotListVersion = computeSlotListVersion(orderedSlots);
  const offDayMode = prefs.offDayDates.includes(date);
  const safeDailyGoal = safeRound(input.dailyGoalKcal);
  const flexibilityMarginKcal = clamp(
    safeRound(prefs.flexibilityMarginKcal),
    0,
    MAX_FLEXIBILITY_MARGIN_KCAL,
  );

  // Aggregate per-slot consumption safely (ignoring NaN, negative, pure supplements)
  let totalConsumedKcal = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let beverageCalories = 0;
  let invalidLogsIgnored = 0;
  let missingMacros = false;
  const slotAgg = new Map<
    string,
    { kcal: number; protein: number; carbs: number; fat: number; count: number }
  >();
  for (const s of orderedSlots) {
    slotAgg.set(s.id, { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 });
  }

  const mealsEntries = Object.entries(input.mealsBySlot ?? {});
  for (const [slotId, items] of mealsEntries) {
    if (!Array.isArray(items) || slotId === MealTime.Supplements) continue;
    for (const item of items) {
      if (!item || typeof item !== "object") {
        invalidLogsIgnored += 1;
        continue;
      }
      if (isPureMicronutrientSupplement(item as unknown as Record<string, unknown>, { mealTime: slotId })) {
        continue;
      }
      const rawMult = item.multiplier;
      const mult =
        rawMult === undefined
          ? 1
          : typeof rawMult === "number" && Number.isFinite(rawMult) && rawMult > 0
            ? rawMult
            : -1;
      const rawEnergy = item.energy;
      if (
        mult <= 0 ||
        typeof rawEnergy !== "number" ||
        !Number.isFinite(rawEnergy) ||
        rawEnergy < 0
      ) {
        invalidLogsIgnored += 1;
        continue;
      }
      const kcal = rawEnergy * mult;
      const p = finiteNonNegative(item.protein, NaN);
      const c = finiteNonNegative(item.carbohydrate, NaN);
      const f = finiteNonNegative(
        item.total_fat ?? (item as { fat?: number }).fat,
        NaN,
      );
      if (Number.isNaN(p) || Number.isNaN(c) || Number.isNaN(f)) {
        missingMacros = true;
      }
      const safeP = Number.isNaN(p) ? 0 : p * mult;
      const safeC = Number.isNaN(c) ? 0 : c * mult;
      const safeF = Number.isNaN(f) ? 0 : f * mult;

      totalConsumedKcal += kcal;
      totalProtein += safeP;
      totalCarbs += safeC;
      totalFat += safeF;

      const semanticTag = classifySemanticTag(item, { slotId });
      if (semanticTag === "beverage" || slotId === MealTime.Drink) {
        beverageCalories += kcal;
      }

      const agg = slotAgg.get(slotId) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 };
      agg.kcal += kcal;
      agg.protein += safeP;
      agg.carbs += safeC;
      agg.fat += safeF;
      agg.count += 1;
      slotAgg.set(slotId, agg);
    }
  }

  // Historical immutability: past days read saved target snapshot verbatim when present
  const historicalSnapshot = isPastDay ? prefs.targetSnapshotsByDate[date] : undefined;
  const historicalSnapshotUsed = Boolean(historicalSnapshot);
  const referenceGoalKcal = historicalSnapshot
    ? safeRound(historicalSnapshot.dailyGoalKcal)
    : safeDailyGoal;

  const referenceTargets = historicalSnapshot
    ? { ...historicalSnapshot.slotTargets }
    : computeRealisticDefaultSlotTargets(referenceGoalKcal, orderedSlots);

  const rebalanced: RebalanceResult = historicalSnapshot
    ? {
        targets: { ...historicalSnapshot.slotTargets },
        sum: orderedSlots.reduce(
          (acc, s) => acc + safeRound(historicalSnapshot.slotTargets[s.id] ?? 0),
          0,
        ),
        hasLockedOverflow: false,
        lockedOverflowKcal: 0,
        minFloorApplied: 0,
      }
    : rebalanceSlotTargets({
        dailyGoalKcal: safeDailyGoal,
        slots: orderedSlots,
        baseTargets: referenceTargets,
        overrides: prefs.slotTargetOverrides,
        lockedSlotIds: prefs.lockedSlots,
      });

  const lockedSet = new Set(prefs.lockedSlots);
  const slotBudgets: SlotBudgetSnapshot[] = orderedSlots.map((slot, idx) => {
    const agg = slotAgg.get(slot.id) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 };
    const target = safeRound(rebalanced.targets[slot.id] ?? 0);
    const refTarget = safeRound(referenceTargets[slot.id] ?? target);
    const consumed = Math.round(agg.kcal);
    const delta = consumed - target;
    const isLocked = lockedSet.has(slot.id);
    const isOverCap = target > 0 ? consumed > target : consumed > 0;
    const isReached = target > 0 ? consumed >= target : consumed > 0;
    const status: SlotBudgetSnapshot["status"] =
      isLocked && isOverCap
        ? "locked_over"
        : isOverCap
          ? "over"
          : isReached
            ? "on_target"
            : "under";
    return {
      slotId: slot.id,
      ...(slot.label ? { label: slot.label } : {}),
      role: slot.role,
      orderIndex: idx,
      referenceTarget: refTarget,
      target,
      consumed,
      delta,
      remaining: Math.max(0, target - consumed),
      isLocked,
      isOverCap,
      isReached,
      status,
      macros: {
        protein: round1(agg.protein),
        carbs: round1(agg.carbs),
        fat: round1(agg.fat),
      },
      itemCount: agg.count,
    };
  });

  const roundedTotalConsumed = Math.round(totalConsumedKcal);
  const realOverageKcal = Math.max(0, roundedTotalConsumed - referenceGoalKcal);
  const isOverDailyGoal = referenceGoalKcal > 0 && roundedTotalConsumed > referenceGoalKcal;
  const isWithinFlexibilityMargin =
    isOverDailyGoal && realOverageKcal <= flexibilityMarginKcal;
  const roundedBeverageCalories = Math.round(beverageCalories);
  const beverageCalorieSharePct =
    roundedTotalConsumed > 0
      ? Math.min(100, Math.round((roundedBeverageCalories / roundedTotalConsumed) * 100))
      : 0;

  const safeWaterMl = safeRound(input.waterMl ?? 0);
  const safeWaterTarget = Math.max(1, safeRound(input.waterTargetMl ?? 2200));
  const hydrationSummary: ReadOnlyHydrationSummary = {
    totalMl: safeWaterMl,
    targetMl: safeWaterTarget,
    progressPct: Math.min(200, Math.round((safeWaterMl / safeWaterTarget) * 100)),
    isOverflow: safeWaterMl > HYDRATION_OVERFLOW_ML_THRESHOLD,
  };

  const weeklySmoothing = computeWeeklySmoothingSummary({
    dailyLogs: input.dailyLogs,
    targetDate: date,
    dailyGoalKcal: referenceGoalKcal,
    enabled: prefs.weeklySmoothingEnabled,
    todayConsumedKcal: roundedTotalConsumed,
  });

  const repeatedGapSlots = slotBudgets
    .filter((b) => b.role === "main" && b.itemCount === 0)
    .map((b) => b.slotId);

  const rawNotices: RoutingNotice[] = [];
  if (offDayMode) {
    rawNotices.push({
      id: "snapshot-off-day",
      kind: "off_day_active",
      severity: "info",
    });
  }
  if (rebalanced.hasLockedOverflow) {
    rawNotices.push({
      id: "snapshot-locked-overflow",
      kind: "locked_overflow_warning",
      severity: "warning",
      deltaKcal: rebalanced.lockedOverflowKcal,
    });
  }
  if (isOverDailyGoal && !offDayMode) {
    rawNotices.push({
      id: "snapshot-real-overage",
      kind: "real_daily_overage",
      severity: "warning",
      deltaKcal: realOverageKcal,
    });
  }
  if (input.routingPreview?.notices?.length) {
    rawNotices.push(...input.routingPreview.notices);
  }
  const notices = coalesceRoutingNotices(rawNotices);

  const snapshotSig = [
    date,
    todayDate,
    isDraft ? "d" : "s",
    slotListVersion,
    referenceGoalKcal,
    roundedTotalConsumed,
    roundedBeverageCalories,
    safeWaterMl,
    offDayMode ? "off" : "on",
    prefs.strictNoOverflow ? "strict" : "flex",
    historicalSnapshotUsed ? "hist" : "live",
    flexibilityMarginKcal,
    weeklySmoothing.trendStatus,
    slotBudgets.map((b) => `${b.slotId}:${b.target}:${b.consumed}:${b.isLocked ? 1 : 0}`).join(","),
    input.routingPreview ? `${input.routingPreview.destinationSlot}:${input.routingPreview.routingSource}` : "",
  ].join("|");
  const snapshotVersion = computeDeterministicHash(snapshotSig);

  const memoKey = `${snapshotVersion}|${input.generatedAt ?? ""}`;
  const cached = snapshotMemoCache.get(memoKey);
  if (cached) return cached;

  const snapshot: LiveMealSnapshot = {
    schemaVersion: LIVE_MEAL_SNAPSHOT_SCHEMA_VERSION,
    snapshotVersion,
    date,
    todayDate,
    isPastDay,
    isDraft,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    slotListVersion,
    orderedSlots,
    slotBudgets,
    dailyGoalKcal: rebalanced.hasLockedOverflow ? rebalanced.sum : referenceGoalKcal,
    referenceGoalKcal,
    totalConsumedKcal: roundedTotalConsumed,
    realOverageKcal,
    isOverDailyGoal,
    hasLockedOverflow: rebalanced.hasLockedOverflow,
    lockedOverflowKcal: rebalanced.lockedOverflowKcal,
    flexibilityMarginKcal,
    isWithinFlexibilityMargin,
    totalMacros: {
      protein: round1(totalProtein),
      carbs: round1(totalCarbs),
      fat: round1(totalFat),
    },
    beverageCalories: roundedBeverageCalories,
    beverageCalorieSharePct,
    hydrationSummary,
    offDayMode,
    strictNoOverflow: prefs.strictNoOverflow,
    weeklySmoothing,
    repeatedGapSlots,
    historicalSnapshotUsed,
    routingPreview: input.routingPreview ?? null,
    notices,
    degradedSignals: {
      missingMacros,
      missingHistory: !Array.isArray(input.dailyLogs) || input.dailyLogs.length === 0,
      invalidLogsIgnored,
    },
  };

  if (snapshotMemoCache.size >= MAX_MEMO_ENTRIES) {
    const oldestKey = snapshotMemoCache.keys().next().value;
    if (oldestKey !== undefined) snapshotMemoCache.delete(oldestKey);
  }
  snapshotMemoCache.set(memoKey, snapshot);
  return snapshot;
};

/* ---------- Advisor Context Contract & Nudge Deduplication ---------- */

export const buildAdvisorContextFromSnapshot = (
  snapshot: LiveMealSnapshot,
  extras?: {
    now?: Date | null;
    wasOverridden?: boolean;
    postSaveMovesCount?: number;
  },
): AdvisorLiveMealContext => {
  const now = extras?.now ?? null;
  const isWeekend = now ? isWeekendDate(now) : false;
  const localHour = now ? now.getHours() : null;
  const nudgeSignature = computeDeterministicHash(
    [
      snapshot.snapshotVersion,
      snapshot.offDayMode ? "off" : "on",
      snapshot.isDraft ? "d" : "s",
      snapshot.realOverageKcal,
      snapshot.weeklySmoothing.trendStatus,
      snapshot.repeatedGapSlots.join(","),
    ].join("|"),
  );

  return {
    schemaVersion: snapshot.schemaVersion,
    snapshotVersion: snapshot.snapshotVersion,
    isDraft: snapshot.isDraft,
    generatedAt: snapshot.generatedAt,
    date: snapshot.date,
    slotListVersion: snapshot.slotListVersion,
    slots: snapshot.slotBudgets.map((b) => ({
      slotId: b.slotId,
      ...(b.label ? { label: b.label } : {}),
      role: b.role,
      orderIndex: b.orderIndex,
      referenceTarget: b.referenceTarget,
      target: b.target,
      consumed: b.consumed,
      delta: b.delta,
      isLocked: b.isLocked,
      status: b.status,
    })),
    dailyGoalKcal: snapshot.dailyGoalKcal,
    referenceGoalKcal: snapshot.referenceGoalKcal,
    totalConsumedKcal: snapshot.totalConsumedKcal,
    realOverageKcal: snapshot.realOverageKcal,
    beverageCalories: snapshot.beverageCalories,
    beverageCalorieSharePct: snapshot.beverageCalorieSharePct,
    hydrationSummary: snapshot.hydrationSummary,
    totalMacros: snapshot.totalMacros,
    repeatedGapSlots: snapshot.repeatedGapSlots,
    offDayMode: snapshot.offDayMode,
    weeklySmoothing: snapshot.weeklySmoothing,
    timingPattern: {
      isWeekend,
      localHour,
    },
    routingMeta: {
      destinationSlot: snapshot.routingPreview?.destinationSlot ?? null,
      semanticTag: snapshot.routingPreview?.semanticTag ?? null,
      source: snapshot.routingPreview?.routingSource ?? null,
      intent: snapshot.routingPreview?.intent ?? null,
      wasOverridden: Boolean(extras?.wasOverridden),
      postSaveMovesCount: safeRound(extras?.postSaveMovesCount ?? 0),
    },
    nudgeSignature,
    historicalSnapshotUsed: snapshot.historicalSnapshotUsed,
    isOverDailyGoal: snapshot.isOverDailyGoal,
  };
};

/**
 * Pure nudge/notification suppression and deduplication guard shared by
 * Home, Daily Tips, local notifications, and the Nutrition Advisor.
 */
export const shouldSuppressCapNudge = (params: {
  snapshot: LiveMealSnapshot;
  lastEmittedSnapshotVersion?: string | null;
  nudgeKind: "cap" | "spillover" | "overage" | "general";
}): { suppressed: boolean; reason: "off_day_mode" | "duplicate_snapshot" | null } => {
  const { snapshot, lastEmittedSnapshotVersion, nudgeKind } = params;
  if (
    snapshot.offDayMode &&
    (nudgeKind === "cap" || nudgeKind === "spillover" || nudgeKind === "overage")
  ) {
    return { suppressed: true, reason: "off_day_mode" };
  }
  if (
    lastEmittedSnapshotVersion &&
    lastEmittedSnapshotVersion === snapshot.snapshotVersion
  ) {
    return { suppressed: true, reason: "duplicate_snapshot" };
  }
  return { suppressed: false, reason: null };
};
