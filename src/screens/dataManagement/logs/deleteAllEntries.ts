import type { User } from "@/src/query/hooks/userStorage";
import { readLocalUserList, readUser } from "@/src/query/hooks/userStorage";
import {
  FOOD_LOG_HISTORY_STORAGE_KEY,
  writeFoodLogHistory,
  type FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import { clearFavoritesDetailed, readFavorites } from "@/src/utils/favorites";
import {
  clearCustomRecipesDetailed,
  readCustomRecipes,
} from "@/src/utils/customRecipes";
import { prepareForDataMutation } from "../raceGuard";
import {
  createOutcome,
  type DataOperationOutcome,
  type StoredWaterIntake,
  type StoredWeightHistoryGroup,
  type VaultPayload,
  type VaultReport,
} from "../types";
import {
  capVaultPayload,
  countVaultPayloadEntries,
  writeVaultBatch,
} from "../vault";
import {
  HISTORY_LIMIT,
  errorText,
  isVaultWritten,
  readJsonArray,
  vaultWriteFailure,
  writeJson,
  type CleanupExecutionOptions,
} from "./shared";
import {
  applyWeightIdRemovalToStores,
  collectWeightGroups,
  countGroupedWeightIds,
  groupWeightIdsByEmail,
  writeUpdatedUserStores,
} from "./weightLog";

interface ReadFailureSource {
  failed: number;
  error?: string;
  fallback: string;
}

const collectReadFailures = (
  sources: ReadFailureSource[],
): { failed: number; errors: string[] } => {
  let failed = 0;
  const errors: string[] = [];
  for (const source of sources) {
    if (source.failed <= 0) continue;
    failed += source.failed;
    errors.push(source.error ?? source.fallback);
  }
  return { failed, errors };
};

const readWeightUsers = (): {
  user?: User;
  localUsers: User[];
  failed: number;
  errors: string[];
} => {
  try {
    return {
      user: readUser(),
      localUsers: readLocalUserList(),
      failed: 0,
      errors: [],
    };
  } catch (error) {
    return {
      localUsers: [],
      failed: 1,
      errors: [errorText(error, "user_read_failed")],
    };
  }
};

const buildWeightGroups = (
  user: User | undefined,
  localUsers: User[],
): StoredWeightHistoryGroup[] =>
  Array.from(collectWeightGroups(user, localUsers).entries())
    .map(([email, entries]) => ({
      email,
      entries: Array.from(entries.values()),
    }))
    .filter((group) => group.entries.length > 0);

const CONTEXT_TAG_FIELDS: [keyof VaultPayload, string][] = [
  ["meals", "meals"],
  ["waterIntakes", "waterIntakes"],
  ["foodLogHistory", "foodLogHistory"],
  ["weightHistories", "weightHistories"],
  ["favorites", "favorites"],
  ["customRecipes", "customRecipes"],
];

const buildContextTags = (payload: VaultPayload): string[] => {
  const tags: string[] = [];
  for (const [field, tag] of CONTEXT_TAG_FIELDS) {
    if (payload[field]?.length) tags.push(tag);
  }
  return tags;
};

interface StagedAllDeletion {
  ok: true;
  deletePayload: VaultPayload;
  skipped: number;
  vaultReport?: VaultReport;
}

type StagedAllOrFailure =
  | StagedAllDeletion
  | { ok: false; outcome: DataOperationOutcome };

const stageAllEntriesDeletion = (
  fullPayload: VaultPayload,
  now: number,
): StagedAllOrFailure => {
  const capped = capVaultPayload(fullPayload);
  const vault = writeVaultBatch({
    scope: "allEntries",
    payload: capped.payload,
    metadata: {
      labelKey: "dataLayout.vaultScope.allEntries",
      contextTags: buildContextTags(capped.payload),
      itemTypes: ["meal", "water", "history", "weight", "favorite", "recipe"],
    },
    now,
  });
  if (!isVaultWritten(vault.report)) {
    return { ok: false, outcome: vaultWriteFailure(vault.report) };
  }
  return {
    ok: true,
    deletePayload: capped.payload,
    skipped: capped.skipped,
    vaultReport: vault.report,
  };
};

interface DeleteResult {
  deleted: number;
  failed: number;
  errors: string[];
}

const deleteJsonEntries = <T>({
  source,
  toDelete,
  key,
  writeFallback,
}: {
  source: T[];
  toDelete: T[];
  key: "MEALS" | "WATER_INTAKES";
  writeFallback: string;
}): DeleteResult => {
  const deleteSet = new Set(toDelete);
  if (deleteSet.size === 0) return { deleted: 0, failed: 0, errors: [] };
  const remaining = source.filter((entry) => !deleteSet.has(entry));
  const write = writeJson(key, remaining);
  if (write.failed > 0) {
    return {
      deleted: 0,
      failed: write.failed,
      errors: [write.error ?? writeFallback],
    };
  }
  return { deleted: deleteSet.size, failed: 0, errors: [] };
};

const deleteHistoryEntries = ({
  source,
  toDelete,
}: {
  source: FoodLogHistoryEntry[];
  toDelete: FoodLogHistoryEntry[];
}): DeleteResult => {
  const deleteSet = new Set(toDelete);
  if (deleteSet.size === 0) return { deleted: 0, failed: 0, errors: [] };
  const remaining = source
    .filter((entry) => !deleteSet.has(entry))
    .slice(-HISTORY_LIMIT);
  try {
    writeFoodLogHistory(remaining);
    return { deleted: deleteSet.size, failed: 0, errors: [] };
  } catch (error) {
    return {
      deleted: 0,
      failed: 1,
      errors: [errorText(error, "history_write_failed")],
    };
  }
};

const deleteWeightEntries = ({
  user,
  localUsers,
  groups,
}: {
  user?: User;
  localUsers: User[];
  groups: StoredWeightHistoryGroup[];
}): DeleteResult => {
  const idsByEmail = groupWeightIdsByEmail(groups);
  const weightCount = countGroupedWeightIds(idsByEmail);
  if (weightCount === 0) return { deleted: 0, failed: 0, errors: [] };
  const updates = applyWeightIdRemovalToStores({
    user,
    localUsers,
    idsByEmail,
  });
  const writes = writeUpdatedUserStores(
    updates.nextUser,
    updates.localChanged ? updates.nextLocalUsers : undefined,
  );
  if (writes.failed > 0) {
    return {
      deleted: 0,
      failed: writes.failed,
      errors: writes.errors,
    };
  }
  if (updates.nextUser || updates.localChanged) {
    return { deleted: weightCount, failed: 0, errors: [] };
  }
  return { deleted: 0, failed: 0, errors: [] };
};

interface ManagedClearResult {
  deleted: number;
  failed: number;
  errors: string[];
}

const clearManagedEntries = ({
  toDeleteCount,
  totalCount,
  clear,
  fallbackError,
}: {
  toDeleteCount: number;
  totalCount: number;
  clear: () => { failed: number; error?: string };
  fallbackError: string;
}): ManagedClearResult => {
  if (toDeleteCount === 0) return { deleted: 0, failed: 0, errors: [] };
  if (toDeleteCount < totalCount) return { deleted: 0, failed: 0, errors: [] };
  const cleared = clear();
  if (cleared.failed > 0) {
    return {
      deleted: 0,
      failed: cleared.failed,
      errors: [cleared.error ?? fallbackError],
    };
  }
  return { deleted: toDeleteCount, failed: 0, errors: [] };
};

const mergeDeleteResult = (
  totals: { failed: number; errors: string[]; deleted: number },
  result: DeleteResult,
): void => {
  totals.deleted += result.deleted;
  totals.failed += result.failed;
  totals.errors.push(...result.errors);
};

const collectedSources = () => {
  const mealsRead = readJsonArray<StoredMeal>("MEALS");
  const waterRead = readJsonArray<StoredWaterIntake>("WATER_INTAKES");
  const historyRead = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  const favoritesRead = readFavorites();
  const recipesRead = readCustomRecipes();
  const readFailures = collectReadFailures([
    { ...mealsRead, fallback: "meals_read_failed" },
    { ...waterRead, fallback: "water_read_failed" },
    { ...historyRead, fallback: "history_read_failed" },
    { ...favoritesRead, fallback: "favorites_read_failed" },
    { ...recipesRead, fallback: "custom_recipes_read_failed" },
  ]);
  const emptyWeights = { user: undefined, localUsers: [], failed: 0, errors: [] };
  const weightUsers =
    readFailures.failed > 0 ? emptyWeights : readWeightUsers();
  return {
    mealsRead,
    waterRead,
    historyRead,
    favoritesRead,
    recipesRead,
    weightUsers,
    readFailures,
  };
};

const applyAllEntryDeletions = ({
  sources,
  deletePayload,
}: {
  sources: ReturnType<typeof collectedSources>;
  deletePayload: VaultPayload;
}): DeleteResult => {
  const totals: DeleteResult = { deleted: 0, failed: 0, errors: [] };
  mergeDeleteResult(
    totals,
    deleteJsonEntries({
      source: sources.mealsRead.items,
      toDelete: deletePayload.meals ?? [],
      key: "MEALS",
      writeFallback: "meals_write_failed",
    }),
  );
  mergeDeleteResult(
    totals,
    deleteJsonEntries({
      source: sources.waterRead.items,
      toDelete: deletePayload.waterIntakes ?? [],
      key: "WATER_INTAKES",
      writeFallback: "water_write_failed",
    }),
  );
  mergeDeleteResult(
    totals,
    deleteHistoryEntries({
      source: sources.historyRead.items,
      toDelete: deletePayload.foodLogHistory ?? [],
    }),
  );
  mergeDeleteResult(
    totals,
    deleteWeightEntries({
      user: sources.weightUsers.user,
      localUsers: sources.weightUsers.localUsers,
      groups: deletePayload.weightHistories ?? [],
    }),
  );
  mergeDeleteResult(
    totals,
    clearManagedEntries({
      toDeleteCount: (deletePayload.favorites ?? []).length,
      totalCount: sources.favoritesRead.items.length,
      clear: clearFavoritesDetailed,
      fallbackError: "favorites_clear_failed",
    }),
  );
  mergeDeleteResult(
    totals,
    clearManagedEntries({
      toDeleteCount: (deletePayload.customRecipes ?? []).length,
      totalCount: sources.recipesRead.recipes.length,
      clear: clearCustomRecipesDetailed,
      fallbackError: "custom_recipes_clear_failed",
    }),
  );
  return totals;
};

export const deleteAllEntriesToVault = (
  options: CleanupExecutionOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const now = options.now ?? Date.now();
  const sources = collectedSources();
  if (sources.readFailures.failed > 0) {
    return createOutcome({
      failed: sources.readFailures.failed,
      errors: sources.readFailures.errors,
    });
  }
  if (sources.weightUsers.failed > 0) {
    return createOutcome({
      failed: sources.weightUsers.failed,
      errors: sources.weightUsers.errors,
    });
  }
  const fullPayload: VaultPayload = {
    meals: sources.mealsRead.items,
    waterIntakes: sources.waterRead.items,
    foodLogHistory: sources.historyRead.items,
    weightHistories: buildWeightGroups(
      sources.weightUsers.user,
      sources.weightUsers.localUsers,
    ),
    favorites: sources.favoritesRead.items,
    customRecipes: sources.recipesRead.recipes,
  };
  if (countVaultPayloadEntries(fullPayload) === 0) return createOutcome();
  const staged: StagedAllOrFailure = options.permanent
    ? { ok: true, deletePayload: fullPayload, skipped: 0 }
    : stageAllEntriesDeletion(fullPayload, now);
  if (!staged.ok) return staged.outcome;
  const totals = applyAllEntryDeletions({
    sources,
    deletePayload: staged.deletePayload,
  });
  return createOutcome({
    deleted: totals.deleted,
    skipped: staged.skipped,
    failed: totals.failed,
    vault: staged.vaultReport,
    ...(totals.errors.length ? { errors: totals.errors } : undefined),
  });
};
