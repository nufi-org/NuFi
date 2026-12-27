/**
 * Local-only versioned persistence & reactive store for AddMeals routing,
 * learned item-to-slot affinity, per-slot target overrides/locks, Off-Day mode,
 * historical target snapshots, and nudge deduplication.
 *
 * Strictly uses `STORAGE_KEYS.ADD_MEAL_ROUTING_PREFS` (schemaVersion: 1).
 * Never mutates MEALS, WATER_INTAKES, or public enums. No cloud sync.
 */

import { useMemo, useSyncExternalStore } from "react";
import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import {
  ADD_MEAL_ROUTING_SCHEMA_VERSION,
  MAX_FLEXIBILITY_MARGIN_KCAL,
  MAX_HISTORY_EVAL_LOGS,
  MAX_TARGET_SNAPSHOT_DAYS,
  absorbDeltaAcrossUnlockedSlots,
  buildLiveMealSnapshot,
  clearLiveMealSnapshotCache,
  createDefaultAddMealRoutingPreferences,
  normalizeItemKey,
  updateLearnedPreferenceRecord,
  type AddMealRoutingPreferences,
  type BuildLiveMealSnapshotInput,
  type HistoricalTargetSnapshot,
  type LearnedPreferenceEntry,
  type LiveMealSnapshot,
  type LiveSlotDescriptor,
  type ServingBucket,
} from "@/src/utils/nutritionSystem/liveMealSnapshot";

const MAX_STRING_MAP_KEYS = 400;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const sanitizeNumberMap = (raw: unknown): Record<string, number> => {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key.trim() && isFiniteNonNegative(val)) {
      out[key] = Math.round(val);
    }
  }
  return out;
};

const sanitizeStringMap = (raw: unknown): Record<string, string> => {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, string> = {};
  const entries = Object.entries(raw).slice(-MAX_STRING_MAP_KEYS);
  for (const [key, val] of entries) {
    if (key.trim() && typeof val === "string" && val.trim()) {
      out[key] = val;
    }
  }
  return out;
};

const sanitizeLearnedEntry = (
  key: string,
  raw: unknown,
): LearnedPreferenceEntry | null => {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.slotId !== "string" || !raw.slotId.trim()) return null;

  const slotCounts = sanitizeNumberMap(raw.slotCounts);
  const servingBucketCounts: LearnedPreferenceEntry["servingBucketCounts"] = {};
  if (isPlainObject(raw.servingBucketCounts)) {
    for (const bucket of ["light", "standard", "large"] as const) {
      const sanitized = sanitizeNumberMap(raw.servingBucketCounts[bucket]);
      if (Object.keys(sanitized).length > 0) {
        servingBucketCounts[bucket] = sanitized;
      }
    }
  }

  const recentEvents: NonNullable<LearnedPreferenceEntry["recentEvents"]> = [];
  if (Array.isArray(raw.recentEvents)) {
    for (const ev of raw.recentEvents.slice(-MAX_HISTORY_EVAL_LOGS)) {
      if (!isPlainObject(ev)) continue;
      if (typeof ev.slotId !== "string" || !ev.slotId.trim()) continue;
      if (typeof ev.tsMs !== "number" || !Number.isFinite(ev.tsMs) || ev.tsMs <= 0) {
        continue;
      }
      const bucket: ServingBucket =
        ev.servingBucket === "light" || ev.servingBucket === "large"
          ? ev.servingBucket
          : "standard";
      const hour =
        typeof ev.hour === "number" && Number.isFinite(ev.hour)
          ? Math.min(24, Math.max(0, ev.hour))
          : 12;
      recentEvents.push({
        slotId: ev.slotId,
        tsMs: ev.tsMs,
        isWeekend: Boolean(ev.isWeekend),
        servingBucket: bucket,
        hour,
      });
    }
  }

  let pendingSwitch: LearnedPreferenceEntry["pendingSwitch"] = null;
  if (
    isPlainObject(raw.pendingSwitch) &&
    typeof raw.pendingSwitch.candidateSlotId === "string" &&
    raw.pendingSwitch.candidateSlotId.trim() &&
    isFiniteNonNegative(raw.pendingSwitch.consecutiveCount)
  ) {
    pendingSwitch = {
      candidateSlotId: raw.pendingSwitch.candidateSlotId,
      consecutiveCount: Math.max(1, Math.floor(raw.pendingSwitch.consecutiveCount)),
      lastAtMs: isFiniteNonNegative(raw.pendingSwitch.lastAtMs)
        ? raw.pendingSwitch.lastAtMs
        : Date.now(),
    };
  }

  return {
    itemKey: typeof raw.itemKey === "string" && raw.itemKey.trim() ? raw.itemKey : key,
    slotId: raw.slotId,
    slotLabelSnapshot:
      typeof raw.slotLabelSnapshot === "string" ? raw.slotLabelSnapshot : undefined,
    totalCount: isFiniteNonNegative(raw.totalCount) ? Math.floor(raw.totalCount) : 0,
    weekdayCount: isFiniteNonNegative(raw.weekdayCount)
      ? Math.floor(raw.weekdayCount)
      : 0,
    weekendCount: isFiniteNonNegative(raw.weekendCount)
      ? Math.floor(raw.weekendCount)
      : 0,
    lastTimestampMs: isFiniteNonNegative(raw.lastTimestampMs)
      ? raw.lastTimestampMs
      : 0,
    typicalHour:
      typeof raw.typicalHour === "number" && Number.isFinite(raw.typicalHour)
        ? raw.typicalHour
        : null,
    typicalWeekendHour:
      typeof raw.typicalWeekendHour === "number" &&
      Number.isFinite(raw.typicalWeekendHour)
        ? raw.typicalWeekendHour
        : null,
    servingBucketCounts,
    slotCounts,
    pendingSwitch,
    recentEvents,
    pinned: Boolean(raw.pinned),
  };
};

const sanitizeHistoricalSnapshots = (
  raw: unknown,
): Record<string, HistoricalTargetSnapshot> => {
  if (!isPlainObject(raw)) return {};
  const entries: [string, HistoricalTargetSnapshot][] = [];
  for (const [dateKey, val] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !isPlainObject(val)) continue;
    if (!isFiniteNonNegative(val.dailyGoalKcal)) continue;
    const slotTargets = sanitizeNumberMap(val.slotTargets);
    if (Object.keys(slotTargets).length === 0) continue;
    entries.push([
      dateKey,
      {
        date: dateKey,
        dailyGoalKcal: Math.round(val.dailyGoalKcal),
        slotTargets,
        snapshotVersion:
          typeof val.snapshotVersion === "string" ? val.snapshotVersion : "legacy",
        capturedAt:
          typeof val.capturedAt === "string"
            ? val.capturedAt
            : new Date().toISOString(),
        isLocked: Boolean(val.isLocked),
      },
    ]);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const bounded = entries.slice(-MAX_TARGET_SNAPSHOT_DAYS);
  const out: Record<string, HistoricalTargetSnapshot> = {};
  for (const [k, v] of bounded) {
    out[k] = v;
  }
  return out;
};

/**
 * Pure validator/recovery helper for persisted `ADD_MEAL_ROUTING_PREFS`.
 * Safely recovers defaults on corrupt JSON, wrong types, or schemaVersion mismatch.
 */
export const sanitizeAddMealRoutingPreferences = (
  raw: unknown,
): { prefs: AddMealRoutingPreferences; recoveredFromCorrupt: boolean } => {
  const defaults = createDefaultAddMealRoutingPreferences();
  if (!isPlainObject(raw)) {
    return { prefs: defaults, recoveredFromCorrupt: raw !== null && raw !== undefined };
  }
  if (raw.schemaVersion !== ADD_MEAL_ROUTING_SCHEMA_VERSION) {
    return { prefs: defaults, recoveredFromCorrupt: true };
  }

  const learnedPreferences: Record<string, LearnedPreferenceEntry> = {};
  if (isPlainObject(raw.learnedPreferences)) {
    for (const [key, entry] of Object.entries(raw.learnedPreferences)) {
      const cleanKey = key.trim();
      if (!cleanKey) continue;
      const sanitized = sanitizeLearnedEntry(cleanKey, entry);
      if (sanitized) learnedPreferences[cleanKey] = sanitized;
    }
  }

  const lockedSlots = Array.isArray(raw.lockedSlots)
    ? Array.from(
        new Set(
          raw.lockedSlots.filter(
            (id): id is string => typeof id === "string" && id.trim().length > 0,
          ),
        ),
      )
    : [];

  const offDayDates = Array.isArray(raw.offDayDates)
    ? Array.from(
        new Set(
          raw.offDayDates.filter(
            (d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d),
          ),
        ),
      ).slice(-60)
    : [];

  const flexMargin = isFiniteNonNegative(raw.flexibilityMarginKcal)
    ? Math.min(MAX_FLEXIBILITY_MARGIN_KCAL, Math.round(raw.flexibilityMarginKcal))
    : defaults.flexibilityMarginKcal;

  return {
    recoveredFromCorrupt: false,
    prefs: {
      schemaVersion: ADD_MEAL_ROUTING_SCHEMA_VERSION,
      learnedPreferences,
      slotTargetOverrides: sanitizeNumberMap(raw.slotTargetOverrides),
      lockedSlots,
      strictNoOverflow: Boolean(raw.strictNoOverflow),
      flexibilityMarginKcal: flexMargin,
      weeklySmoothingEnabled:
        typeof raw.weeklySmoothingEnabled === "boolean"
          ? raw.weeklySmoothingEnabled
          : defaults.weeklySmoothingEnabled,
      offDayDates,
      targetSnapshotsByDate: sanitizeHistoricalSnapshots(raw.targetSnapshotsByDate),
      lastNudgeSnapshotBySurface: sanitizeStringMap(raw.lastNudgeSnapshotBySurface),
    },
  };
};

/* ---------- Reactive Local Store ---------- */

interface StoreSnapshot {
  prefs: AddMealRoutingPreferences;
  revision: number;
  dismissedNoticeIds: string[];
  postSaveMovesCount: number;
}

const listeners = new Set<() => void>();

const readFromStorage = (): AddMealRoutingPreferences => {
  try {
    const rawStr = Storage.getItem("ADD_MEAL_ROUTING_PREFS");
    if (!rawStr) return createDefaultAddMealRoutingPreferences();
    const parsed: unknown = JSON.parse(rawStr);
    const { prefs, recoveredFromCorrupt } = sanitizeAddMealRoutingPreferences(parsed);
    if (recoveredFromCorrupt) {
      Storage.setItem("ADD_MEAL_ROUTING_PREFS", JSON.stringify(prefs));
    }
    return prefs;
  } catch {
    const fallback = createDefaultAddMealRoutingPreferences();
    try {
      Storage.setItem("ADD_MEAL_ROUTING_PREFS", JSON.stringify(fallback));
    } catch {
      // Ignore storage write errors in degraded environments
    }
    return fallback;
  }
};

let storeState: StoreSnapshot = {
  prefs: readFromStorage(),
  revision: 0,
  dismissedNoticeIds: [],
  postSaveMovesCount: 0,
};

const emit = () => {
  listeners.forEach((listener) => listener());
};

const invalidateAdvisorQueries = () => {
  try {
    _queryClient?.invalidateQueries?.({ queryKey: ["aiRecommendation"] });
  } catch {
    // Ignore invalidation errors in standalone unit test environments
  }
};

const persistPrefs = (nextPrefs: AddMealRoutingPreferences) => {
  storeState = {
    ...storeState,
    prefs: nextPrefs,
    revision: storeState.revision + 1,
  };
  clearLiveMealSnapshotCache();
  try {
    Storage.setItem("ADD_MEAL_ROUTING_PREFS", JSON.stringify(nextPrefs));
  } catch {
    // Keep in-memory state consistent even if storage write fails
  }
  emit();
  invalidateAdvisorQueries();
};

export const loadAddMealRoutingPreferences = (): AddMealRoutingPreferences =>
  storeState.prefs;

export const reloadAddMealRoutingPreferencesFromStorage =
  (): AddMealRoutingPreferences => {
    const fresh = readFromStorage();
    storeState = {
      ...storeState,
      prefs: fresh,
      revision: storeState.revision + 1,
    };
    clearLiveMealSnapshotCache();
    emit();
    return fresh;
  };

export const resetAddMealRoutingStoreForTests = (): void => {
  clearLiveMealSnapshotCache();
  storeState = {
    prefs: createDefaultAddMealRoutingPreferences(),
    revision: 0,
    dismissedNoticeIds: [],
    postSaveMovesCount: 0,
  };
  try {
    Storage.removeItem("ADD_MEAL_ROUTING_PREFS");
  } catch {
    // ignore in mocked environments
  }
  emit();
};

export const toggleOffDayMode = (date: string): boolean => {
  const iso = date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const current = storeState.prefs.offDayDates;
  const exists = current.includes(iso);
  const nextDates = exists
    ? current.filter((d) => d !== iso)
    : [...current, iso].slice(-60);
  persistPrefs({
    ...storeState.prefs,
    offDayDates: nextDates,
  });
  return !exists;
};

export const setStrictNoOverflow = (enabled: boolean): void => {
  persistPrefs({
    ...storeState.prefs,
    strictNoOverflow: Boolean(enabled),
  });
};

export const setFlexibilityMarginKcal = (kcal: number): void => {
  const safe = isFiniteNonNegative(kcal)
    ? Math.min(MAX_FLEXIBILITY_MARGIN_KCAL, Math.round(kcal))
    : 0;
  persistPrefs({
    ...storeState.prefs,
    flexibilityMarginKcal: safe,
  });
};

export const setWeeklySmoothingEnabled = (enabled: boolean): void => {
  persistPrefs({
    ...storeState.prefs,
    weeklySmoothingEnabled: Boolean(enabled),
  });
};

export const setSlotTargetOverride = (
  slotId: string,
  targetKcal: number,
): void => {
  if (!slotId.trim() || !isFiniteNonNegative(targetKcal)) return;
  persistPrefs({
    ...storeState.prefs,
    slotTargetOverrides: {
      ...storeState.prefs.slotTargetOverrides,
      [slotId]: Math.round(targetKcal),
    },
  });
};

export const clearSlotTargetOverride = (slotId: string): void => {
  if (!slotId.trim() || !(slotId in storeState.prefs.slotTargetOverrides)) return;
  const nextOverrides = { ...storeState.prefs.slotTargetOverrides };
  delete nextOverrides[slotId];
  persistPrefs({
    ...storeState.prefs,
    slotTargetOverrides: nextOverrides,
  });
};

export const toggleLockSlot = (slotId: string): boolean => {
  if (!slotId.trim()) return false;
  const exists = storeState.prefs.lockedSlots.includes(slotId);
  const nextLocked = exists
    ? storeState.prefs.lockedSlots.filter((id) => id !== slotId)
    : [...storeState.prefs.lockedSlots, slotId];
  persistPrefs({
    ...storeState.prefs,
    lockedSlots: nextLocked,
  });
  return !exists;
};

export const absorbDeltaFromSlot = (params: {
  sourceSlotId: string;
  deltaKcal: number;
  dailyGoalKcal: number;
  slots: readonly LiveSlotDescriptor[];
  currentTargets: Readonly<Record<string, number>>;
}): void => {
  const result = absorbDeltaAcrossUnlockedSlots({
    sourceSlotId: params.sourceSlotId,
    deltaKcal: params.deltaKcal,
    dailyGoalKcal: params.dailyGoalKcal,
    slots: params.slots,
    currentTargets: params.currentTargets,
    lockedSlotIds: storeState.prefs.lockedSlots,
  });
  const nextLocked = Array.from(
    new Set([...storeState.prefs.lockedSlots, params.sourceSlotId]),
  );
  persistPrefs({
    ...storeState.prefs,
    slotTargetOverrides: result.targets,
    lockedSlots: nextLocked,
  });
};

/**
 * Commits a target snapshot for today only. Past-day locked snapshots are
 * strictly immutable and are never overwritten.
 */
export const saveHistoricalTargetSnapshot = (
  snapshot: HistoricalTargetSnapshot,
  todayDate: string,
): boolean => {
  const iso = snapshot.date.slice(0, 10);
  const todayIso = todayDate.slice(0, 10);
  const existing = storeState.prefs.targetSnapshotsByDate[iso];
  if (iso < todayIso && existing?.isLocked) {
    return false;
  }
  const nextMap = {
    ...storeState.prefs.targetSnapshotsByDate,
    [iso]: {
      ...snapshot,
      date: iso,
      isLocked: iso < todayIso ? true : snapshot.isLocked,
    },
  };
  const keys = Object.keys(nextMap).sort((left, right) => left.localeCompare(right));
  if (keys.length > MAX_TARGET_SNAPSHOT_DAYS) {
    const toRemove = keys.slice(0, keys.length - MAX_TARGET_SNAPSHOT_DAYS);
    for (const k of toRemove) delete nextMap[k];
  }
  persistPrefs({
    ...storeState.prefs,
    targetSnapshotsByDate: nextMap,
  });
  return true;
};

export const recordCommittedMealRouting = (params: {
  itemKey: string;
  slotId: string;
  slotLabel?: string;
  timestampMs?: number;
  servingBucket?: ServingBucket;
  isPostSaveEdit?: boolean;
}): void => {
  const cleanKey =
    params.itemKey.startsWith("id:") || params.itemKey.startsWith("name:")
      ? params.itemKey.trim()
      : normalizeItemKey(params.itemKey);
  if (!cleanKey || !params.slotId.trim()) return;
  const existing = storeState.prefs.learnedPreferences[cleanKey];
  const ts =
    typeof params.timestampMs === "number" &&
    Number.isFinite(params.timestampMs) &&
    params.timestampMs > 0
      ? params.timestampMs
      : Date.now();
  const updated = updateLearnedPreferenceRecord({
    existing,
    itemKey: cleanKey,
    targetSlotId: params.slotId,
    slotLabelSnapshot: params.slotLabel,
    timestampMs: ts,
    servingBucket: params.servingBucket ?? "standard",
    isPostSaveEdit: params.isPostSaveEdit,
  });
  persistPrefs({
    ...storeState.prefs,
    learnedPreferences: {
      ...storeState.prefs.learnedPreferences,
      [cleanKey]: updated,
    },
  });
};

/**
 * Granular reset 1: Clears ONLY slot target overrides & locks.
 * Preserves learned item preferences and historical snapshots.
 */
export const resetCalorieDistribution = (): void => {
  persistPrefs({
    ...storeState.prefs,
    slotTargetOverrides: {},
    lockedSlots: [],
  });
};

/**
 * Granular reset 2: Clears ONLY a single item's learned preference.
 * Leaves all other learned items, overrides, and locks intact.
 */
export const resetItemLearnedPreference = (itemKeyOrName: string): void => {
  const key = itemKeyOrName.includes(":")
    ? itemKeyOrName
    : normalizeItemKey(itemKeyOrName);
  const directExists = itemKeyOrName in storeState.prefs.learnedPreferences;
  const normalizedExists = key in storeState.prefs.learnedPreferences;
  if (!directExists && !normalizedExists) return;
  const next = { ...storeState.prefs.learnedPreferences };
  if (directExists) delete next[itemKeyOrName];
  if (normalizedExists) delete next[key];
  persistPrefs({
    ...storeState.prefs,
    learnedPreferences: next,
  });
};

/**
 * Granular reset 3: Clears ALL learned item preferences only.
 * Preserves slot target overrides, locks, and historical snapshots.
 */
export const resetAllLearnedPreferences = (): void => {
  persistPrefs({
    ...storeState.prefs,
    learnedPreferences: {},
  });
};

export const markNudgeEmitted = (
  surface: string,
  snapshotVersion: string,
): void => {
  if (!surface.trim() || !snapshotVersion.trim()) return;
  if (storeState.prefs.lastNudgeSnapshotBySurface[surface] === snapshotVersion) {
    return;
  }
  persistPrefs({
    ...storeState.prefs,
    lastNudgeSnapshotBySurface: {
      ...storeState.prefs.lastNudgeSnapshotBySurface,
      [surface]: snapshotVersion,
    },
  });
};

export const dismissNoticeForSession = (noticeId: string): void => {
  if (!noticeId || storeState.dismissedNoticeIds.includes(noticeId)) return;
  storeState = {
    ...storeState,
    dismissedNoticeIds: [...storeState.dismissedNoticeIds, noticeId],
  };
  emit();
};

export const clearDismissedNoticesForSession = (): void => {
  if (storeState.dismissedNoticeIds.length === 0) return;
  storeState = {
    ...storeState,
    dismissedNoticeIds: [],
  };
  emit();
};

export const incrementPostSaveMovesCount = (): void => {
  storeState = {
    ...storeState,
    postSaveMovesCount: storeState.postSaveMovesCount + 1,
  };
  clearLiveMealSnapshotCache();
  emit();
  invalidateAdvisorQueries();
};

export const getPostSaveMovesCount = (): number => storeState.postSaveMovesCount;

/* ---------- React Hooks ---------- */

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => storeState;

export const useAddMealRoutingStore = (): StoreSnapshot =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

export const useLiveMealSnapshot = (
  input: Omit<BuildLiveMealSnapshotInput, "preferences">,
): {
  snapshot: LiveMealSnapshot;
  prefs: AddMealRoutingPreferences;
  dismissedNoticeIds: string[];
  postSaveMovesCount: number;
} => {
  const { prefs, revision, dismissedNoticeIds, postSaveMovesCount } =
    useAddMealRoutingStore();

  const snapshot = useMemo(
    () =>
      buildLiveMealSnapshot({
        ...input,
        preferences: prefs,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      input.date,
      input.todayDate,
      input.dailyGoalKcal,
      input.liveSlots,
      input.labelOverrides,
      input.mealsBySlot,
      input.waterMl,
      input.waterTargetMl,
      input.dailyLogs,
      input.isDraft,
      input.generatedAt,
      input.routingPreview,
      prefs,
      revision,
    ],
  );

  return { snapshot, prefs, dismissedNoticeIds, postSaveMovesCount };
};
