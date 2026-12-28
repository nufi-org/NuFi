import { _queryClient } from "@/src/query/QueryProvider";
import type { User, WeightHistory } from "@/src/query/hooks/userStorage";
import { readLocalUserList, readUser } from "@/src/query/hooks/userStorage";
import Storage, { type StorageKey } from "@/src/storage";
import {
  formatLocalDayKey,
  parseValidDate,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import {
  FOOD_LOG_HISTORY_STORAGE_KEY,
  writeFoodLogHistory,
  type FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import {
  clearFavoritesDetailed,
  readFavorites,
  replaceFavoritesForRestore,
} from "@/src/utils/favorites";
import {
  clearCustomRecipesDetailed,
  readCustomRecipes,
  replaceCustomRecipesForRestore,
} from "@/src/utils/customRecipes";
import type {
  DataOperationOutcome,
  StoredWaterIntake,
  StoredWeightHistoryGroup,
  VaultPayload,
  VaultReport,
} from "./types";
import { createOutcome } from "./types";
import { prepareForDataMutation } from "./raceGuard";
import {
  capVaultPayload,
  countVaultPayloadEntries,
  listActiveVaultBatches,
  readVaultBatchPayload,
  removeVaultBatch,
  writeVaultBatch,
} from "./vault";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HISTORY_LIMIT = 400;

const normalizeEmail = (email?: string | null): string =>
  (email ?? "").trim().toLowerCase();

const readJsonArray = <T>(
  key: StorageKey,
): { items: T[]; failed: number; error?: string } => {
  try {
    const raw = Storage.getItem(key);
    if (!raw) return { items: [], failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { items: [], failed: 1, error: "invalid_array_payload" };
    }
    return { items: parsed as T[], failed: 0 };
  } catch (error) {
    return {
      items: [],
      failed: 1,
      error: error instanceof Error ? error.message : "storage_read_failed",
    };
  }
};

const writeJson = (
  key: StorageKey,
  value: unknown,
): { failed: number; error?: string } => {
  try {
    Storage.setItem(key, JSON.stringify(value));
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error: error instanceof Error ? error.message : "storage_write_failed",
    };
  }
};

const isValidDay = (value: string | undefined): value is string =>
  typeof value === "string" && DAY_PATTERN.test(value);

const normalizeRange = (
  startDay?: string,
  endDay?: string,
): { startDay: string; endDay: string } | null => {
  if (!isValidDay(startDay) || !isValidDay(endDay)) return null;
  return startDay <= endDay
    ? { startDay, endDay }
    : { startDay: endDay, endDay: startDay };
};

export type FoodLogSelection =
  | { mode: "day"; day: string }
  | { mode: "range"; startDay: string; endDay: string }
  | { mode: "all" };

const resolveFoodLogBounds = (
  selection: FoodLogSelection,
): { startDay?: string; endDay?: string; valid: boolean } => {
  if (selection.mode === "all") return { valid: true };
  if (selection.mode === "day") {
    return isValidDay(selection.day)
      ? { startDay: selection.day, endDay: selection.day, valid: true }
      : { valid: false };
  }
  const range = normalizeRange(selection.startDay, selection.endDay);
  return range ? { ...range, valid: true } : { valid: false };
};

const mealMatchesBounds = (
  meal: StoredMeal,
  startDay?: string,
  endDay?: string,
): boolean => {
  const day = resolveRecordConsumedDay(meal);
  if (startDay && day < startDay) return false;
  if (endDay && day > endDay) return false;
  return true;
};

export interface FoodLogCleanupPreview {
  entryCount: number;
  mealCount: number;
  dayCount: number;
  days: string[];
  failed: number;
}

export const previewFoodLogCleanup = (
  selection: FoodLogSelection,
): FoodLogCleanupPreview => {
  const bounds = resolveFoodLogBounds(selection);
  if (!bounds.valid) {
    return { entryCount: 0, mealCount: 0, dayCount: 0, days: [], failed: 1 };
  }
  const { items, failed } = readJsonArray<StoredMeal>("MEALS");
  const matching = items.filter((meal) =>
    mealMatchesBounds(meal, bounds.startDay, bounds.endDay),
  );
  const days = Array.from(
    new Set(matching.map((meal) => resolveRecordConsumedDay(meal))),
  ).sort();
  return {
    entryCount: matching.length,
    mealCount: matching.length,
    dayCount: days.length,
    days,
    failed,
  };
};

export interface CleanupExecutionOptions {
  permanent?: boolean;
  now?: number;
}

export const deleteFoodLogSelection = (
  selection: FoodLogSelection,
  options: CleanupExecutionOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const bounds = resolveFoodLogBounds(selection);
  if (!bounds.valid) return createOutcome({ failed: 1, errors: ["invalid_range"] });
  const { items: meals, failed: readFailed, error: readError } =
    readJsonArray<StoredMeal>("MEALS");
  if (readFailed > 0) {
    return createOutcome({ failed: readFailed, errors: readError ? [readError] : undefined });
  }
  const matching = meals.filter((meal) =>
    mealMatchesBounds(meal, bounds.startDay, bounds.endDay),
  );
  if (matching.length === 0) return createOutcome();

  const now = options.now ?? Date.now();
  let toDelete = matching;
  let skipped = 0;
  let vaultReport: VaultReport | undefined;
  if (!options.permanent) {
    const capped = capVaultPayload({ meals: matching });
    toDelete = capped.payload.meals ?? [];
    skipped = capped.skipped;
    const vault = writeVaultBatch({
      scope: "foodLog",
      payload: capped.payload,
      metadata: {
        startDay: bounds.startDay,
        endDay: bounds.endDay,
        labelKey: "dataLayout.vaultScope.foodLog",
        contextTags: ["meals"],
        itemTypes: ["meal"],
      },
      now,
    });
    if (vault.report.status !== "written") {
      return createOutcome({
        failed: 1,
        vault: vault.report,
        errors: vault.report.error ? [vault.report.error] : undefined,
      });
    }
    vaultReport = vault.report;
  }

  const deleteSet = new Set<StoredMeal>(toDelete);
  const remaining = meals.filter((meal) => !deleteSet.has(meal));
  const write = writeJson("MEALS", remaining);
  if (write.failed > 0) {
    return createOutcome({
      failed: write.failed,
      vault: vaultReport,
      errors: write.error ? [write.error] : undefined,
    });
  }
  return createOutcome({
    deleted: toDelete.length,
    skipped,
    vault: vaultReport,
  });
};

export type HistoryCleanupSelection = {
  cutoffDay: string;
  keepToday?: boolean;
  permanent?: boolean;
  now?: number;
};

const historyDay = (entry: FoodLogHistoryEntry): string => {
  if (typeof entry.day === "string" && DAY_PATTERN.test(entry.day)) {
    return entry.day;
  }
  const parsed = parseValidDate(entry.timestamp);
  return parsed ? formatLocalDayKey(parsed) : entry.timestamp.slice(0, 10);
};

const matchesHistoryCutoff = (
  day: string,
  cutoffDay: string,
  keepToday: boolean,
  today: string,
): boolean => day <= cutoffDay && (!keepToday || day !== today);

export interface HistoryCleanupPreview {
  entryCount: number;
  mealCount: number;
  historyCount: number;
  dayCount: number;
  days: string[];
  failed: number;
}

export const previewHistoryCleanup = (
  selection: Omit<HistoryCleanupSelection, "permanent" | "now">,
): HistoryCleanupPreview => {
  if (!isValidDay(selection.cutoffDay)) {
    return {
      entryCount: 0,
      mealCount: 0,
      historyCount: 0,
      dayCount: 0,
      days: [],
      failed: 1,
    };
  }
  const today = formatLocalDayKey(new Date());
  const keepToday = selection.keepToday !== false;
  const mealsRead = readJsonArray<StoredMeal>("MEALS");
  const historyRead = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  const matchingMeals = mealsRead.items.filter((meal) =>
    matchesHistoryCutoff(
      resolveRecordConsumedDay(meal),
      selection.cutoffDay,
      keepToday,
      today,
    ),
  );
  const matchingHistory = historyRead.items.filter((entry) =>
    matchesHistoryCutoff(
      historyDay(entry),
      selection.cutoffDay,
      keepToday,
      today,
    ),
  );
  const days = Array.from(
    new Set([
      ...matchingMeals.map((meal) => resolveRecordConsumedDay(meal)),
      ...matchingHistory.map(historyDay),
    ]),
  ).sort();
  return {
    entryCount: matchingMeals.length + matchingHistory.length,
    mealCount: matchingMeals.length,
    historyCount: matchingHistory.length,
    dayCount: days.length,
    days,
    failed: mealsRead.failed + historyRead.failed,
  };
};

export const deleteHistorySelection = (
  selection: HistoryCleanupSelection,
): DataOperationOutcome => {
  prepareForDataMutation();
  if (!isValidDay(selection.cutoffDay)) {
    return createOutcome({ failed: 1, errors: ["invalid_cutoff_day"] });
  }
  const now = selection.now ?? Date.now();
  const today = formatLocalDayKey(new Date(now));
  const keepToday = selection.keepToday !== false;
  const mealsRead = readJsonArray<StoredMeal>("MEALS");
  const historyRead = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  let failed = 0;
  const errors: string[] = [];
  if (mealsRead.failed > 0) {
    failed += mealsRead.failed;
    errors.push(mealsRead.error ?? "meals_read_failed");
  }
  if (historyRead.failed > 0) {
    failed += historyRead.failed;
    errors.push(historyRead.error ?? "history_read_failed");
  }
  if (failed > 0) return createOutcome({ failed, errors });

  const matchingMeals = mealsRead.items.filter((meal) =>
    matchesHistoryCutoff(
      resolveRecordConsumedDay(meal),
      selection.cutoffDay,
      keepToday,
      today,
    ),
  );
  const matchingHistory = historyRead.items.filter((entry) =>
    matchesHistoryCutoff(
      historyDay(entry),
      selection.cutoffDay,
      keepToday,
      today,
    ),
  );
  if (matchingMeals.length === 0 && matchingHistory.length === 0) {
    return createOutcome();
  }

  let mealsToDelete = matchingMeals;
  let historyToDelete = matchingHistory;
  let skipped = 0;
  let vaultReport: VaultReport | undefined;
  if (!selection.permanent) {
    const capped = capVaultPayload({
      meals: matchingMeals,
      foodLogHistory: matchingHistory,
    });
    mealsToDelete = capped.payload.meals ?? [];
    historyToDelete = capped.payload.foodLogHistory ?? [];
    skipped = capped.skipped;
    const vault = writeVaultBatch({
      scope: "history",
      payload: capped.payload,
      metadata: {
        endDay: selection.cutoffDay,
        keepToday,
        labelKey: "dataLayout.vaultScope.history",
        contextTags: [
          ...(capped.payload.meals?.length ? ["meals"] : []),
          ...(capped.payload.foodLogHistory?.length ? ["foodLogHistory"] : []),
        ],
        itemTypes: ["meal", "history"],
      },
      now,
    });
    if (vault.report.status !== "written") {
      return createOutcome({
        failed: 1,
        vault: vault.report,
        errors: vault.report.error ? [vault.report.error] : undefined,
      });
    }
    vaultReport = vault.report;
  }

  let deleted = 0;
  if (mealsToDelete.length > 0) {
    const deleteSet = new Set<StoredMeal>(mealsToDelete);
    const remaining = mealsRead.items.filter((meal) => !deleteSet.has(meal));
    const write = writeJson("MEALS", remaining);
    if (write.failed > 0) {
      failed += write.failed;
      errors.push(write.error ?? "meals_write_failed");
    } else {
      deleted += mealsToDelete.length;
    }
  }
  if (historyToDelete.length > 0) {
    const deleteSet = new Set<FoodLogHistoryEntry>(historyToDelete);
    const remaining = historyRead.items
      .filter((entry) => !deleteSet.has(entry))
      .slice(-HISTORY_LIMIT);
    try {
      writeFoodLogHistory(remaining);
      deleted += historyToDelete.length;
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : "history_write_failed");
    }
  }

  return createOutcome({
    deleted,
    skipped,
    failed,
    vault: vaultReport,
    ...(errors.length ? { errors } : undefined),
  });
};

export type WeightLogSelection =
  | { mode: "day"; day: string }
  | { mode: "range"; startDay: string; endDay: string }
  | { mode: "all" };

const resolveWeightBounds = (
  selection: WeightLogSelection,
): { startDay?: string; endDay?: string; valid: boolean } => {
  if (selection.mode === "all") return { valid: true };
  if (selection.mode === "day") {
    return isValidDay(selection.day)
      ? { startDay: selection.day, endDay: selection.day, valid: true }
      : { valid: false };
  }
  const range = normalizeRange(selection.startDay, selection.endDay);
  return range ? { ...range, valid: true } : { valid: false };
};

const weightEntryDay = (entry: WeightHistory): string => {
  const parsed = parseValidDate(entry.createdAt);
  return parsed ? formatLocalDayKey(parsed) : String(entry.createdAt ?? "").slice(0, 10);
};

const weightMatchesBounds = (
  entry: WeightHistory,
  startDay?: string,
  endDay?: string,
): boolean => {
  const day = weightEntryDay(entry);
  if (startDay && day < startDay) return false;
  if (endDay && day > endDay) return false;
  return true;
};

const collectWeightGroups = (
  user: User | undefined,
  localUsers: User[],
): Map<string, Map<string, WeightHistory>> => {
  const groups = new Map<string, Map<string, WeightHistory>>();
  const add = (email: string | undefined, entries: WeightHistory[] | undefined) => {
    if (!Array.isArray(entries)) return;
    const key = normalizeEmail(email);
    let map = groups.get(key);
    if (!map) {
      map = new Map<string, WeightHistory>();
      groups.set(key, map);
    }
    for (const entry of entries) {
      if (!entry || typeof entry.id !== "string") continue;
      if (!map.has(entry.id)) map.set(entry.id, entry);
    }
  };
  add(user?.email, user?.weightHistory);
  for (const localUser of localUsers) {
    add(localUser?.email, localUser?.weightHistory);
  }
  return groups;
};

export interface WeightCleanupPreview {
  entryCount: number;
  dayCount: number;
  days: string[];
  failed: number;
}

export const previewWeightLogCleanup = (
  selection: WeightLogSelection,
): WeightCleanupPreview => {
  const bounds = resolveWeightBounds(selection);
  if (!bounds.valid) {
    return { entryCount: 0, dayCount: 0, days: [], failed: 1 };
  }
  let user: User | undefined;
  let localUsers: User[] = [];
  let failed = 0;
  try {
    user = readUser();
    localUsers = readLocalUserList();
  } catch {
    failed += 1;
  }
  const entries = new Map<string, WeightHistory>();
  for (const group of collectWeightGroups(user, localUsers).values()) {
    for (const [id, entry] of group) {
      if (
        weightMatchesBounds(entry, bounds.startDay, bounds.endDay) &&
        !entries.has(id)
      ) {
        entries.set(id, entry);
      }
    }
  }
  const days = Array.from(
    new Set(Array.from(entries.values()).map(weightEntryDay)),
  ).sort();
  return {
    entryCount: entries.size,
    dayCount: days.length,
    days,
    failed,
  };
};

const writeUpdatedUserStores = (
  nextUser: User | undefined,
  nextLocalUsers: User[] | undefined,
): { failed: number; errors: string[] } => {
  let failed = 0;
  const errors: string[] = [];
  if (nextUser) {
    try {
      Storage.setItem("USER", JSON.stringify(nextUser));
      try {
        _queryClient.setQueryData(["me"], nextUser);
      } catch {
        // Query cache may not be available in isolated unit tests.
      }
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : "user_write_failed");
    }
  }
  if (nextLocalUsers) {
    const write = writeJson("LOCAL_USERS", nextLocalUsers);
    if (write.failed > 0) {
      failed += write.failed;
      errors.push(write.error ?? "local_users_write_failed");
    }
  }
  return { failed, errors };
};

export const deleteWeightLogSelection = (
  selection: WeightLogSelection,
  options: CleanupExecutionOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const bounds = resolveWeightBounds(selection);
  if (!bounds.valid) return createOutcome({ failed: 1, errors: ["invalid_range"] });
  const now = options.now ?? Date.now();

  let user: User | undefined;
  let localUsers: User[] = [];
  let failed = 0;
  const errors: string[] = [];
  try {
    user = readUser();
  } catch (error) {
    failed += 1;
    errors.push(error instanceof Error ? error.message : "user_read_failed");
  }
  try {
    localUsers = readLocalUserList();
  } catch (error) {
    failed += 1;
    errors.push(error instanceof Error ? error.message : "local_users_read_failed");
  }
  if (failed > 0) return createOutcome({ failed, errors });

  const groups = collectWeightGroups(user, localUsers);
  const matchingByEmail = new Map<string, Map<string, WeightHistory>>();
  let totalMatching = 0;
  for (const [email, entries] of groups) {
    const matching = new Map<string, WeightHistory>();
    for (const [id, entry] of entries) {
      if (weightMatchesBounds(entry, bounds.startDay, bounds.endDay)) {
        matching.set(id, entry);
        totalMatching += 1;
      }
    }
    if (matching.size > 0) matchingByEmail.set(email, matching);
  }
  if (totalMatching === 0) return createOutcome();

  const payloadGroups: StoredWeightHistoryGroup[] = Array.from(
    matchingByEmail.entries(),
  ).map(([email, entries]) => ({
    email,
    entries: Array.from(entries.values()),
  }));

  let keptGroups = payloadGroups;
  let skipped = 0;
  let vaultReport: VaultReport | undefined;
  if (!options.permanent) {
    const capped = capVaultPayload({ weightHistories: payloadGroups });
    keptGroups = capped.payload.weightHistories ?? [];
    skipped = capped.skipped;
    const vault = writeVaultBatch({
      scope: "weightLog",
      payload: capped.payload,
      metadata: {
        startDay: bounds.startDay,
        endDay: bounds.endDay,
        labelKey: "dataLayout.vaultScope.weightLog",
        contextTags: ["weightHistories"],
        itemTypes: ["weight"],
      },
      now,
    });
    if (vault.report.status !== "written") {
      return createOutcome({
        failed: 1,
        vault: vault.report,
        errors: vault.report.error ? [vault.report.error] : undefined,
      });
    }
    vaultReport = vault.report;
  }

  const vaultedIdsByEmail = new Map<string, Set<string>>();
  for (const group of keptGroups) {
    const email = normalizeEmail(group.email ?? undefined);
    const ids = vaultedIdsByEmail.get(email) ?? new Set<string>();
    for (const entry of group.entries) ids.add(entry.id);
    vaultedIdsByEmail.set(email, ids);
  }
  const vaultedTotal = Array.from(vaultedIdsByEmail.values()).reduce(
    (sum, ids) => sum + ids.size,
    0,
  );

  const filterUser = (candidate: User): { changed: boolean; next: User } => {
    const ids = vaultedIdsByEmail.get(normalizeEmail(candidate.email));
    if (!ids || !Array.isArray(candidate.weightHistory)) {
      return { changed: false, next: candidate };
    }
    const remaining = candidate.weightHistory.filter(
      (entry) => !ids.has(entry.id),
    );
    if (remaining.length === candidate.weightHistory.length) {
      return { changed: false, next: candidate };
    }
    return { changed: true, next: { ...candidate, weightHistory: remaining } };
  };

  let nextUser: User | undefined;
  if (user) {
    const filtered = filterUser(user);
    if (filtered.changed) nextUser = filtered.next;
  }
  let localChanged = false;
  const nextLocalUsers = localUsers.map((localUser) => {
    const filtered = filterUser(localUser);
    if (filtered.changed) localChanged = true;
    return filtered.next;
  });

  const writes = writeUpdatedUserStores(
    nextUser,
    localChanged ? nextLocalUsers : undefined,
  );
  failed += writes.failed;
  errors.push(...writes.errors);
  const wroteAny = Boolean(nextUser) || localChanged;
  const deleted = failed === 0 || wroteAny ? vaultedTotal : 0;

  return createOutcome({
    deleted,
    skipped,
    failed,
    vault: vaultReport,
    ...(errors.length ? { errors } : undefined),
  });
};

interface RestoreWriteState {
  restored: number;
  skipped: number;
  failed: number;
  errors: string[];
}

const createRestoreState = (): RestoreWriteState => ({
  restored: 0,
  skipped: 0,
  failed: 0,
  errors: [],
});

const mergeByKey = <T>(
  active: T[],
  incoming: T[] | undefined,
  getKey: (item: T) => string,
): { merged: T[]; added: number; skipped: number } => {
  if (!incoming || incoming.length === 0) {
    return { merged: active, added: 0, skipped: 0 };
  }
  const keys = new Set(active.map(getKey));
  const additions: T[] = [];
  let skipped = 0;
  for (const item of incoming) {
    const key = getKey(item);
    if (keys.has(key)) {
      skipped += 1;
      continue;
    }
    keys.add(key);
    additions.push(item);
  }
  return { merged: [...active, ...additions], added: additions.length, skipped };
};

const mealKey = (meal: StoredMeal): string =>
  meal.id ? `id:${meal.id}` : `ts:${meal.createdAt}|${meal.mealTime}|${meal.day ?? ""}`;

const historyKey = (entry: FoodLogHistoryEntry): string =>
  `${entry.foodId}|${entry.timestamp}|${entry.mealOrder}`;

const waterKey = (entry: StoredWaterIntake): string =>
  entry.id
    ? `id:${entry.id}`
    : `ts:${entry.createdAt}|${entry.ml}|${entry.day ?? ""}`;

const restoreMeals = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.meals?.length) return;
  const active = readJsonArray<StoredMeal>("MEALS");
  if (active.failed > 0) {
    state.failed += active.failed;
    state.errors.push(active.error ?? "meals_read_failed");
    return;
  }
  const merged = mergeByKey(active.items, payload.meals, mealKey);
  state.skipped += merged.skipped;
  if (merged.added === 0) return;
  const write = writeJson("MEALS", merged.merged);
  if (write.failed > 0) {
    state.failed += write.failed;
    state.errors.push(write.error ?? "meals_write_failed");
    return;
  }
  state.restored += merged.added;
};

const restoreWater = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.waterIntakes?.length) return;
  const active = readJsonArray<StoredWaterIntake>("WATER_INTAKES");
  if (active.failed > 0) {
    state.failed += active.failed;
    state.errors.push(active.error ?? "water_read_failed");
    return;
  }
  const merged = mergeByKey(active.items, payload.waterIntakes, waterKey);
  state.skipped += merged.skipped;
  if (merged.added === 0) return;
  const write = writeJson("WATER_INTAKES", merged.merged);
  if (write.failed > 0) {
    state.failed += write.failed;
    state.errors.push(write.error ?? "water_write_failed");
    return;
  }
  state.restored += merged.added;
};

const restoreHistory = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.foodLogHistory?.length) return;
  const active = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  if (active.failed > 0) {
    state.failed += active.failed;
    state.errors.push(active.error ?? "history_read_failed");
    return;
  }
  const merged = mergeByKey(active.items, payload.foodLogHistory, historyKey);
  state.skipped += merged.skipped;
  if (merged.added === 0) return;
  try {
    writeFoodLogHistory(merged.merged);
    state.restored += merged.added;
  } catch (error) {
    state.failed += 1;
    state.errors.push(error instanceof Error ? error.message : "history_write_failed");
  }
};

const restoreWeights = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.weightHistories?.length) return;
  let user: User | undefined;
  let localUsers: User[] = [];
  try {
    user = readUser();
  } catch (error) {
    state.failed += 1;
    state.errors.push(error instanceof Error ? error.message : "user_read_failed");
  }
  try {
    localUsers = readLocalUserList();
  } catch (error) {
    state.failed += 1;
    state.errors.push(
      error instanceof Error ? error.message : "local_users_read_failed",
    );
  }

  const userEmail = normalizeEmail(user?.email);
  const localEmailIndexes = new Map<string, number>();
  localUsers.forEach((localUser, index) => {
    const email = normalizeEmail(localUser.email);
    if (!localEmailIndexes.has(email)) localEmailIndexes.set(email, index);
  });

  let nextUser: User | undefined;
  let localChanged = false;
  const nextLocalUsers = [...localUsers];

  for (const group of payload.weightHistories) {
    const email = normalizeEmail(group.email ?? undefined);
    const targetUser = user && userEmail === email ? user : undefined;
    const localIndex = localEmailIndexes.get(email);
    const targetLocal = localIndex !== undefined ? localUsers[localIndex] : undefined;

    const existingIds = new Set<string>();
    for (const entry of targetUser?.weightHistory ?? []) existingIds.add(entry.id);
    for (const entry of targetLocal?.weightHistory ?? []) existingIds.add(entry.id);
    const additions: WeightHistory[] = [];
    for (const entry of group.entries) {
      if (!entry || typeof entry.id !== "string") continue;
      if (existingIds.has(entry.id)) {
        state.skipped += 1;
        continue;
      }
      existingIds.add(entry.id);
      additions.push(entry);
    }
    if (additions.length === 0) continue;

    if (targetUser) {
      const updated = {
        ...targetUser,
        weightHistory: [...(targetUser.weightHistory ?? []), ...additions],
      };
      nextUser = updated;
      if (user) {
        user = updated;
      }
    }
    if (targetLocal && localIndex !== undefined) {
      nextLocalUsers[localIndex] = {
        ...targetLocal,
        weightHistory: [...(targetLocal.weightHistory ?? []), ...additions],
      };
      localChanged = true;
    }
    if (targetUser || targetLocal) {
      state.restored += additions.length;
    } else {
      state.skipped += additions.length;
    }
  }

  if (nextUser || localChanged) {
    const writes = writeUpdatedUserStores(
      nextUser,
      localChanged ? nextLocalUsers : undefined,
    );
    if (writes.failed > 0) {
      state.failed += writes.failed;
      state.errors.push(...writes.errors);
    }
  }
};


const restoreFavorites = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.favorites?.length) return;
  try {
    const result = replaceFavoritesForRestore(payload.favorites);
    state.restored += result.restored;
    state.skipped += result.skipped;
    state.failed += result.failed;
    if (result.error) state.errors.push(result.error);
  } catch (error) {
    state.failed += 1;
    state.errors.push(
      error instanceof Error ? error.message : "favorites_restore_failed",
    );
  }
};

const restoreCustomRecipes = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.customRecipes?.length) return;
  try {
    const result = replaceCustomRecipesForRestore(payload.customRecipes);
    state.restored += result.restored;
    state.skipped += result.skipped;
    state.failed += result.failed;
    if (result.error) state.errors.push(result.error);
  } catch (error) {
    state.failed += 1;
    state.errors.push(
      error instanceof Error
        ? error.message
        : "custom_recipes_restore_failed",
    );
  }
};

const applyVaultPayload = (
  payload: VaultPayload,
  scope: "foodLog" | "history" | "weightLog" | "allEntries",
): RestoreWriteState => {
  const state = createRestoreState();
  if (scope === "foodLog") {
    restoreMeals(payload, state);
  } else if (scope === "history") {
    restoreMeals(payload, state);
    restoreHistory(payload, state);
  } else if (scope === "weightLog") {
    restoreWeights(payload, state);
  } else {
    restoreMeals(payload, state);
    restoreWater(payload, state);
    restoreHistory(payload, state);
    restoreWeights(payload, state);
    restoreFavorites(payload, state);
    restoreCustomRecipes(payload, state);
  }
  return state;
};

export const restoreVaultBatchById = (
  batchId: string,
  now: number = Date.now(),
): DataOperationOutcome => {
  prepareForDataMutation();
  const read = readVaultBatchPayload(batchId, now);
  if (read.failed > 0) {
    return createOutcome({ failed: read.failed, errors: ["vault_payload_invalid"] });
  }
  if (!read.batch || !read.payload || read.skipped > 0) {
    return createOutcome({ skipped: 1, errors: ["vault_batch_not_found"] });
  }
  const state = applyVaultPayload(read.payload, read.batch.scope);
  if (state.failed > 0) {
    return createOutcome({
      restored: state.restored,
      skipped: state.skipped,
      failed: state.failed,
      errors: state.errors,
    });
  }
  const removed = removeVaultBatch(batchId);
  return createOutcome({
    restored: state.restored,
    skipped: state.skipped,
    failed: removed.failed,
    ...(removed.failed > 0
      ? { errors: [removed.error ?? "vault_batch_remove_failed"] }
      : undefined),
  });
};

export const restoreAllVaultBatches = (
  now: number = Date.now(),
): DataOperationOutcome => {
  prepareForDataMutation();
  const { batches, failed } = listActiveVaultBatches(now);
  if (failed > 0) return createOutcome({ failed });
  const outcomes: DataOperationOutcome[] = [];
  for (const batch of batches) {
    outcomes.push(restoreVaultBatchById(batch.id, now));
  }
  return {
    deleted: 0,
    skipped: outcomes.reduce((sum, outcome) => sum + outcome.skipped, 0),
    failed: outcomes.reduce((sum, outcome) => sum + outcome.failed, 0),
    restored: outcomes.reduce((sum, outcome) => sum + (outcome.restored ?? 0), 0),
    errors: outcomes.flatMap((outcome) => outcome.errors ?? []),
  };
};

export const deleteAllEntriesToVault = (
  options: CleanupExecutionOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const now = options.now ?? Date.now();
  const mealsRead = readJsonArray<StoredMeal>("MEALS");
  const waterRead = readJsonArray<StoredWaterIntake>("WATER_INTAKES");
  const historyRead = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  const favoritesRead = readFavorites();
  const recipesRead = readCustomRecipes();
  let failed = 0;
  const errors: string[] = [];
  if (mealsRead.failed > 0) {
    failed += mealsRead.failed;
    errors.push(mealsRead.error ?? "meals_read_failed");
  }
  if (waterRead.failed > 0) {
    failed += waterRead.failed;
    errors.push(waterRead.error ?? "water_read_failed");
  }
  if (historyRead.failed > 0) {
    failed += historyRead.failed;
    errors.push(historyRead.error ?? "history_read_failed");
  }
  if (favoritesRead.failed > 0) {
    failed += favoritesRead.failed;
    errors.push(favoritesRead.error ?? "favorites_read_failed");
  }
  if (recipesRead.failed > 0) {
    failed += recipesRead.failed;
    errors.push(recipesRead.error ?? "custom_recipes_read_failed");
  }
  if (failed > 0) return createOutcome({ failed, errors });

  let user: User | undefined;
  let localUsers: User[] = [];
  try {
    user = readUser();
    localUsers = readLocalUserList();
  } catch (error) {
    failed += 1;
    errors.push(error instanceof Error ? error.message : "user_read_failed");
    return createOutcome({ failed, errors });
  }
  const weightGroups: StoredWeightHistoryGroup[] = Array.from(
    collectWeightGroups(user, localUsers).entries(),
  )
    .map(([email, entries]) => ({
      email,
      entries: Array.from(entries.values()),
    }))
    .filter((group) => group.entries.length > 0);

  const fullPayload: VaultPayload = {
    meals: mealsRead.items,
    waterIntakes: waterRead.items,
    foodLogHistory: historyRead.items,
    weightHistories: weightGroups,
    favorites: favoritesRead.items,
    customRecipes: recipesRead.recipes,
  };
  const totalEntries = countVaultPayloadEntries(fullPayload);
  if (totalEntries === 0) return createOutcome();

  let deletePayload = fullPayload;
  let skipped = 0;
  let vaultReport: VaultReport | undefined;
  if (!options.permanent) {
    const capped = capVaultPayload(fullPayload);
    deletePayload = capped.payload;
    skipped = capped.skipped;
    const vault = writeVaultBatch({
      scope: "allEntries",
      payload: deletePayload,
      metadata: {
        labelKey: "dataLayout.vaultScope.allEntries",
        contextTags: [
          ...(capped.payload.meals?.length ? ["meals"] : []),
          ...(capped.payload.waterIntakes?.length ? ["waterIntakes"] : []),
          ...(capped.payload.foodLogHistory?.length ? ["foodLogHistory"] : []),
          ...(capped.payload.weightHistories?.length ? ["weightHistories"] : []),
          ...(capped.payload.favorites?.length ? ["favorites"] : []),
          ...(capped.payload.customRecipes?.length ? ["customRecipes"] : []),
        ],
        itemTypes: ["meal", "water", "history", "weight", "favorite", "recipe"],
      },
      now,
    });
    if (vault.report.status !== "written") {
      return createOutcome({
        failed: 1,
        vault: vault.report,
        errors: vault.report.error ? [vault.report.error] : undefined,
      });
    }
    vaultReport = vault.report;
  }

  let deleted = 0;
  const deleteMealSet = new Set(deletePayload.meals ?? []);
  if (deleteMealSet.size > 0) {
    const remaining = mealsRead.items.filter((meal) => !deleteMealSet.has(meal));
    const write = writeJson("MEALS", remaining);
    if (write.failed > 0) {
      failed += write.failed;
      errors.push(write.error ?? "meals_write_failed");
    } else {
      deleted += deleteMealSet.size;
    }
  }

  const deleteWaterSet = new Set(deletePayload.waterIntakes ?? []);
  if (deleteWaterSet.size > 0) {
    const remaining = waterRead.items.filter((entry) => !deleteWaterSet.has(entry));
    const write = writeJson("WATER_INTAKES", remaining);
    if (write.failed > 0) {
      failed += write.failed;
      errors.push(write.error ?? "water_write_failed");
    } else {
      deleted += deleteWaterSet.size;
    }
  }

  const deleteHistorySet = new Set(deletePayload.foodLogHistory ?? []);
  if (deleteHistorySet.size > 0) {
    const remaining = historyRead.items
      .filter((entry) => !deleteHistorySet.has(entry))
      .slice(-HISTORY_LIMIT);
    try {
      writeFoodLogHistory(remaining);
      deleted += deleteHistorySet.size;
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : "history_write_failed");
    }
  }

  const deleteWeightIdsByEmail = new Map<string, Set<string>>();
  for (const group of deletePayload.weightHistories ?? []) {
    const email = normalizeEmail(group.email ?? undefined);
    const ids = deleteWeightIdsByEmail.get(email) ?? new Set<string>();
    for (const entry of group.entries) ids.add(entry.id);
    deleteWeightIdsByEmail.set(email, ids);
  }
  const weightVaultedCount = Array.from(deleteWeightIdsByEmail.values()).reduce(
    (sum, ids) => sum + ids.size,
    0,
  );
  if (weightVaultedCount > 0) {
    const strip = (candidate: User): { changed: boolean; next: User } => {
      const ids = deleteWeightIdsByEmail.get(normalizeEmail(candidate.email));
      if (!ids || !Array.isArray(candidate.weightHistory)) {
        return { changed: false, next: candidate };
      }
      const remaining = candidate.weightHistory.filter(
        (entry) => !ids.has(entry.id),
      );
      if (remaining.length === candidate.weightHistory.length) {
        return { changed: false, next: candidate };
      }
      return { changed: true, next: { ...candidate, weightHistory: remaining } };
    };
    let nextUser: User | undefined;
    if (user) {
      const result = strip(user);
      if (result.changed) nextUser = result.next;
    }
    let localChanged = false;
    const nextLocalUsers = localUsers.map((localUser) => {
      const result = strip(localUser);
      if (result.changed) localChanged = true;
      return result.next;
    });
    const writes = writeUpdatedUserStores(
      nextUser,
      localChanged ? nextLocalUsers : undefined,
    );
    if (writes.failed > 0) {
      failed += writes.failed;
      errors.push(...writes.errors);
    } else if (nextUser || localChanged) {
      deleted += weightVaultedCount;
    }
  }

  const favoritesToDelete = deletePayload.favorites ?? [];
  if (favoritesToDelete.length > 0) {
    if (favoritesToDelete.length >= favoritesRead.items.length) {
      const cleared = clearFavoritesDetailed();
      if (cleared.failed > 0) {
        failed += cleared.failed;
        errors.push(cleared.error ?? "favorites_clear_failed");
      } else {
        deleted += favoritesToDelete.length;
      }
    }
  }

  const recipesToDelete = deletePayload.customRecipes ?? [];
  if (recipesToDelete.length > 0) {
    if (recipesToDelete.length >= recipesRead.recipes.length) {
      const cleared = clearCustomRecipesDetailed();
      if (cleared.failed > 0) {
        failed += cleared.failed;
        errors.push(cleared.error ?? "custom_recipes_clear_failed");
      } else {
        deleted += recipesToDelete.length;
      }
    }
  }

  return createOutcome({
    deleted,
    skipped,
    failed,
    vault: vaultReport,
    ...(errors.length ? { errors } : undefined),
  });
};

export const getLocalLogCounts = () => {
  const meals = readJsonArray<StoredMeal>("MEALS");
  const history = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  let user: User | undefined;
  let localUsers: User[] = [];
  try {
    user = readUser();
    localUsers = readLocalUserList();
  } catch {
    // Counts are best-effort for status labels.
  }
  const weightIds = new Set<string>();
  for (const group of collectWeightGroups(user, localUsers).values()) {
    for (const id of group.keys()) weightIds.add(id);
  }
  return {
    meals: meals.items.length,
    history: history.items.length,
    weights: weightIds.size,
  };
};
