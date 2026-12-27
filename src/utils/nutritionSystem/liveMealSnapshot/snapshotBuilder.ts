import { MealTime, type Food } from "@/src/screens/home/types";
import type { DailyTrackedNutritionTotals } from "../capabilities";
import { isPureMicronutrientSupplement } from "../supplementUtils";
import { computeWeeklySmoothingSummary } from "./learnedPreferences";
import {
  ADD_MEAL_ROUTING_SCHEMA_VERSION,
  DEFAULT_FLEXIBILITY_MARGIN_KCAL,
  HYDRATION_OVERFLOW_ML_THRESHOLD,
  LIVE_MEAL_SNAPSHOT_SCHEMA_VERSION,
  MAX_FLEXIBILITY_MARGIN_KCAL,
  clamp,
  computeDeterministicHash,
  computeSlotListVersion,
  finiteNonNegative,
  isWeekendDate,
  round1,
  safeRound,
  type AddMealRoutingPreferences,
  type AdvisorLiveMealContext,
  type LiveMealSnapshot,
  type LiveSlotDescriptor,
  type ReadOnlyHydrationSummary,
  type RoutedItemDecision,
  type RoutingNotice,
  type SlotBudgetSnapshot,
} from "./primitivesAndGuards";
import { classifySemanticTag, normalizeLiveSlots } from "./slotClassification";
import {
  computeRealisticDefaultSlotTargets,
  rebalanceSlotTargets,
  type RebalanceResult,
} from "./slotTargets";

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

interface SlotAggregationBucket {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  count: number;
}

interface ConsumptionAggregation {
  slotAgg: Map<string, SlotAggregationBucket>;
  totalConsumedKcal: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  beverageCalories: number;
  invalidLogsIgnored: number;
  missingMacros: boolean;
}

const snapshotMemoCache = new Map<string, LiveMealSnapshot>();
const MAX_MEMO_ENTRIES = 24;

export const clearLiveMealSnapshotCache = (): void => {
  snapshotMemoCache.clear();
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

function parseValidMealMultiplier(rawMult: unknown): number {
  if (rawMult === undefined) return 1;
  if (typeof rawMult === "number" && Number.isFinite(rawMult) && rawMult > 0) {
    return rawMult;
  }
  return -1;
}

function aggregateMealsBySlot(
  orderedSlots: readonly LiveSlotDescriptor[],
  mealsBySlot?: Partial<Record<string, readonly Food[]>>,
): ConsumptionAggregation {
  const slotAgg = new Map<string, SlotAggregationBucket>();
  for (const slot of orderedSlots) {
    slotAgg.set(slot.id, { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 });
  }

  const acc: ConsumptionAggregation = {
    slotAgg,
    totalConsumedKcal: 0,
    totalProtein: 0,
    totalCarbs: 0,
    totalFat: 0,
    beverageCalories: 0,
    invalidLogsIgnored: 0,
    missingMacros: false,
  };

  for (const [slotId, items] of Object.entries(mealsBySlot ?? {})) {
    if (!Array.isArray(items) || slotId === MealTime.Supplements) continue;
    for (const item of items) {
      if (!item || typeof item !== "object") {
        acc.invalidLogsIgnored += 1;
        continue;
      }
      if (
        isPureMicronutrientSupplement(item as unknown as Record<string, unknown>, {
          mealTime: slotId,
        })
      ) {
        continue;
      }
      const mult = parseValidMealMultiplier(item.multiplier);
      const rawEnergy = item.energy;
      if (
        mult <= 0 ||
        typeof rawEnergy !== "number" ||
        !Number.isFinite(rawEnergy) ||
        rawEnergy < 0
      ) {
        acc.invalidLogsIgnored += 1;
        continue;
      }

      const kcal = rawEnergy * mult;
      const p = finiteNonNegative(item.protein, Number.NaN);
      const c = finiteNonNegative(item.carbohydrate, Number.NaN);
      const f = finiteNonNegative(
        item.total_fat ?? (item as { fat?: number }).fat,
        Number.NaN,
      );
      if (Number.isNaN(p) || Number.isNaN(c) || Number.isNaN(f)) {
        acc.missingMacros = true;
      }

      const safeP = Number.isNaN(p) ? 0 : p * mult;
      const safeC = Number.isNaN(c) ? 0 : c * mult;
      const safeF = Number.isNaN(f) ? 0 : f * mult;

      acc.totalConsumedKcal += kcal;
      acc.totalProtein += safeP;
      acc.totalCarbs += safeC;
      acc.totalFat += safeF;

      if (classifySemanticTag(item, { slotId }) === "beverage" || slotId === MealTime.Drink) {
        acc.beverageCalories += kcal;
      }

      const bucket = slotAgg.get(slotId) ?? {
        kcal: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        count: 0,
      };
      bucket.kcal += kcal;
      bucket.protein += safeP;
      bucket.carbs += safeC;
      bucket.fat += safeF;
      bucket.count += 1;
      slotAgg.set(slotId, bucket);
    }
  }

  return acc;
}

function resolveSnapshotTargets(params: {
  isPastDay: boolean;
  date: string;
  safeDailyGoal: number;
  orderedSlots: readonly LiveSlotDescriptor[];
  prefs: AddMealRoutingPreferences;
}): {
  historicalSnapshotUsed: boolean;
  referenceGoalKcal: number;
  referenceTargets: Record<string, number>;
  rebalanced: RebalanceResult;
} {
  const { isPastDay, date, safeDailyGoal, orderedSlots, prefs } = params;
  const historicalSnapshot = isPastDay
    ? prefs.targetSnapshotsByDate[date]
    : undefined;

  if (historicalSnapshot) {
    const slotTargetsCopy = { ...historicalSnapshot.slotTargets };
    return {
      historicalSnapshotUsed: true,
      referenceGoalKcal: safeRound(historicalSnapshot.dailyGoalKcal),
      referenceTargets: slotTargetsCopy,
      rebalanced: {
        targets: { ...slotTargetsCopy },
        sum: orderedSlots.reduce(
          (acc, s) => acc + safeRound(historicalSnapshot.slotTargets[s.id] ?? 0),
          0,
        ),
        hasLockedOverflow: false,
        lockedOverflowKcal: 0,
        minFloorApplied: 0,
      },
    };
  }

  const referenceTargets = computeRealisticDefaultSlotTargets(
    safeDailyGoal,
    orderedSlots,
  );
  const rebalanced = rebalanceSlotTargets({
    dailyGoalKcal: safeDailyGoal,
    slots: orderedSlots,
    baseTargets: referenceTargets,
    overrides: prefs.slotTargetOverrides,
    lockedSlotIds: prefs.lockedSlots,
  });

  return {
    historicalSnapshotUsed: false,
    referenceGoalKcal: safeDailyGoal,
    referenceTargets,
    rebalanced,
  };
}

function resolveSlotStatus(
  isLocked: boolean,
  isOverCap: boolean,
  isReached: boolean,
): SlotBudgetSnapshot["status"] {
  if (isLocked && isOverCap) return "locked_over";
  if (isOverCap) return "over";
  if (isReached) return "on_target";
  return "under";
}

function buildSlotBudgets(params: {
  orderedSlots: readonly LiveSlotDescriptor[];
  slotAgg: ReadonlyMap<string, SlotAggregationBucket>;
  referenceTargets: Readonly<Record<string, number>>;
  rebalancedTargets: Readonly<Record<string, number>>;
  lockedSlots: readonly string[];
}): SlotBudgetSnapshot[] {
  const lockedSet = new Set(params.lockedSlots);
  return params.orderedSlots.map((slot, idx) => {
    const agg = params.slotAgg.get(slot.id) ?? {
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      count: 0,
    };
    const target = safeRound(params.rebalancedTargets[slot.id] ?? 0);
    const refTarget = safeRound(params.referenceTargets[slot.id] ?? target);
    const consumed = Math.round(agg.kcal);
    const isLocked = lockedSet.has(slot.id);
    const isOverCap = target > 0 ? consumed > target : consumed > 0;
    const isReached = target > 0 ? consumed >= target : consumed > 0;

    return {
      slotId: slot.id,
      ...(slot.label ? { label: slot.label } : {}),
      role: slot.role,
      orderIndex: idx,
      referenceTarget: refTarget,
      target,
      consumed,
      delta: consumed - target,
      remaining: Math.max(0, target - consumed),
      isLocked,
      isOverCap,
      isReached,
      status: resolveSlotStatus(isLocked, isOverCap, isReached),
      macros: {
        protein: round1(agg.protein),
        carbs: round1(agg.carbs),
        fat: round1(agg.fat),
      },
      itemCount: agg.count,
    };
  });
}

function buildSnapshotNotices(params: {
  offDayMode: boolean;
  rebalanced: RebalanceResult;
  isOverDailyGoal: boolean;
  realOverageKcal: number;
  routingPreview?: RoutedItemDecision | null;
}): RoutingNotice[] {
  const rawNotices: RoutingNotice[] = [];
  if (params.offDayMode) {
    rawNotices.push({
      id: "snapshot-off-day",
      kind: "off_day_active",
      severity: "info",
    });
  }
  if (params.rebalanced.hasLockedOverflow) {
    rawNotices.push({
      id: "snapshot-locked-overflow",
      kind: "locked_overflow_warning",
      severity: "warning",
      deltaKcal: params.rebalanced.lockedOverflowKcal,
    });
  }
  if (params.isOverDailyGoal && !params.offDayMode) {
    rawNotices.push({
      id: "snapshot-real-overage",
      kind: "real_daily_overage",
      severity: "warning",
      deltaKcal: params.realOverageKcal,
    });
  }
  if (params.routingPreview?.notices?.length) {
    rawNotices.push(...params.routingPreview.notices);
  }
  return coalesceRoutingNotices(rawNotices);
}

function buildHydrationSummary(
  waterMl?: number,
  waterTargetMl?: number,
): ReadOnlyHydrationSummary {
  const totalMl = safeRound(waterMl ?? 0);
  const targetMl = Math.max(1, safeRound(waterTargetMl ?? 2200));
  return {
    totalMl,
    targetMl,
    progressPct: Math.min(200, Math.round((totalMl / targetMl) * 100)),
    isOverflow: totalMl > HYDRATION_OVERFLOW_ML_THRESHOLD,
  };
}

function computeSnapshotVersionHash(params: {
  date: string;
  todayDate: string;
  isDraft: boolean;
  slotListVersion: string;
  referenceGoalKcal: number;
  roundedTotalConsumed: number;
  roundedBeverageCalories: number;
  waterMl: number;
  offDayMode: boolean;
  strictNoOverflow: boolean;
  historicalSnapshotUsed: boolean;
  flexibilityMarginKcal: number;
  trendStatus: string;
  slotBudgets: readonly SlotBudgetSnapshot[];
  routingPreview?: RoutedItemDecision | null;
}): string {
  const sig = [
    params.date,
    params.todayDate,
    params.isDraft ? "d" : "s",
    params.slotListVersion,
    params.referenceGoalKcal,
    params.roundedTotalConsumed,
    params.roundedBeverageCalories,
    params.waterMl,
    params.offDayMode ? "off" : "on",
    params.strictNoOverflow ? "strict" : "flex",
    params.historicalSnapshotUsed ? "hist" : "live",
    params.flexibilityMarginKcal,
    params.trendStatus,
    params.slotBudgets
      .map((b) => `${b.slotId}:${b.target}:${b.consumed}:${b.isLocked ? 1 : 0}`)
      .join(","),
    params.routingPreview
      ? `${params.routingPreview.destinationSlot}:${params.routingPreview.routingSource}`
      : "",
  ].join("|");
  return computeDeterministicHash(sig);
}

function storeInMemoCache(memoKey: string, snapshot: LiveMealSnapshot): void {
  if (snapshotMemoCache.size >= MAX_MEMO_ENTRIES) {
    const oldestKey = snapshotMemoCache.keys().next().value;
    if (oldestKey !== undefined) snapshotMemoCache.delete(oldestKey);
  }
  snapshotMemoCache.set(memoKey, snapshot);
}

function cloneRoutingPreview(
  preview?: RoutedItemDecision | null,
): RoutedItemDecision | null {
  if (!preview) return null;
  return {
    ...preview,
    notices: preview.notices.map((notice) => ({ ...notice })),
  };
}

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

  const consumption = aggregateMealsBySlot(orderedSlots, input.mealsBySlot);
  const { historicalSnapshotUsed, referenceGoalKcal, referenceTargets, rebalanced } =
    resolveSnapshotTargets({ isPastDay, date, safeDailyGoal, orderedSlots, prefs });

  const slotBudgets = buildSlotBudgets({
    orderedSlots,
    slotAgg: consumption.slotAgg,
    referenceTargets,
    rebalancedTargets: rebalanced.targets,
    lockedSlots: prefs.lockedSlots,
  });

  const roundedTotalConsumed = Math.round(consumption.totalConsumedKcal);
  const realOverageKcal = Math.max(0, roundedTotalConsumed - referenceGoalKcal);
  const isOverDailyGoal =
    referenceGoalKcal > 0 && roundedTotalConsumed > referenceGoalKcal;
  const roundedBeverageCalories = Math.round(consumption.beverageCalories);
  const beverageCalorieSharePct =
    roundedTotalConsumed > 0
      ? Math.min(100, Math.round((roundedBeverageCalories / roundedTotalConsumed) * 100))
      : 0;
  const hydrationSummary = buildHydrationSummary(input.waterMl, input.waterTargetMl);
  const weeklySmoothing = computeWeeklySmoothingSummary({
    dailyLogs: input.dailyLogs,
    targetDate: date,
    dailyGoalKcal: referenceGoalKcal,
    enabled: prefs.weeklySmoothingEnabled,
    todayConsumedKcal: roundedTotalConsumed,
  });

  const snapshotVersion = computeSnapshotVersionHash({
    date,
    todayDate,
    isDraft,
    slotListVersion,
    referenceGoalKcal,
    roundedTotalConsumed,
    roundedBeverageCalories,
    waterMl: hydrationSummary.totalMl,
    offDayMode,
    strictNoOverflow: prefs.strictNoOverflow,
    historicalSnapshotUsed,
    flexibilityMarginKcal,
    trendStatus: weeklySmoothing.trendStatus,
    slotBudgets,
    routingPreview: input.routingPreview,
  });

  const memoKey = `${snapshotVersion}|${input.generatedAt ?? ""}`;
  const cached = snapshotMemoCache.get(memoKey);
  if (cached) return cached;

  const repeatedGapSlots = slotBudgets
    .filter((b) => b.role === "main" && b.itemCount === 0)
    .map((b) => b.slotId);
  const notices = buildSnapshotNotices({
    offDayMode,
    rebalanced,
    isOverDailyGoal,
    realOverageKcal,
    routingPreview: input.routingPreview,
  });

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
    isWithinFlexibilityMargin:
      isOverDailyGoal && realOverageKcal <= flexibilityMarginKcal,
    totalMacros: {
      protein: round1(consumption.totalProtein),
      carbs: round1(consumption.totalCarbs),
      fat: round1(consumption.totalFat),
    },
    beverageCalories: roundedBeverageCalories,
    beverageCalorieSharePct,
    hydrationSummary,
    offDayMode,
    strictNoOverflow: prefs.strictNoOverflow,
    weeklySmoothing,
    repeatedGapSlots,
    historicalSnapshotUsed,
    routingPreview: cloneRoutingPreview(input.routingPreview),
    notices,
    degradedSignals: {
      missingMacros: consumption.missingMacros,
      missingHistory: !Array.isArray(input.dailyLogs) || input.dailyLogs.length === 0,
      invalidLogsIgnored: consumption.invalidLogsIgnored,
    },
  };

  storeInMemoCache(memoKey, snapshot);
  return snapshot;
};

export const buildAdvisorContextFromSnapshot = (
  snapshot: LiveMealSnapshot,
  extras?: {
    now?: Date | null;
    wasOverridden?: boolean;
    postSaveMovesCount?: number;
  },
): AdvisorLiveMealContext => {
  const now = extras?.now ?? null;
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
    hydrationSummary: { ...snapshot.hydrationSummary },
    totalMacros: { ...snapshot.totalMacros },
    repeatedGapSlots: [...snapshot.repeatedGapSlots],
    offDayMode: snapshot.offDayMode,
    weeklySmoothing: { ...snapshot.weeklySmoothing },
    timingPattern: {
      isWeekend: now ? isWeekendDate(now) : false,
      localHour: now ? now.getHours() : null,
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
