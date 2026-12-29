import type { DailyTrackedNutritionTotals } from "../capabilities";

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
  id: string;
  label?: string;
  role: "main" | "snack" | "beverage" | "workout" | "quick" | "supplement" | "custom";
  active?: boolean;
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
  typicalHour: number | null;
  typicalWeekendHour: number | null;
  servingBucketCounts: Partial<Record<ServingBucket, Partial<Record<string, number>>>>;
  slotCounts: Record<string, number>;
  pendingSwitch?: {
    candidateSlotId: string;
    consecutiveCount: number;
    lastAtMs: number;
  } | null;
  recentEvents?: {
    slotId: string;
    tsMs: number;
    isWeekend: boolean;
    servingBucket: ServingBucket;
    hour: number;
  }[];
  pinned?: boolean;
}

export interface HistoricalTargetSnapshot {
  date: string;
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
  referenceTarget: number;
  target: number;
  consumed: number;
  delta: number;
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

export type WeeklyLogInput = DailyTrackedNutritionTotals;

const WHITESPACE_RE = /\s+/g;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const finiteNonNegative = (value: unknown, fallback = 0): number => {
  if (typeof value !== "number") return fallback;
  if (!Number.isFinite(value)) return fallback;
  if (value < 0) return fallback;
  return value;
};

export const safeRound = (value: number): number =>
  Math.round(finiteNonNegative(value, 0));

export const round1 = (value: number): number =>
  Number.isFinite(value) ? Math.round(value * 10) / 10 : 0;

export const isValidPositiveTimestamp = (ms: unknown): ms is number =>
  typeof ms === "number" && Number.isFinite(ms) && ms > 0;

export const isWeekendDate = (date: Date): boolean => {
  const day = date.getDay();
  return day === 0 || day === 6 || day === 5;
};

export const decayWeight = (eventMs: number, nowMs: number): number => {
  const ageDays = Math.max(0, (nowMs - eventMs) / (1000 * 60 * 60 * 24));
  if (ageDays > LEARNED_WINDOW_DAYS) return 0;
  return Math.pow(0.5, ageDays / LEARNED_RECENCY_HALF_LIFE_DAYS);
};

export const computeDeterministicHash = (input: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

export const computeSlotListVersion = (
  slots: readonly LiveSlotDescriptor[],
): string =>
  computeDeterministicHash(
    slots.map((s, idx) => `${idx}:${s.id}:${s.role}:${s.label ?? ""}`).join("|"),
  );

function slugifyItemName(raw: string): string {
  let slug = "";
  let separatorPending = false;
  for (const character of raw.trim().toLowerCase()) {
    if (/[\p{L}\p{N}]/u.test(character)) {
      if (separatorPending && slug) slug += "_";
      slug += character;
      separatorPending = false;
    } else {
      separatorPending = slug.length > 0;
    }
  }
  return slug;
}

const resolveCandidateIdPart = (item: LiveFoodCandidate): string => {
  if (typeof item.id !== "string") return "";
  return item.id.trim();
};

const resolveCandidateRawName = (item: LiveFoodCandidate): string => {
  if (item.name_en) return item.name_en;
  if (item.name) return item.name;
  if (item.foodName) return item.foodName;
  return item.name_ar ?? "";
};

export const normalizeItemKey = (
  item: LiveFoodCandidate | string | null | undefined,
): string => {
  if (!item) return "";
  if (typeof item === "string") {
    return slugifyItemName(item);
  }
  const idPart = resolveCandidateIdPart(item);
  if (idPart) {
    return `id:${idPart.toLowerCase().replace(WHITESPACE_RE, "_")}`;
  }
  const slug = slugifyItemName(resolveCandidateRawName(item));
  return slug ? `name:${slug}` : "";
};
