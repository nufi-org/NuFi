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

function computeEventTimeBoost(eventHour: number, currentHour: number): number {
  const rawDiff = Math.abs(eventHour - currentHour);
  const circularDiff = Math.min(rawDiff, 24 - rawDiff);
  if (circularDiff <= 2) return 1.25;
  if (circularDiff <= 4) return 1.0;
  return 0.75;
}

function accumulateScoresFromEvents(
  events: NonNullable<LearnedPreferenceEntry["recentEvents"]>,
  weightCtx: AffinityWeightingContext,
): { scores: Map<string, number>; totalWeight: number } {
  const scores = new Map<string, number>();
  let totalWeight = 0;

  for (const ev of events) {
    if (!ev || typeof ev.slotId !== "string" || !isValidPositiveTimestamp(ev.tsMs)) {
      continue;
    }
    const baseDecay = decayWeight(ev.tsMs, weightCtx.nowMs);
    if (baseDecay <= 0) continue;

    const dayBoost = ev.isWeekend === weightCtx.isWeekend ? 1.25 : 0.8;
    const servingBoost = ev.servingBucket === weightCtx.servingBucket ? 1.3 : 0.85;
    const timeBoost = computeEventTimeBoost(ev.hour, weightCtx.currentHour);
    const weighted = baseDecay * dayBoost * servingBoost * timeBoost;

    scores.set(ev.slotId, (scores.get(ev.slotId) ?? 0) + weighted);
    totalWeight += weighted;
  }

  return { scores, totalWeight };
}

function accumulateScoresFromCounters(
  entry: LearnedPreferenceEntry,
  weightCtx: AffinityWeightingContext,
): { scores: Map<string, number>; totalWeight: number } {
  const scores = new Map<string, number>();
  let totalWeight = 0;
  const bucketCounts = entry.servingBucketCounts?.[weightCtx.servingBucket];
  const sourceMap =
    bucketCounts && Object.keys(bucketCounts).length > 0
      ? bucketCounts
      : entry.slotCounts;
  const baseDecay = isValidPositiveTimestamp(entry.lastTimestampMs)
    ? Math.max(0.25, decayWeight(entry.lastTimestampMs, weightCtx.nowMs))
    : 0.5;

  for (const [slotId, count] of Object.entries(sourceMap ?? {})) {
    const safeCount = finiteNonNegative(count, 0);
    if (safeCount <= 0) continue;
    const weighted = safeCount * baseDecay;
    scores.set(slotId, weighted);
    totalWeight += weighted;
  }

  return { scores, totalWeight };
}

function rankSlotScores(
  scores: ReadonlyMap<string, number>,
  liveSlotMap: ReadonlyMap<string, number>,
): [string, number][] {
  return Array.from(scores.entries()).sort((a, b) => {
    if (Math.abs(b[1] - a[1]) > 0.0001) return b[1] - a[1];
    const aIdx = liveSlotMap.get(a[0]) ?? 9999;
    const bIdx = liveSlotMap.get(b[0]) ?? 9999;
    if (aIdx !== bIdx) return aIdx - bIdx;
    return a[0].localeCompare(b[0]);
  });
}

function applyStabilityGuards(params: {
  entry: LearnedPreferenceEntry;
  bestId: string;
  rawConfidence: number;
  scores: ReadonlyMap<string, number>;
  totalWeight: number;
  liveSlotMap: ReadonlyMap<string, number>;
  currentSlotId?: string | null;
}): { resolvedBestId: string; switchCostHeld: boolean; antiThrashHeld: boolean } {
  const {
    entry,
    bestId,
    rawConfidence,
    scores,
    totalWeight,
    liveSlotMap,
    currentSlotId,
  } = params;

  if (entry.pinned) {
    return { resolvedBestId: bestId, switchCostHeld: false, antiThrashHeld: false };
  }

  if (currentSlotId && liveSlotMap.has(currentSlotId) && currentSlotId !== bestId) {
    const currentShare = (scores.get(currentSlotId) ?? 0) / totalWeight;
    if (rawConfidence - currentShare < LEARNED_SWITCH_COST_PENALTY) {
      return {
        resolvedBestId: currentSlotId,
        switchCostHeld: true,
        antiThrashHeld: false,
      };
    }
  }

  const shouldHoldAntiThrash =
    Boolean(entry.slotId) &&
    liveSlotMap.has(entry.slotId) &&
    entry.slotId !== bestId &&
    entry.pendingSwitch?.candidateSlotId === bestId &&
    entry.pendingSwitch.consecutiveCount < LEARNED_ANTI_THRASH_MIN_EDITS;

  if (shouldHoldAntiThrash) {
    return {
      resolvedBestId: entry.slotId,
      switchCostHeld: false,
      antiThrashHeld: true,
    };
  }

  return { resolvedBestId: bestId, switchCostHeld: false, antiThrashHeld: false };
}

export const evaluateLearnedAffinity = (params: {
  entry: LearnedPreferenceEntry | null | undefined;
  liveSlots: readonly LiveSlotDescriptor[];
  now: Date;
  servingBucket: ServingBucket;
  currentSlotId?: string | null;
  weightingContext?: AffinityWeightingContext;
}): LearnedAffinityScore => {
  const { entry, liveSlots, now, servingBucket, currentSlotId } = params;
  if (!entry || liveSlots.length === 0) {
    return { ...EMPTY_AFFINITY_SCORE };
  }

  const liveSlotMap = new Map(liveSlots.map((s, idx) => [s.id, idx]));
  const weightCtx: AffinityWeightingContext = params.weightingContext ?? {
    nowMs: now.getTime(),
    isWeekend: isWeekendDate(now),
    currentHour: now.getHours() + now.getMinutes() / 60,
    servingBucket,
  };

  const events = Array.isArray(entry.recentEvents)
    ? entry.recentEvents.slice(-MAX_HISTORY_EVAL_LOGS)
    : [];
  const { scores, totalWeight } =
    events.length > 0
      ? accumulateScoresFromEvents(events, weightCtx)
      : accumulateScoresFromCounters(entry, weightCtx);

  if (totalWeight <= 0 || scores.size === 0) {
    return { ...EMPTY_AFFINITY_SCORE };
  }

  const rankedAll = rankSlotScores(scores, liveSlotMap);
  const topSlotMissing = !liveSlotMap.has(rankedAll[0][0]);
  const rankedLive = rankedAll.filter(([slotId]) => liveSlotMap.has(slotId));
  if (rankedLive.length === 0) {
    return {
      ...EMPTY_AFFINITY_SCORE,
      usedFallbackForMissingSlot: topSlotMissing,
      totalDecayedWeight: round1(totalWeight),
    };
  }

  const [bestId, bestScore] = rankedLive[0];
  const [runnerId, runnerScore] = rankedLive[1] ?? [null, 0];
  const rawConfidence = entry.pinned ? 0.99 : clamp(bestScore / totalWeight, 0, 1);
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
  if (!existing || existing.slotId === targetSlotId) {
    return { nextSlotId: targetSlotId, pendingSwitch: null };
  }
  if (!isPostSaveEdit && existing.totalCount < 2) {
    return { nextSlotId: targetSlotId, pendingSwitch: null };
  }

  const prevPending = existing.pendingSwitch;
  const nextCount =
    prevPending && prevPending.candidateSlotId === targetSlotId
      ? prevPending.consecutiveCount + 1
      : 1;
  if (nextCount >= LEARNED_ANTI_THRASH_MIN_EDITS) {
    return { nextSlotId: targetSlotId, pendingSwitch: null };
  }

  return {
    nextSlotId: existing.slotId,
    pendingSwitch: {
      candidateSlotId: targetSlotId,
      consecutiveCount: nextCount,
      lastAtMs: timestampMs,
    },
  };
}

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

  const { nextSlotId, pendingSwitch } = resolveNextPreferredSlot({
    existing,
    targetSlotId,
    timestampMs,
    isPostSaveEdit,
  });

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
    typicalHour: weekend
      ? existing?.typicalHour ?? null
      : round1((prevHour * 2 + hour) / 3),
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

function collectRecentDailyTotals(params: {
  dailyLogs?: readonly WeeklyLogInput[];
  targetDate: string;
  todayConsumedKcal?: number;
}): number[] {
  const boundedLogs = Array.isArray(params.dailyLogs)
    ? params.dailyLogs
        .filter(
          (log) =>
            log &&
            typeof log.date === "string" &&
            log.date <= params.targetDate &&
            typeof log.calories === "number" &&
            Number.isFinite(log.calories) &&
            log.calories > 0,
        )
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-7)
    : [];

  const totals = boundedLogs.map((log) => log.calories);
  const todayKcal = params.todayConsumedKcal;
  const shouldAppendToday =
    typeof todayKcal === "number" &&
    Number.isFinite(todayKcal) &&
    todayKcal > 0 &&
    !boundedLogs.some((log) => log.date === params.targetDate);
  if (shouldAppendToday) {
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
