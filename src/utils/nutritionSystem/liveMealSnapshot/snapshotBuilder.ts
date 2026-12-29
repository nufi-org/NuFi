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

const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

const pickValue = <T,>({
  condition,
  truthy,
  falsy,
}: {
  condition: boolean;
  truthy: T;
  falsy: T;
}): T => (condition ? truthy : falsy);

const emptySlotBucket = (): SlotAggregationBucket => ({
  kcal: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  count: 0,
});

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
    const key = `${notice.kind}:${orDefault(notice.slotId, "")}:${orDefault(notice.suggestedSlotId, "")}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.count = orDefault(existing.count, 1) + 1;
    } else {
      byKey.set(key, { ...notice, count: orDefault(notice.count, 1) });
    }
  }
  return Array.from(byKey.values());
};

function parseValidMealMultiplier({ rawMult }: { rawMult: unknown }): number {
  if (rawMult === undefined) return 1;
  if (typeof rawMult !== "number") return -1;
  if (!Number.isFinite(rawMult)) return -1;
  if (rawMult <= 0) return -1;
  return rawMult;
}

const resolveRawEnergy = ({
  rawEnergy,
}: {
  rawEnergy: unknown;
}): number | null => {
  if (typeof rawEnergy !== "number") return null;
  if (!Number.isFinite(rawEnergy)) return null;
  if (rawEnergy < 0) return null;
  return rawEnergy;
};

interface ResolvedMealItemValues {
  mult: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const resolveMealItemValues = (
  item: Food,
): ResolvedMealItemValues | null => {
  const mult = parseValidMealMultiplier({ rawMult: item.multiplier });
  if (mult <= 0) return null;
  const rawEnergy = resolveRawEnergy({ rawEnergy: item.energy });
  if (rawEnergy === null) return null;
  const fatValue =
    item.total_fat ?? (item as { fat?: number }).fat;
  return {
    mult,
    kcal: rawEnergy * mult,
    protein: finiteNonNegative(item.protein, Number.NaN),
    carbs: finiteNonNegative(item.carbohydrate, Number.NaN),
    fat: finiteNonNegative(fatValue, Number.NaN),
  };
};

const hasMissingMacros = (values: ResolvedMealItemValues): boolean => {
  if (Number.isNaN(values.protein)) return true;
  if (Number.isNaN(values.carbs)) return true;
  return Number.isNaN(values.fat);
};

const scaleSafeMacro = ({
  value,
  mult,
}: {
  value: number;
  mult: number;
}): number => {
  if (Number.isNaN(value)) return 0;
  return value * mult;
};

const isBeverageCalorieItem = ({
  item,
  slotId,
}: {
  item: Food;
  slotId: string;
}): boolean => {
  if (slotId === MealTime.Drink) return true;
  return classifySemanticTag(item, { slotId }) === "beverage";
};

const isValidMealItem = (item: Food | null | undefined): item is Food => {
  if (!item) return false;
  return typeof item === "object";
};

const resolveSlotItems = ({
  slotId,
  items,
}: {
  slotId: string;
  items: readonly Food[] | undefined;
}): readonly Food[] | null => {
  if (slotId === MealTime.Supplements) return null;
  if (!Array.isArray(items)) return null;
  return items;
};

const addItemToConsumption = ({
  acc,
  slotAgg,
  slotId,
  item,
}: {
  acc: ConsumptionAggregation;
  slotAgg: Map<string, SlotAggregationBucket>;
  slotId: string;
  item: Food;
}): void => {
  const values = resolveMealItemValues(item);
  if (!values) {
    acc.invalidLogsIgnored += 1;
    return;
  }
  if (hasMissingMacros(values)) acc.missingMacros = true;
  const safeP = scaleSafeMacro({ value: values.protein, mult: values.mult });
  const safeC = scaleSafeMacro({ value: values.carbs, mult: values.mult });
  const safeF = scaleSafeMacro({ value: values.fat, mult: values.mult });
  acc.totalConsumedKcal += values.kcal;
  acc.totalProtein += safeP;
  acc.totalCarbs += safeC;
  acc.totalFat += safeF;
  if (isBeverageCalorieItem({ item, slotId })) {
    acc.beverageCalories += values.kcal;
  }
  const bucket = orDefault(slotAgg.get(slotId), emptySlotBucket());
  bucket.kcal += values.kcal;
  bucket.protein += safeP;
  bucket.carbs += safeC;
  bucket.fat += safeF;
  bucket.count += 1;
  slotAgg.set(slotId, bucket);
};

const isConsumableItem = ({
  item,
  slotId,
}: {
  item: Food;
  slotId: string;
}): boolean => {
  if (!isValidMealItem(item)) return false;
  const candidate = item as unknown as Record<string, unknown>;
  return !isPureMicronutrientSupplement(candidate, { mealTime: slotId });
};

const processSlotItems = ({
  acc,
  slotAgg,
  slotId,
  items,
}: {
  acc: ConsumptionAggregation;
  slotAgg: Map<string, SlotAggregationBucket>;
  slotId: string;
  items: readonly Food[] | undefined;
}): void => {
  const slotItems = resolveSlotItems({ slotId, items });
  if (!slotItems) return;
  for (const item of slotItems) {
    if (!isValidMealItem(item)) {
      acc.invalidLogsIgnored += 1;
      continue;
    }
    if (!isConsumableItem({ item, slotId })) continue;
    addItemToConsumption({ acc, slotAgg, slotId, item });
  }
};

function aggregateMealsBySlot(
  orderedSlots: readonly LiveSlotDescriptor[],
  mealsBySlot?: Partial<Record<string, readonly Food[]>>,
): ConsumptionAggregation {
  const slotAgg = new Map<string, SlotAggregationBucket>(
    orderedSlots.map((slot) => [slot.id, emptySlotBucket()]),
  );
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
    processSlotItems({ acc, slotAgg, slotId, items });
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

function resolveSlotStatus({
  isLocked,
  isOverCap,
  isReached,
}: {
  isLocked: boolean;
  isOverCap: boolean;
  isReached: boolean;
}): SlotBudgetSnapshot["status"] {
  if (isLocked && isOverCap) return "locked_over";
  if (isOverCap) return "over";
  if (isReached) return "on_target";
  return "under";
}

const isOverCapValue = ({
  target,
  consumed,
}: {
  target: number;
  consumed: number;
}): boolean => {
  if (target > 0) return consumed > target;
  return consumed > 0;
};

const isReachedValue = ({
  target,
  consumed,
}: {
  target: number;
  consumed: number;
}): boolean => {
  if (target > 0) return consumed >= target;
  return consumed > 0;
};

const buildLabelPatch = ({
  label,
}: {
  label: string | undefined;
}): { label?: string } => {
  if (!label) return {};
  return { label };
};

const buildSlotBudget = ({
  slot,
  idx,
  slotAgg,
  referenceTargets,
  rebalancedTargets,
  lockedSet,
}: {
  slot: LiveSlotDescriptor;
  idx: number;
  slotAgg: ReadonlyMap<string, SlotAggregationBucket>;
  referenceTargets: Readonly<Record<string, number>>;
  rebalancedTargets: Readonly<Record<string, number>>;
  lockedSet: ReadonlySet<string>;
}): SlotBudgetSnapshot => {
  const agg = orDefault(slotAgg.get(slot.id), emptySlotBucket());
  const target = safeRound(orDefault(rebalancedTargets[slot.id], 0));
  const refTarget = safeRound(orDefault(referenceTargets[slot.id], target));
  const consumed = Math.round(agg.kcal);
  const isLocked = lockedSet.has(slot.id);
  const isOverCap = isOverCapValue({ target, consumed });
  const isReached = isReachedValue({ target, consumed });
  return {
    slotId: slot.id,
    ...buildLabelPatch({ label: slot.label }),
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
    status: resolveSlotStatus({ isLocked, isOverCap, isReached }),
    macros: {
      protein: round1(agg.protein),
      carbs: round1(agg.carbs),
      fat: round1(agg.fat),
    },
    itemCount: agg.count,
  };
};

function buildSlotBudgets(params: {
  orderedSlots: readonly LiveSlotDescriptor[];
  slotAgg: ReadonlyMap<string, SlotAggregationBucket>;
  referenceTargets: Readonly<Record<string, number>>;
  rebalancedTargets: Readonly<Record<string, number>>;
  lockedSlots: readonly string[];
}): SlotBudgetSnapshot[] {
  const lockedSet = new Set(params.lockedSlots);
  return params.orderedSlots.map((slot, idx) =>
    buildSlotBudget({
      slot,
      idx,
      slotAgg: params.slotAgg,
      referenceTargets: params.referenceTargets,
      rebalancedTargets: params.rebalancedTargets,
      lockedSet,
    }),
  );
}

const pushNoticeIf = ({
  notices,
  condition,
  notice,
}: {
  notices: RoutingNotice[];
  condition: boolean;
  notice: RoutingNotice;
}): void => {
  if (condition) notices.push(notice);
};

const isRealOverageNotice = ({
  isOverDailyGoal,
  offDayMode,
}: {
  isOverDailyGoal: boolean;
  offDayMode: boolean;
}): boolean => {
  if (!isOverDailyGoal) return false;
  return !offDayMode;
};

function buildSnapshotNotices(params: {
  offDayMode: boolean;
  rebalanced: RebalanceResult;
  isOverDailyGoal: boolean;
  realOverageKcal: number;
  routingPreview?: RoutedItemDecision | null;
}): RoutingNotice[] {
  const notices: RoutingNotice[] = [];
  pushNoticeIf({ notices, condition: params.offDayMode, notice: {
    id: "snapshot-off-day",
    kind: "off_day_active",
    severity: "info",
  } });
  pushNoticeIf({ notices, condition: params.rebalanced.hasLockedOverflow, notice: {
    id: "snapshot-locked-overflow",
    kind: "locked_overflow_warning",
    severity: "warning",
    deltaKcal: params.rebalanced.lockedOverflowKcal,
  } });
  pushNoticeIf({
    notices,
    condition: isRealOverageNotice({ isOverDailyGoal: params.isOverDailyGoal, offDayMode: params.offDayMode }),
    notice: {
      id: "snapshot-real-overage",
      kind: "real_daily_overage",
      severity: "warning",
      deltaKcal: params.realOverageKcal,
    },
  });
  notices.push(...orDefault(params.routingPreview?.notices, []));
  return coalesceRoutingNotices(notices);
}

function buildHydrationSummary({
  waterMl,
  waterTargetMl,
}: {
  waterMl?: number;
  waterTargetMl?: number;
}): ReadOnlyHydrationSummary {
  const totalMl = safeRound(orDefault(waterMl, 0));
  const targetMl = Math.max(1, safeRound(orDefault(waterTargetMl, 2200)));
  return {
    totalMl,
    targetMl,
    progressPct: Math.min(200, Math.round((totalMl / targetMl) * 100)),
    isOverflow: totalMl > HYDRATION_OVERFLOW_ML_THRESHOLD,
  };
}

const formatSlotBudgetSignature = (budget: SlotBudgetSnapshot): string =>
  `${budget.slotId}:${budget.target}:${budget.consumed}:${pickValue({ condition: budget.isLocked, truthy: 1, falsy: 0 })}`;

const formatRoutingPreviewSignature = (
  preview?: RoutedItemDecision | null,
): string => {
  if (!preview) return "";
  return `${preview.destinationSlot}:${preview.routingSource}`;
};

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
    pickValue({ condition: params.isDraft, truthy: "d", falsy: "s" }),
    params.slotListVersion,
    params.referenceGoalKcal,
    params.roundedTotalConsumed,
    params.roundedBeverageCalories,
    params.waterMl,
    pickValue({ condition: params.offDayMode, truthy: "off", falsy: "on" }),
    pickValue({ condition: params.strictNoOverflow, truthy: "strict", falsy: "flex" }),
    pickValue({ condition: params.historicalSnapshotUsed, truthy: "hist", falsy: "live" }),
    params.flexibilityMarginKcal,
    params.trendStatus,
    params.slotBudgets.map(formatSlotBudgetSignature).join(","),
    formatRoutingPreviewSignature(params.routingPreview),
  ].join("|");
  return computeDeterministicHash(sig);
}

function storeInMemoCache({
  memoKey,
  snapshot,
}: {
  memoKey: string;
  snapshot: LiveMealSnapshot;
}): void {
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

function resolveSnapshotSetup(input: BuildLiveMealSnapshotInput) {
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
  return {
    prefs,
    date,
    todayDate,
    isPastDay,
    isDraft,
    orderedSlots,
    slotListVersion,
    offDayMode,
    safeDailyGoal,
    flexibilityMarginKcal,
  };
}

function computeSnapshotSummary(
  input: BuildLiveMealSnapshotInput,
  setup: ReturnType<typeof resolveSnapshotSetup>,
) {
  const consumption = aggregateMealsBySlot(setup.orderedSlots, input.mealsBySlot);
  const targets = resolveSnapshotTargets({
    isPastDay: setup.isPastDay,
    date: setup.date,
    safeDailyGoal: setup.safeDailyGoal,
    orderedSlots: setup.orderedSlots,
    prefs: setup.prefs,
  });
  const slotBudgets = buildSlotBudgets({
    orderedSlots: setup.orderedSlots,
    slotAgg: consumption.slotAgg,
    referenceTargets: targets.referenceTargets,
    rebalancedTargets: targets.rebalanced.targets,
    lockedSlots: setup.prefs.lockedSlots,
  });
  const roundedTotalConsumed = Math.round(consumption.totalConsumedKcal);
  const realOverageKcal = Math.max(
    0,
    roundedTotalConsumed - targets.referenceGoalKcal,
  );
  const isOverDailyGoal =
    targets.referenceGoalKcal > 0 &&
    roundedTotalConsumed > targets.referenceGoalKcal;
  const roundedBeverageCalories = Math.round(consumption.beverageCalories);
  const beverageCalorieSharePct =
    roundedTotalConsumed > 0
      ? Math.min(
          100,
          Math.round((roundedBeverageCalories / roundedTotalConsumed) * 100),
        )
      : 0;
  const hydrationSummary = buildHydrationSummary({
    waterMl: input.waterMl,
    waterTargetMl: input.waterTargetMl,
  });
  const weeklySmoothing = computeWeeklySmoothingSummary({
    dailyLogs: input.dailyLogs,
    targetDate: setup.date,
    dailyGoalKcal: targets.referenceGoalKcal,
    enabled: setup.prefs.weeklySmoothingEnabled,
    todayConsumedKcal: roundedTotalConsumed,
  });
  return {
    consumption,
    targets,
    slotBudgets,
    roundedTotalConsumed,
    realOverageKcal,
    isOverDailyGoal,
    roundedBeverageCalories,
    beverageCalorieSharePct,
    hydrationSummary,
    weeklySmoothing,
  };
}

function computeSnapshotVersionFor(
  input: BuildLiveMealSnapshotInput,
  setup: ReturnType<typeof resolveSnapshotSetup>,
  summary: ReturnType<typeof computeSnapshotSummary>,
): string {
  return computeSnapshotVersionHash({
    date: setup.date,
    todayDate: setup.todayDate,
    isDraft: setup.isDraft,
    slotListVersion: setup.slotListVersion,
    referenceGoalKcal: summary.targets.referenceGoalKcal,
    roundedTotalConsumed: summary.roundedTotalConsumed,
    roundedBeverageCalories: summary.roundedBeverageCalories,
    waterMl: summary.hydrationSummary.totalMl,
    offDayMode: setup.offDayMode,
    strictNoOverflow: setup.prefs.strictNoOverflow,
    historicalSnapshotUsed: summary.targets.historicalSnapshotUsed,
    flexibilityMarginKcal: setup.flexibilityMarginKcal,
    trendStatus: summary.weeklySmoothing.trendStatus,
    slotBudgets: summary.slotBudgets,
    routingPreview: input.routingPreview,
  });
}

function buildSnapshotIdentityFields(params: {
  input: BuildLiveMealSnapshotInput;
  setup: ReturnType<typeof resolveSnapshotSetup>;
  summary: ReturnType<typeof computeSnapshotSummary>;
  snapshotVersion: string;
  notices: LiveMealSnapshot["notices"];
}) {
  const { input, setup, summary, snapshotVersion, notices } = params;
  return {
    schemaVersion: LIVE_MEAL_SNAPSHOT_SCHEMA_VERSION,
    snapshotVersion,
    date: setup.date,
    todayDate: setup.todayDate,
    isPastDay: setup.isPastDay,
    isDraft: setup.isDraft,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    slotListVersion: setup.slotListVersion,
    orderedSlots: setup.orderedSlots,
    slotBudgets: summary.slotBudgets,
    dailyGoalKcal: summary.targets.rebalanced.hasLockedOverflow
      ? summary.targets.rebalanced.sum
      : summary.targets.referenceGoalKcal,
    referenceGoalKcal: summary.targets.referenceGoalKcal,
    historicalSnapshotUsed: summary.targets.historicalSnapshotUsed,
    routingPreview: cloneRoutingPreview(input.routingPreview),
    notices,
  };
}

function buildSnapshotMetricsFields(params: {
  input: BuildLiveMealSnapshotInput;
  setup: ReturnType<typeof resolveSnapshotSetup>;
  summary: ReturnType<typeof computeSnapshotSummary>;
  repeatedGapSlots: string[];
}) {
  const { input, setup, summary, repeatedGapSlots } = params;
  return {
    totalConsumedKcal: summary.roundedTotalConsumed,
    realOverageKcal: summary.realOverageKcal,
    isOverDailyGoal: summary.isOverDailyGoal,
    hasLockedOverflow: summary.targets.rebalanced.hasLockedOverflow,
    lockedOverflowKcal: summary.targets.rebalanced.lockedOverflowKcal,
    flexibilityMarginKcal: setup.flexibilityMarginKcal,
    isWithinFlexibilityMargin:
      summary.isOverDailyGoal &&
      summary.realOverageKcal <= setup.flexibilityMarginKcal,
    totalMacros: {
      protein: round1(summary.consumption.totalProtein),
      carbs: round1(summary.consumption.totalCarbs),
      fat: round1(summary.consumption.totalFat),
    },
    beverageCalories: summary.roundedBeverageCalories,
    beverageCalorieSharePct: summary.beverageCalorieSharePct,
    hydrationSummary: summary.hydrationSummary,
    offDayMode: setup.offDayMode,
    strictNoOverflow: setup.prefs.strictNoOverflow,
    weeklySmoothing: summary.weeklySmoothing,
    repeatedGapSlots,
    degradedSignals: {
      missingMacros: summary.consumption.missingMacros,
      missingHistory:
        !Array.isArray(input.dailyLogs) || input.dailyLogs.length === 0,
      invalidLogsIgnored: summary.consumption.invalidLogsIgnored,
    },
  };
}

function buildLiveMealSnapshotRecord(params: {
  input: BuildLiveMealSnapshotInput;
  setup: ReturnType<typeof resolveSnapshotSetup>;
  summary: ReturnType<typeof computeSnapshotSummary>;
  snapshotVersion: string;
}): LiveMealSnapshot {
  const { input, setup, summary, snapshotVersion } = params;
  const repeatedGapSlots = summary.slotBudgets
    .filter((b) => b.role === "main" && b.itemCount === 0)
    .map((b) => b.slotId);
  const notices = buildSnapshotNotices({
    offDayMode: setup.offDayMode,
    rebalanced: summary.targets.rebalanced,
    isOverDailyGoal: summary.isOverDailyGoal,
    realOverageKcal: summary.realOverageKcal,
    routingPreview: input.routingPreview,
  });
  return {
    ...buildSnapshotIdentityFields({
      input,
      setup,
      summary,
      snapshotVersion,
      notices,
    }),
    ...buildSnapshotMetricsFields({
      input,
      setup,
      summary,
      repeatedGapSlots,
    }),
  };
}

export const buildLiveMealSnapshot = (
  input: BuildLiveMealSnapshotInput,
): LiveMealSnapshot => {
  const setup = resolveSnapshotSetup(input);
  const summary = computeSnapshotSummary(input, setup);
  const snapshotVersion = computeSnapshotVersionFor(input, setup, summary);
  const memoKey = `${snapshotVersion}|${input.generatedAt ?? ""}`;
  const cached = snapshotMemoCache.get(memoKey);
  if (cached) return cached;
  const snapshot = buildLiveMealSnapshotRecord({
    input,
    setup,
    summary,
    snapshotVersion,
  });
  storeInMemoCache({ memoKey, snapshot });
  return snapshot;
};

const buildAdvisorNudgeSignature = (snapshot: LiveMealSnapshot): string =>
  computeDeterministicHash(
    [
      snapshot.snapshotVersion,
      pickValue({ condition: snapshot.offDayMode, truthy: "off", falsy: "on" }),
      pickValue({ condition: snapshot.isDraft, truthy: "d", falsy: "s" }),
      snapshot.realOverageKcal,
      snapshot.weeklySmoothing.trendStatus,
      snapshot.repeatedGapSlots.join(","),
    ].join("|"),
  );

const buildAdvisorSlotEntry = (
  budget: SlotBudgetSnapshot,
): AdvisorLiveMealContext["slots"][number] => ({
  slotId: budget.slotId,
  ...buildLabelPatch({ label: budget.label }),
  role: budget.role,
  orderIndex: budget.orderIndex,
  referenceTarget: budget.referenceTarget,
  target: budget.target,
  consumed: budget.consumed,
  delta: budget.delta,
  isLocked: budget.isLocked,
  status: budget.status,
});

const buildAdvisorTimingPattern = ({
  now,
}: {
  now: Date | null;
}): AdvisorLiveMealContext["timingPattern"] => {
  if (!now) return { isWeekend: false, localHour: null };
  return { isWeekend: isWeekendDate(now), localHour: now.getHours() };
};

const buildAdvisorRoutingMeta = (
  snapshot: LiveMealSnapshot,
  extras?: {
    wasOverridden?: boolean;
    postSaveMovesCount?: number;
  },
): AdvisorLiveMealContext["routingMeta"] => ({
  destinationSlot: orDefault(snapshot.routingPreview?.destinationSlot, null),
  semanticTag: orDefault(snapshot.routingPreview?.semanticTag, null),
  source: orDefault(snapshot.routingPreview?.routingSource, null),
  intent: orDefault(snapshot.routingPreview?.intent, null),
  wasOverridden: Boolean(extras?.wasOverridden),
  postSaveMovesCount: safeRound(orDefault(extras?.postSaveMovesCount, 0)),
});

export const buildAdvisorContextFromSnapshot = (
  snapshot: LiveMealSnapshot,
  extras?: {
    now?: Date | null;
    wasOverridden?: boolean;
    postSaveMovesCount?: number;
  },
): AdvisorLiveMealContext => {
  const now = orDefault(extras?.now, null);
  return {
    schemaVersion: snapshot.schemaVersion,
    snapshotVersion: snapshot.snapshotVersion,
    isDraft: snapshot.isDraft,
    generatedAt: snapshot.generatedAt,
    date: snapshot.date,
    slotListVersion: snapshot.slotListVersion,
    slots: snapshot.slotBudgets.map(buildAdvisorSlotEntry),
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
    timingPattern: buildAdvisorTimingPattern({ now }),
    routingMeta: buildAdvisorRoutingMeta(snapshot, extras),
    nudgeSignature: buildAdvisorNudgeSignature(snapshot),
    historicalSnapshotUsed: snapshot.historicalSnapshotUsed,
    isOverDailyGoal: snapshot.isOverDailyGoal,
  };
};
