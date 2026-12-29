import {
  LEARNED_ANTI_THRASH_MIN_EDITS,
  LEARNED_SWITCH_COST_PENALTY,
  MAX_HISTORY_EVAL_LOGS,
  clamp,
  decayWeight,
  finiteNonNegative,
  isValidPositiveTimestamp,
  isWeekendDate,
  round1,
  safeRound,
  type LearnedPreferenceEntry,
  type LiveSlotDescriptor,
  type ServingBucket,
  type WeeklyLogInput,
  type WeeklySmoothingSummary,
} from "./primitivesAndGuards";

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

export interface AffinityWeightingContext {
  nowMs: number;
  isWeekend: boolean;
  currentHour: number;
  servingBucket: ServingBucket;
}

type PreferenceEvents = NonNullable<LearnedPreferenceEntry["recentEvents"]>;
type PreferenceEvent = PreferenceEvents[number];

const EMPTY_AFFINITY_SCORE: LearnedAffinityScore = {
  bestSlotId: null,
  confidence: 0,
  runnerUpSlotId: null,
  runnerUpScore: 0,
  usedFallbackForMissingSlot: false,
  switchCostHeld: false,
  antiThrashHeld: false,
  totalDecayedWeight: 0,
};

const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

const createEmptyAffinityScore = (
  overrides?: Partial<LearnedAffinityScore>,
): LearnedAffinityScore => ({
  ...EMPTY_AFFINITY_SCORE,
  ...overrides,
});

function computeEventTimeBoost(eventHour: number, currentHour: number): number {
  const rawDiff = Math.abs(eventHour - currentHour);
  const circularDiff = Math.min(rawDiff, 24 - rawDiff);
  if (circularDiff <= 2) return 1.25;
  if (circularDiff <= 4) return 1.0;
  return 0.75;
}

const pickBoost = (
  matches: boolean,
  matched: number,
  unmatched: number,
): number => (matches ? matched : unmatched);

const isValidAffinityEvent = (
  event: PreferenceEvent | null | undefined,
): event is PreferenceEvent => {
  if (!event) return false;
  if (typeof event.slotId !== "string") return false;
  return isValidPositiveTimestamp(event.tsMs);
};

const resolveEventWeight = (
  event: PreferenceEvent,
  weightCtx: AffinityWeightingContext,
): number => {
  const baseDecay = decayWeight(event.tsMs, weightCtx.nowMs);
  if (baseDecay <= 0) return 0;
  const dayBoost = pickBoost(
    event.isWeekend === weightCtx.isWeekend,
    1.25,
    0.8,
  );
  const servingBoost = pickBoost(
    event.servingBucket === weightCtx.servingBucket,
    1.3,
    0.85,
  );
  const timeBoost = computeEventTimeBoost(event.hour, weightCtx.currentHour);
  return baseDecay * dayBoost * servingBoost * timeBoost;
};

function accumulateScoresFromEvents(
  events: PreferenceEvents,
  weightCtx: AffinityWeightingContext,
): { scores: Map<string, number>; totalWeight: number } {
  const scores = new Map<string, number>();
  let totalWeight = 0;

  for (const event of events) {
    if (!isValidAffinityEvent(event)) continue;
    const weighted = resolveEventWeight(event, weightCtx);
    if (weighted <= 0) continue;
    scores.set(
      event.slotId,
      orDefault(scores.get(event.slotId), 0) + weighted,
    );
    totalWeight += weighted;
  }

  return { scores, totalWeight };
}

const resolveCounterSourceMap = (
  entry: LearnedPreferenceEntry,
  weightCtx: AffinityWeightingContext,
): Record<string, number | undefined> => {
  const bucketCounts = entry.servingBucketCounts?.[weightCtx.servingBucket];
  return bucketCounts && Object.keys(bucketCounts).length > 0
    ? bucketCounts
    : orDefault(entry.slotCounts, {});
};

const resolveCounterBaseDecay = (
  entry: LearnedPreferenceEntry,
  weightCtx: AffinityWeightingContext,
): number => {
  if (!isValidPositiveTimestamp(entry.lastTimestampMs)) return 0.5;
  return Math.max(0.25, decayWeight(entry.lastTimestampMs, weightCtx.nowMs));
};

function accumulateScoresFromCounters(
  entry: LearnedPreferenceEntry,
  weightCtx: AffinityWeightingContext,
): { scores: Map<string, number>; totalWeight: number } {
  const scores = new Map<string, number>();
  let totalWeight = 0;
  const sourceMap = resolveCounterSourceMap(entry, weightCtx);
  const baseDecay = resolveCounterBaseDecay(entry, weightCtx);

  for (const [slotId, count] of Object.entries(sourceMap)) {
    const safeCount = finiteNonNegative(count, 0);
    if (safeCount <= 0) continue;
    const weighted = safeCount * baseDecay;
    scores.set(slotId, weighted);
    totalWeight += weighted;
  }

  return { scores, totalWeight };
}

const resolveSlotRank = (
  slotId: string,
  liveSlotMap: ReadonlyMap<string, number>,
): number => orDefault(liveSlotMap.get(slotId), 9999);

const compareRankedSlots = (
  a: [string, number],
  b: [string, number],
  liveSlotMap: ReadonlyMap<string, number>,
): number => {
  const scoreDelta = b[1] - a[1];
  if (Math.abs(scoreDelta) > 0.0001) return scoreDelta;
  const aIdx = resolveSlotRank(a[0], liveSlotMap);
  const bIdx = resolveSlotRank(b[0], liveSlotMap);
  if (aIdx !== bIdx) return aIdx - bIdx;
  return a[0].localeCompare(b[0]);
};

function rankSlotScores(
  scores: ReadonlyMap<string, number>,
  liveSlotMap: ReadonlyMap<string, number>,
): [string, number][] {
  return Array.from(scores.entries()).sort((a, b) =>
    compareRankedSlots(a, b, liveSlotMap),
  );
}

const isLiveSlot = (
  slotId: string | null | undefined,
  liveSlotMap: ReadonlyMap<string, number>,
): boolean => {
  if (!slotId) return false;
  return liveSlotMap.has(slotId);
};

const shouldApplySwitchCostGuard = ({
  currentSlotId,
  liveSlotMap,
  bestId,
}: {
  currentSlotId?: string | null;
  liveSlotMap: ReadonlyMap<string, number>;
  bestId: string;
}): boolean => {
  if (!isLiveSlot(currentSlotId, liveSlotMap)) return false;
  return currentSlotId !== bestId;
};

const isPendingSwitchBelowMinEdits = (
  pendingSwitch: LearnedPreferenceEntry["pendingSwitch"],
  bestId: string,
): boolean => {
  if (!pendingSwitch) return false;
  if (pendingSwitch.candidateSlotId !== bestId) return false;
  return pendingSwitch.consecutiveCount < LEARNED_ANTI_THRASH_MIN_EDITS;
};

const shouldHoldAntiThrash = ({
  entry,
  liveSlotMap,
  bestId,
}: {
  entry: LearnedPreferenceEntry;
  liveSlotMap: ReadonlyMap<string, number>;
  bestId: string;
}): boolean => {
  if (!isLiveSlot(entry.slotId, liveSlotMap)) return false;
  if (entry.slotId === bestId) return false;
  return isPendingSwitchBelowMinEdits(entry.pendingSwitch, bestId);
};

const buildGuardResult = (
  resolvedBestId: string,
  switchCostHeld: boolean,
  antiThrashHeld: boolean,
): { resolvedBestId: string; switchCostHeld: boolean; antiThrashHeld: boolean } => ({
  resolvedBestId,
  switchCostHeld,
  antiThrashHeld,
});

const resolveSwitchCostOverride = (params: {
  bestId: string;
  rawConfidence: number;
  scores: ReadonlyMap<string, number>;
  totalWeight: number;
  liveSlotMap: ReadonlyMap<string, number>;
  currentSlotId?: string | null;
}): { resolvedBestId: string } | null => {
  const {
    bestId,
    rawConfidence,
    scores,
    totalWeight,
    liveSlotMap,
    currentSlotId,
  } = params;
  if (
    !shouldApplySwitchCostGuard({
      currentSlotId,
      liveSlotMap,
      bestId,
    })
  ) {
    return null;
  }
  const currentShare = orDefault(scores.get(currentSlotId!), 0) / totalWeight;
  if (rawConfidence - currentShare >= LEARNED_SWITCH_COST_PENALTY) return null;
  return { resolvedBestId: currentSlotId! };
};

function applyStabilityGuards(params: {
  entry: LearnedPreferenceEntry;
  bestId: string;
  rawConfidence: number;
  scores: ReadonlyMap<string, number>;
  totalWeight: number;
  liveSlotMap: ReadonlyMap<string, number>;
  currentSlotId?: string | null;
}): { resolvedBestId: string; switchCostHeld: boolean; antiThrashHeld: boolean } {
  const { entry, bestId, liveSlotMap } = params;

  if (entry.pinned) {
    return buildGuardResult(bestId, false, false);
  }

  const switchOverride = resolveSwitchCostOverride(params);
  if (switchOverride) {
    return buildGuardResult(switchOverride.resolvedBestId, true, false);
  }

  if (shouldHoldAntiThrash({ entry, liveSlotMap, bestId })) {
    return buildGuardResult(entry.slotId, false, true);
  }

  return buildGuardResult(bestId, false, false);
}

const resolveWeightingContext = ({
  weightingContext,
  now,
  servingBucket,
}: {
  weightingContext?: AffinityWeightingContext;
  now: Date;
  servingBucket: ServingBucket;
}): AffinityWeightingContext => {
  if (weightingContext) return weightingContext;
  return {
    nowMs: now.getTime(),
    isWeekend: isWeekendDate(now),
    currentHour: now.getHours() + now.getMinutes() / 60,
    servingBucket,
  };
};

const resolveRecentEvents = (
  entry: LearnedPreferenceEntry,
): PreferenceEvents => {
  if (!Array.isArray(entry.recentEvents)) return [];
  return entry.recentEvents.slice(-MAX_HISTORY_EVAL_LOGS);
};

const collectAffinityWeights = ({
  entry,
  events,
  weightCtx,
}: {
  entry: LearnedPreferenceEntry;
  events: PreferenceEvents;
  weightCtx: AffinityWeightingContext;
}): { scores: Map<string, number>; totalWeight: number } => {
  if (events.length > 0) return accumulateScoresFromEvents(events, weightCtx);
  return accumulateScoresFromCounters(entry, weightCtx);
};

const resolveRankedLiveSlots = ({
  scores,
  liveSlotMap,
}: {
  scores: ReadonlyMap<string, number>;
  liveSlotMap: ReadonlyMap<string, number>;
}): {
  rankedLive: [string, number][];
  topSlotMissing: boolean;
} => {
  const rankedAll = rankSlotScores(scores, liveSlotMap);
  const topSlotMissing = !liveSlotMap.has(rankedAll[0][0]);
  const rankedLive = rankedAll.filter(([slotId]) => liveSlotMap.has(slotId));
  return { rankedLive, topSlotMissing };
};

const isEmptyAffinityWeights = (
  totalWeight: number,
  scores: ReadonlyMap<string, number>,
): boolean => {
  if (totalWeight <= 0) return true;
  return scores.size === 0;
};

const resolveRawConfidence = (
  entry: LearnedPreferenceEntry,
  bestScore: number,
  totalWeight: number,
): number => {
  if (entry.pinned) return 0.99;
  return clamp(bestScore / totalWeight, 0, 1);
};

const pickRunnerUp = (
  rankedLive: [string, number][],
): [string | null, number] => {
  if (rankedLive.length > 1) return rankedLive[1];
  return [null, 0];
};

export const evaluateLearnedAffinity = (params: {
  entry: LearnedPreferenceEntry | null | undefined;
  liveSlots: readonly LiveSlotDescriptor[];
  now: Date;
  servingBucket: ServingBucket;
  currentSlotId?: string | null;
  weightingContext?: AffinityWeightingContext;
}): LearnedAffinityScore => {
  const { entry, liveSlots, now, servingBucket, currentSlotId } = params;
  if (!entry) return createEmptyAffinityScore();
  if (liveSlots.length === 0) return createEmptyAffinityScore();

  const liveSlotMap = new Map(liveSlots.map((s, idx) => [s.id, idx]));
  const weightCtx = resolveWeightingContext({
    weightingContext: params.weightingContext,
    now,
    servingBucket,
  });
  const events = resolveRecentEvents(entry);
  const { scores, totalWeight } = collectAffinityWeights({
    entry,
    events,
    weightCtx,
  });

  if (isEmptyAffinityWeights(totalWeight, scores)) {
    return createEmptyAffinityScore();
  }

  const { rankedLive, topSlotMissing } = resolveRankedLiveSlots({
    scores,
    liveSlotMap,
  });
  if (rankedLive.length === 0) {
    return createEmptyAffinityScore({
      usedFallbackForMissingSlot: topSlotMissing,
      totalDecayedWeight: round1(totalWeight),
    });
  }

  const [bestId, bestScore] = rankedLive[0];
  const [runnerId, runnerScore] = pickRunnerUp(rankedLive);
  const rawConfidence = resolveRawConfidence(entry, bestScore, totalWeight);
  const stability = applyStabilityGuards({
    entry,
    bestId,
    rawConfidence,
    scores,
    totalWeight,
    liveSlotMap,
    currentSlotId,
  });

  return {
    bestSlotId: stability.resolvedBestId,
    confidence: round1(rawConfidence * 100) / 100,
    runnerUpSlotId: runnerId,
    runnerUpScore: round1(runnerScore),
    usedFallbackForMissingSlot: topSlotMissing,
    switchCostHeld: stability.switchCostHeld,
    antiThrashHeld: stability.antiThrashHeld,
    totalDecayedWeight: round1(totalWeight),
  };
};

const resolveCandidateStreak = ({
  pendingSwitch,
  targetSlotId,
}: {
  pendingSwitch: LearnedPreferenceEntry["pendingSwitch"];
  targetSlotId: string;
}): number => {
  if (!pendingSwitch) return 1;
  if (pendingSwitch.candidateSlotId !== targetSlotId) return 1;
  return pendingSwitch.consecutiveCount + 1;
};

const shouldSwitchWithoutPending = (
  existing: LearnedPreferenceEntry | null | undefined,
  targetSlotId: string,
  isPostSaveEdit: boolean,
): boolean => {
  if (!existing) return true;
  if (existing.slotId === targetSlotId) return true;
  if (isPostSaveEdit) return false;
  return existing.totalCount < 2;
};

function resolveNextPreferredSlot(params: {
  existing: LearnedPreferenceEntry | null | undefined;
  targetSlotId: string;
  timestampMs: number;
  isPostSaveEdit: boolean;
}): {
  nextSlotId: string;
  pendingSwitch: LearnedPreferenceEntry["pendingSwitch"];
} {
  const { existing, targetSlotId, timestampMs, isPostSaveEdit } = params;
  if (existing?.pinned) {
    return { nextSlotId: existing.slotId, pendingSwitch: null };
  }
  if (shouldSwitchWithoutPending(existing, targetSlotId, isPostSaveEdit)) {
    return { nextSlotId: targetSlotId, pendingSwitch: null };
  }

  const nextCount = resolveCandidateStreak({
    pendingSwitch: existing?.pendingSwitch,
    targetSlotId,
  });
  if (nextCount >= LEARNED_ANTI_THRASH_MIN_EDITS) {
    return { nextSlotId: targetSlotId, pendingSwitch: null };
  }

  return {
    nextSlotId: existing?.slotId ?? targetSlotId,
    pendingSwitch: {
      candidateSlotId: targetSlotId,
      consecutiveCount: nextCount,
      lastAtMs: timestampMs,
    },
  };
}

const buildServingBucketCounts = ({
  existing,
  servingBucket,
  targetSlotId,
}: {
  existing?: LearnedPreferenceEntry | null;
  servingBucket: ServingBucket;
  targetSlotId: string;
}): LearnedPreferenceEntry["servingBucketCounts"] => {
  const servingBucketCounts: LearnedPreferenceEntry["servingBucketCounts"] = {
    ...orDefault(existing?.servingBucketCounts, {}),
  };
  const bucketMap = {
    ...orDefault(servingBucketCounts[servingBucket], {}),
  };
  bucketMap[targetSlotId] = orDefault(bucketMap[targetSlotId], 0) + 1;
  servingBucketCounts[servingBucket] = bucketMap;
  return servingBucketCounts;
};

const isValidRecentPreferenceEvent = (
  event: PreferenceEvent | null | undefined,
): event is PreferenceEvent =>
  Boolean(event) && isValidPositiveTimestamp(event!.tsMs);

const buildRecentPreferenceEvents = ({
  existing,
  event,
}: {
  existing?: LearnedPreferenceEntry | null;
  event: PreferenceEvent;
}): PreferenceEvents => {
  const existingEvents = orDefault(existing?.recentEvents, []);
  const validEvents = existingEvents.filter(isValidRecentPreferenceEvent);
  return [...validEvents, event].slice(-MAX_HISTORY_EVAL_LOGS);
};

const resolveTypicalHourValue = ({
  existingHour,
  hour,
  update,
}: {
  existingHour: number | null | undefined;
  hour: number;
  update: boolean;
}): number | null => {
  if (!update) return orDefault(existingHour, null);
  const prevHour = orDefault(existingHour, hour);
  return round1((prevHour * 2 + hour) / 3);
};

const resolveTypicalHours = ({
  existing,
  weekend,
  hour,
}: {
  existing?: LearnedPreferenceEntry | null;
  weekend: boolean;
  hour: number;
}): {
  typicalHour: number | null;
  typicalWeekendHour: number | null;
} => ({
  typicalHour: resolveTypicalHourValue({
    existingHour: existing?.typicalHour,
    hour,
    update: !weekend,
  }),
  typicalWeekendHour: resolveTypicalHourValue({
    existingHour: existing?.typicalWeekendHour,
    hour,
    update: weekend,
  }),
});

const buildPreferenceCountSummary = ({
  existing,
  weekend,
  timestampMs,
}: {
  existing?: LearnedPreferenceEntry | null;
  weekend: boolean;
  timestampMs: number;
}): {
  totalCount: number;
  weekdayCount: number;
  weekendCount: number;
  lastTimestampMs: number;
} => ({
  totalCount: orDefault(existing?.totalCount, 0) + 1,
  weekdayCount: orDefault(existing?.weekdayCount, 0) + Number(!weekend),
  weekendCount: orDefault(existing?.weekendCount, 0) + Number(weekend),
  lastTimestampMs: Math.max(
    orDefault(existing?.lastTimestampMs, 0),
    timestampMs,
  ),
});

export const updateLearnedPreferenceRecord = (params: {
  existing?: LearnedPreferenceEntry | null;
  itemKey: string;
  targetSlotId: string;
  slotLabelSnapshot?: string;
  timestampMs: number;
  servingBucket: ServingBucket;
  isPostSaveEdit?: boolean;
}): LearnedPreferenceEntry => {
  const { existing, itemKey, targetSlotId, slotLabelSnapshot, timestampMs, servingBucket, isPostSaveEdit = false } = params;
  const dateObj = new Date(timestampMs);
  const weekend = isWeekendDate(dateObj);
  const hour = dateObj.getHours() + dateObj.getMinutes() / 60;

  const slotCounts: Record<string, number> = { ...orDefault(existing?.slotCounts, {}) };
  slotCounts[targetSlotId] = orDefault(slotCounts[targetSlotId], 0) + 1;
  const servingBucketCounts = buildServingBucketCounts({ existing, servingBucket, targetSlotId });
  const recentEvents = buildRecentPreferenceEvents({
    existing,
    event: { slotId: targetSlotId, tsMs: timestampMs, isWeekend: weekend, servingBucket, hour },
  });
  const { nextSlotId, pendingSwitch } = resolveNextPreferredSlot({ existing, targetSlotId, timestampMs, isPostSaveEdit });
  const { typicalHour, typicalWeekendHour } = resolveTypicalHours({ existing, weekend, hour });
  const counts = buildPreferenceCountSummary({ existing, weekend, timestampMs });

  return {
    itemKey,
    slotId: nextSlotId,
    slotLabelSnapshot: orDefault(slotLabelSnapshot, existing?.slotLabelSnapshot),
    ...counts,
    typicalHour,
    typicalWeekendHour,
    servingBucketCounts,
    slotCounts,
    pendingSwitch,
    recentEvents,
    pinned: orDefault(existing?.pinned, false),
  };
};

const isValidCollectibleDate = (
  date: unknown,
  targetDate: string,
): boolean => {
  if (typeof date !== "string") return false;
  return date <= targetDate;
};

const isValidCollectibleCalorie = (calories: number): boolean => {
  if (!Number.isFinite(calories)) return false;
  return calories > 0;
};

const isCollectibleDailyLog = ({
  log,
  targetDate,
}: {
  log: WeeklyLogInput;
  targetDate: string;
}): boolean => {
  if (!log) return false;
  if (!isValidCollectibleDate(log.date, targetDate)) return false;
  return isValidCollectibleCalorie(log.calories);
};

const resolveAppendableTodayKcal = ({
  todayConsumedKcal,
  boundedLogs,
  targetDate,
}: {
  todayConsumedKcal?: number;
  boundedLogs: readonly WeeklyLogInput[];
  targetDate: string;
}): number | null => {
  const todayKcal = finiteNonNegative(todayConsumedKcal, 0);
  if (todayKcal <= 0) return null;
  if (boundedLogs.some((log) => log.date === targetDate)) return null;
  return todayKcal;
};

const resolveBoundedDailyLogs = ({
  dailyLogs,
  targetDate,
}: {
  dailyLogs?: readonly WeeklyLogInput[];
  targetDate: string;
}): WeeklyLogInput[] => {
  if (!Array.isArray(dailyLogs)) return [];
  return dailyLogs
    .filter((log) => isCollectibleDailyLog({ log, targetDate }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);
};

function collectRecentDailyTotals(params: {
  dailyLogs?: readonly WeeklyLogInput[];
  targetDate: string;
  todayConsumedKcal?: number;
}): number[] {
  const boundedLogs = resolveBoundedDailyLogs(params);
  const totals = boundedLogs.map((log) => log.calories);
  const todayKcal = resolveAppendableTodayKcal({
    todayConsumedKcal: params.todayConsumedKcal,
    boundedLogs,
    targetDate: params.targetDate,
  });
  if (todayKcal !== null) {
    totals.push(todayKcal);
  }
  return totals.slice(-7);
}

function countOverageStreak(
  recentTotals: readonly number[],
  safeGoal: number,
): number {
  let streak = 0;
  for (let i = recentTotals.length - 1; i >= 0; i -= 1) {
    if (recentTotals[i] <= safeGoal) break;
    streak += 1;
  }
  return streak;
}

function resolveWeeklyTrendStatus(
  streak: number,
  smoothedDelta: number,
): WeeklySmoothingSummary["trendStatus"] {
  if (streak >= 3) return "multi_day_overage";
  if (smoothedDelta > 75 || streak >= 1) return "mild_overage";
  return "balanced";
}

export const computeWeeklySmoothingSummary = (params: {
  dailyLogs?: readonly WeeklyLogInput[];
  targetDate: string;
  dailyGoalKcal: number;
  enabled?: boolean;
  todayConsumedKcal?: number;
}): WeeklySmoothingSummary => {
  const safeGoal = safeRound(params.dailyGoalKcal);
  const enabled = params.enabled !== false;
  const recentTotals = collectRecentDailyTotals(params);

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
    recentTotals.reduce((acc, value) => acc + value, 0) / recentTotals.length,
  );
  const smoothedDelta = avg - safeGoal;
  const streak = countOverageStreak(recentTotals, safeGoal);

  return {
    enabled,
    evaluatedDays: recentTotals.length,
    rollingAverageKcal: avg,
    rollingGoalKcal: safeGoal,
    dailySmoothedDeltaKcal: smoothedDelta,
    overageStreakDays: streak,
    trendStatus: resolveWeeklyTrendStatus(streak, smoothedDelta),
  };
};
