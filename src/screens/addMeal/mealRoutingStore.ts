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

const sanitizeNumberMap = (...args: [raw: unknown]): Record<string, number> => {
  const [raw] = args;
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key.trim() && isFiniteNonNegative(val)) {
      out[key] = Math.round(val);
    }
  }
  return out;
};

const sanitizeStringMapEntry = ({
  key,
  val,
}: {
  key: string;
  val: unknown;
}): string | null => {
  if (!key.trim()) return null;
  if (typeof val !== "string") return null;
  if (!val.trim()) return null;
  return val;
};

const sanitizeStringMap = (...args: [raw: unknown]): Record<string, string> => {
  const [raw] = args;
  if (!isPlainObject(raw)) return {};
  const out: Record<string, string> = {};
  const entries = Object.entries(raw).slice(-MAX_STRING_MAP_KEYS);
  for (const [key, val] of entries) {
    const clean = sanitizeStringMapEntry({ key, val });
    if (clean !== null) out[key] = clean;
  }
  return out;
};

const sanitizeNonEmptyString = ({
  value,
}: {
  value: unknown;
}): string | null => {
  if (typeof value !== "string") return null;
  if (!value.trim()) return null;
  return value;
};

const sanitizeServingBucket = ({
  value,
}: {
  value: unknown;
}): ServingBucket => {
  if (value === "light") return "light";
  if (value === "large") return "large";
  return "standard";
};

const sanitizeRecentEventHour = ({
  value,
}: {
  value: unknown;
}): number => {
  if (typeof value !== "number") return 12;
  if (!Number.isFinite(value)) return 12;
  return Math.min(24, Math.max(0, value));
};

const sanitizeRecentEvent = ({
  rawEvent,
}: {
  rawEvent: unknown;
}): NonNullable<LearnedPreferenceEntry["recentEvents"]>[number] | null => {
  if (!isPlainObject(rawEvent)) return null;
  const slotId = sanitizeNonEmptyString({ value: rawEvent.slotId });
  if (!slotId) return null;
  if (typeof rawEvent.tsMs !== "number") return null;
  if (!Number.isFinite(rawEvent.tsMs) || rawEvent.tsMs <= 0) return null;
  return {
    slotId,
    tsMs: rawEvent.tsMs,
    isWeekend: Boolean(rawEvent.isWeekend),
    servingBucket: sanitizeServingBucket({ value: rawEvent.servingBucket }),
    hour: sanitizeRecentEventHour({ value: rawEvent.hour }),
  };
};

const sanitizeRecentEvents = ({
  raw,
}: {
  raw: unknown;
}): NonNullable<LearnedPreferenceEntry["recentEvents"]> => {
  const recentEvents: NonNullable<LearnedPreferenceEntry["recentEvents"]> = [];
  if (!Array.isArray(raw)) return recentEvents;
  for (const ev of raw.slice(-MAX_HISTORY_EVAL_LOGS)) {
    const sanitized = sanitizeRecentEvent({ rawEvent: ev });
    if (sanitized) recentEvents.push(sanitized);
  }
  return recentEvents;
};

const sanitizeServingBucketCounts = ({
  raw,
}: {
  raw: unknown;
}): LearnedPreferenceEntry["servingBucketCounts"] => {
  const servingBucketCounts: LearnedPreferenceEntry["servingBucketCounts"] = {};
  if (!isPlainObject(raw)) return servingBucketCounts;
  for (const bucket of ["light", "standard", "large"] as const) {
    const sanitized = sanitizeNumberMap(raw[bucket]);
    if (Object.keys(sanitized).length > 0) {
      servingBucketCounts[bucket] = sanitized;
    }
  }
  return servingBucketCounts;
};

const sanitizePendingSwitch = ({
  raw,
}: {
  raw: unknown;
}): LearnedPreferenceEntry["pendingSwitch"] => {
  if (!isPlainObject(raw)) return null;
  const candidateSlotId = sanitizeNonEmptyString({
    value: raw.candidateSlotId,
  });
  if (!candidateSlotId) return null;
  const consecutiveCount = raw.consecutiveCount;
  if (!isFiniteNonNegative(consecutiveCount)) return null;
  return {
    candidateSlotId,
    consecutiveCount: Math.max(1, Math.floor(consecutiveCount)),
    lastAtMs: isFiniteNonNegative(raw.lastAtMs)
      ? raw.lastAtMs
      : Date.now(),
  };
};

const sanitizeOptionalFiniteNumber = ({
  value,
}: {
  value: unknown;
}): number | null => {
  if (typeof value !== "number") return null;
  if (!Number.isFinite(value)) return null;
  return value;
};

const sanitizeFiniteFloor = ({ value }: { value: unknown }): number => {
  if (!isFiniteNonNegative(value)) return 0;
  return Math.floor(value);
};

const sanitizeFiniteValueOrZero = ({ value }: { value: unknown }): number => {
  if (!isFiniteNonNegative(value)) return 0;
  return value;
};

const sanitizeLearnedEntry = ({
  key,
  raw,
}: {
  key: string;
  raw: unknown;
}): LearnedPreferenceEntry | null => {
  if (!isPlainObject(raw)) return null;
  const slotId = sanitizeNonEmptyString({ value: raw.slotId });
  if (!slotId) return null;
  return {
    itemKey: sanitizeNonEmptyString({ value: raw.itemKey }) ?? key,
    slotId,
    slotLabelSnapshot:
      typeof raw.slotLabelSnapshot === "string"
        ? raw.slotLabelSnapshot
        : undefined,
    totalCount: sanitizeFiniteFloor({ value: raw.totalCount }),
    weekdayCount: sanitizeFiniteFloor({ value: raw.weekdayCount }),
    weekendCount: sanitizeFiniteFloor({ value: raw.weekendCount }),
    lastTimestampMs: sanitizeFiniteValueOrZero({ value: raw.lastTimestampMs }),
    typicalHour: sanitizeOptionalFiniteNumber({ value: raw.typicalHour }),
    typicalWeekendHour: sanitizeOptionalFiniteNumber({
      value: raw.typicalWeekendHour,
    }),
    servingBucketCounts: sanitizeServingBucketCounts({
      raw: raw.servingBucketCounts,
    }),
    slotCounts: sanitizeNumberMap(raw.slotCounts),
    pendingSwitch: sanitizePendingSwitch({ raw: raw.pendingSwitch }),
    recentEvents: sanitizeRecentEvents({ raw: raw.recentEvents }),
    pinned: Boolean(raw.pinned),
  };
};

const sanitizeHistoricalSnapshotEntry = ({
  dateKey,
  val,
}: {
  dateKey: string;
  val: unknown;
}): [string, HistoricalTargetSnapshot] | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  if (!isPlainObject(val)) return null;
  if (!isFiniteNonNegative(val.dailyGoalKcal)) return null;
  const slotTargets = sanitizeNumberMap(val.slotTargets);
  if (Object.keys(slotTargets).length === 0) return null;
  return [
    dateKey,
    {
      date: dateKey,
      dailyGoalKcal: Math.round(val.dailyGoalKcal),
      slotTargets,
      snapshotVersion:
        typeof val.snapshotVersion === "string"
          ? val.snapshotVersion
          : "legacy",
      capturedAt:
        typeof val.capturedAt === "string"
          ? val.capturedAt
          : new Date().toISOString(),
      isLocked: Boolean(val.isLocked),
    },
  ];
};

const sanitizeHistoricalSnapshots = (
  ...args: [raw: unknown]
): Record<string, HistoricalTargetSnapshot> => {
  const [raw] = args;
  if (!isPlainObject(raw)) return {};
  const entries: [string, HistoricalTargetSnapshot][] = [];
  for (const [dateKey, val] of Object.entries(raw)) {
    const entry = sanitizeHistoricalSnapshotEntry({ dateKey, val });
    if (entry) entries.push(entry);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const out: Record<string, HistoricalTargetSnapshot> = {};
  for (const [k, v] of entries.slice(-MAX_TARGET_SNAPSHOT_DAYS)) {
    out[k] = v;
  }
  return out;
};

const sanitizeLearnedPreferencesMap = ({
  raw,
}: {
  raw: unknown;
}): Record<string, LearnedPreferenceEntry> => {
  const learnedPreferences: Record<string, LearnedPreferenceEntry> = {};
  if (!isPlainObject(raw)) return learnedPreferences;
  for (const [key, entry] of Object.entries(raw)) {
    const cleanKey = key.trim();
    if (!cleanKey) continue;
    const sanitized = sanitizeLearnedEntry({ key: cleanKey, raw: entry });
    if (sanitized) learnedPreferences[cleanKey] = sanitized;
  }
  return learnedPreferences;
};

const sanitizeLockedSlots = ({ raw }: { raw: unknown }): string[] => {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  for (const id of raw) {
    if (typeof id !== "string") continue;
    if (!id.trim()) continue;
    ids.add(id);
  }
  return Array.from(ids);
};

const sanitizeOffDayDates = ({ raw }: { raw: unknown }): string[] => {
  if (!Array.isArray(raw)) return [];
  const dates = new Set<string>();
  for (const date of raw) {
    if (typeof date !== "string") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    dates.add(date);
  }
  return Array.from(dates).slice(-60);
};

const sanitizeFlexMarginKcal = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: number;
}): number => {
  if (!isFiniteNonNegative(value)) return fallback;
  return Math.min(MAX_FLEXIBILITY_MARGIN_KCAL, Math.round(value));
};

/**
 * Pure validator/recovery helper for persisted `ADD_MEAL_ROUTING_PREFS`.
 * Safely recovers defaults on corrupt JSON, wrong types, or schemaVersion mismatch.
 */
export const sanitizeAddMealRoutingPreferences = (
  ...args: [raw: unknown]
): { prefs: AddMealRoutingPreferences; recoveredFromCorrupt: boolean } => {
  const [raw] = args;
  const defaults = createDefaultAddMealRoutingPreferences();
  if (!isPlainObject(raw)) {
    return {
      prefs: defaults,
      recoveredFromCorrupt: raw !== null && raw !== undefined,
    };
  }
  if (raw.schemaVersion !== ADD_MEAL_ROUTING_SCHEMA_VERSION) {
    return { prefs: defaults, recoveredFromCorrupt: true };
  }

  return {
    recoveredFromCorrupt: false,
    prefs: {
      schemaVersion: ADD_MEAL_ROUTING_SCHEMA_VERSION,
      learnedPreferences: sanitizeLearnedPreferencesMap({
        raw: raw.learnedPreferences,
      }),
      slotTargetOverrides: sanitizeNumberMap(raw.slotTargetOverrides),
      lockedSlots: sanitizeLockedSlots({ raw: raw.lockedSlots }),
      strictNoOverflow: Boolean(raw.strictNoOverflow),
      flexibilityMarginKcal: sanitizeFlexMarginKcal({
        value: raw.flexibilityMarginKcal,
        fallback: defaults.flexibilityMarginKcal,
      }),
      weeklySmoothingEnabled:
        typeof raw.weeklySmoothingEnabled === "boolean"
          ? raw.weeklySmoothingEnabled
          : defaults.weeklySmoothingEnabled,
      offDayDates: sanitizeOffDayDates({ raw: raw.offDayDates }),
      targetSnapshotsByDate: sanitizeHistoricalSnapshots(
        raw.targetSnapshotsByDate,
      ),
      lastNudgeSnapshotBySurface: sanitizeStringMap(
        raw.lastNudgeSnapshotBySurface,
      ),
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

const invalidateAdvisorQuerySafely = async (): Promise<void> => {
  try {
    await _queryClient?.invalidateQueries?.({ queryKey: ["aiRecommendation"] });
  } catch {
    // Ignore invalidation errors in standalone unit test environments
  }
};

const invalidateAdvisorQueries = () => {
  void invalidateAdvisorQuerySafely();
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

export const toggleOffDayMode = (...args: [date: string]): boolean => {
  const [date] = args;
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

export const setStrictNoOverflow = (
  ...args: [enabled: boolean]
): void => {
  const [enabled] = args;
  persistPrefs({
    ...storeState.prefs,
    strictNoOverflow: Boolean(enabled),
  });
};

export const setFlexibilityMarginKcal = (...args: [kcal: number]): void => {
  const [kcal] = args;
  const safe = isFiniteNonNegative(kcal)
    ? Math.min(MAX_FLEXIBILITY_MARGIN_KCAL, Math.round(kcal))
    : 0;
  persistPrefs({
    ...storeState.prefs,
    flexibilityMarginKcal: safe,
  });
};

export const setWeeklySmoothingEnabled = (
  ...args: [enabled: boolean]
): void => {
  const [enabled] = args;
  persistPrefs({
    ...storeState.prefs,
    weeklySmoothingEnabled: Boolean(enabled),
  });
};

export const setSlotTargetOverride = (
  ...args: [slotId: string, targetKcal: number]
): void => {
  const [slotId, targetKcal] = args;
  if (!slotId.trim() || !isFiniteNonNegative(targetKcal)) return;
  persistPrefs({
    ...storeState.prefs,
    slotTargetOverrides: {
      ...storeState.prefs.slotTargetOverrides,
      [slotId]: Math.round(targetKcal),
    },
  });
};

export const clearSlotTargetOverride = (...args: [slotId: string]): void => {
  const [slotId] = args;
  if (!slotId.trim() || !(slotId in storeState.prefs.slotTargetOverrides)) return;
  const nextOverrides = { ...storeState.prefs.slotTargetOverrides };
  delete nextOverrides[slotId];
  persistPrefs({
    ...storeState.prefs,
    slotTargetOverrides: nextOverrides,
  });
};

export const toggleLockSlot = (...args: [slotId: string]): boolean => {
  const [slotId] = args;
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
  ...args: [snapshot: HistoricalTargetSnapshot, todayDate: string]
): boolean => {
  const [snapshot, todayDate] = args;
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
export const resetItemLearnedPreference = (
  ...args: [itemKeyOrName: string]
): void => {
  const [itemKeyOrName] = args;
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
  ...args: [surface: string, snapshotVersion: string]
): void => {
  const [surface, snapshotVersion] = args;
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

export const dismissNoticeForSession = (
  ...args: [noticeId: string]
): void => {
  const [noticeId] = args;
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
