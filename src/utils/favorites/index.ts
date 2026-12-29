import Storage from "@/src/storage";

export type FavoriteItemType = "food" | "drink";
export type FavoriteTag = "quick" | "staple";

export interface FavoriteRecord {
  key: string;
  type: FavoriteItemType;
  itemId: string;
  source: "catalog" | "custom";
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  categoryId?: number;
  category?: string;
  category_ar?: string;
  image?: string;
  tags: FavoriteTag[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt?: number;
  usageCount: number;
  recipeId?: string;
}

export interface FavoriteFoodInput {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  categoryId?: number;
  category?: string;
  category_ar?: string;
  image?: string;
}

export interface FavoriteStorePayload {
  version: 1;
  items: FavoriteRecord[];
}

export interface FavoritesReadResult {
  items: FavoriteRecord[];
  failed: number;
  error?: string;
}

export const FAVORITES_STORAGE_KEY = "FAVORITES" as const;
export const MAX_FAVORITES = 500;

const TAGS: readonly FavoriteTag[] = ["quick", "staple"];
const activeLocks = new Set<string>();
const listeners = new Set<() => void>();
let revision = 0;

export const favoriteCompositeKey = (
  type: FavoriteItemType,
  itemId: string,
): string => `${type}:${itemId}`;

export const favoriteLockKey = favoriteCompositeKey;

export const tryBeginFavoriteLock = (
  type: FavoriteItemType,
  itemId: string,
): boolean => {
  const key = favoriteLockKey(type, itemId);
  if (activeLocks.has(key)) return false;
  activeLocks.add(key);
  return true;
};

export const endFavoriteLock = (
  type: FavoriteItemType,
  itemId: string,
): void => {
  activeLocks.delete(favoriteLockKey(type, itemId));
};

export const isFavoriteLocked = (
  type: FavoriteItemType,
  itemId: string,
): boolean => activeLocks.has(favoriteLockKey(type, itemId));

export const subscribeFavorites = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getFavoritesRevision = (): number => revision;

const emitFavoritesChange = (): void => {
  revision += 1;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Subscriber failures must not break storage operations.
    }
  });
};

export const resetFavoritesMemoryState = (): void => {
  activeLocks.clear();
  emitFavoritesChange();
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const finiteNonNegative = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;

const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const normalizeFavoriteType = (
  value: unknown,
  itemId: string,
): FavoriteItemType | null => {
  if (value === "food" || value === "drink") return value;
  if (itemId.startsWith("custom-drink-")) return "drink";
  if (itemId.startsWith("custom-meal-")) return "food";
  return null;
};

const normalizeTags = (value: unknown): FavoriteTag[] => {
  if (!Array.isArray(value)) return [];
  const tags = new Set<FavoriteTag>();
  for (const raw of value) {
    if (typeof raw === "string" && (TAGS as readonly string[]).includes(raw)) {
      tags.add(raw as FavoriteTag);
    }
  }
  return Array.from(tags);
};

interface FavoriteIdentityFields {
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  category?: string;
  category_ar?: string;
  image?: string;
}

interface FavoriteMetaFields {
  categoryId?: number;
  lastUsedAt?: number;
  recipeId?: string;
}

const resolveFavoriteItemId = (value: Record<string, unknown>): string => {
  if (typeof value.itemId === "string") return value.itemId.trim();
  if (typeof value.id === "string") return value.id.trim();
  return "";
};

const resolveFavoriteName = (value: Record<string, unknown>): string | undefined => {
  const directName = optionalText(value.name);
  if (directName) return directName;
  const englishName = optionalText(value.name_en);
  if (englishName) return englishName;
  return optionalText(value.name_ar);
};

const normalizeAliases = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const cleaned = value
    .filter((alias): alias is string => typeof alias === "string")
    .map((alias) => alias.trim())
    .filter(Boolean);
  if (cleaned.length === 0) return undefined;
  return cleaned;
};

const normalizeCategoryId = (value: Record<string, unknown>): number | undefined => {
  if (typeof value.categoryId !== "number") return undefined;
  if (!Number.isFinite(value.categoryId)) return undefined;
  return value.categoryId;
};

const resolveFavoriteSource = ({
  sourceValue,
  itemId,
}: {
  sourceValue: unknown;
  itemId: string;
}): "catalog" | "custom" => {
  if (sourceValue === "custom") return "custom";
  if (itemId.startsWith("custom-")) return "custom";
  return "catalog";
};

const buildFavoriteIdentityFields = (
  value: Record<string, unknown>,
): FavoriteIdentityFields => {
  const fields: FavoriteIdentityFields = {};
  const nameEn = optionalText(value.name_en);
  if (nameEn) fields.name_en = nameEn;
  const nameAr = optionalText(value.name_ar);
  if (nameAr) fields.name_ar = nameAr;
  const aliases = normalizeAliases(value.aliases);
  if (aliases) fields.aliases = aliases;
  const category = optionalText(value.category);
  if (category) fields.category = category;
  const categoryAr = optionalText(value.category_ar);
  if (categoryAr) fields.category_ar = categoryAr;
  const image = optionalText(value.image);
  if (image) fields.image = image;
  return fields;
};

const buildFavoriteMetaFields = (
  value: Record<string, unknown>,
): FavoriteMetaFields => {
  const fields: FavoriteMetaFields = {};
  const categoryId = normalizeCategoryId(value);
  if (categoryId !== undefined) fields.categoryId = categoryId;
  const lastUsedAt = finiteNonNegative(value.lastUsedAt);
  if (lastUsedAt > 0) fields.lastUsedAt = lastUsedAt;
  const recipeId = optionalText(value.recipeId);
  if (recipeId) fields.recipeId = recipeId;
  return fields;
};

const normalizeFavoriteRecord = (value: unknown): FavoriteRecord | null => {
  if (!isRecord(value)) return null;
  const itemId = resolveFavoriteItemId(value);
  if (!itemId) return null;
  const type = normalizeFavoriteType(value.type ?? value.itemType, itemId);
  if (!type) return null;
  const rawName = resolveFavoriteName(value);
  if (!rawName) return null;

  const now = Date.now();
  const createdAt = finiteNonNegative(value.createdAt) || now;
  const updatedAt = finiteNonNegative(value.updatedAt) || createdAt;
  return {
    key: favoriteCompositeKey(type, itemId),
    type,
    itemId,
    source: resolveFavoriteSource({ sourceValue: value.source, itemId }),
    name: rawName,
    ...buildFavoriteIdentityFields(value),
    energy: finiteNonNegative(value.energy),
    protein: finiteNonNegative(value.protein),
    carbohydrate: finiteNonNegative(value.carbohydrate),
    fat: finiteNonNegative(value.fat),
    ...buildFavoriteMetaFields(value),
    tags: normalizeTags(value.tags),
    createdAt,
    updatedAt,
    usageCount: finiteNonNegative(value.usageCount),
  };
};
const normalizeFavoritesList = (value: unknown): FavoriteRecord[] => {
  const rawItems = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.items)
      ? value.items
      : [];
  const byKey = new Map<string, FavoriteRecord>();
  for (const raw of rawItems) {
    const item = normalizeFavoriteRecord(raw);
    if (!item) continue;
    const existing = byKey.get(item.key);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      byKey.set(item.key, item);
    }
  }
  return Array.from(byKey.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_FAVORITES);
};

export const readFavorites = (): FavoritesReadResult => {
  try {
    const raw = Storage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return { items: [], failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) && !isRecord(parsed)) {
      return { items: [], failed: 1, error: "corrupt_favorites_store" };
    }
    return { items: normalizeFavoritesList(parsed), failed: 0 };
  } catch (error) {
    return {
      items: [],
      failed: 1,
      error: error instanceof Error ? error.message : "favorites_read_failed",
    };
  }
};

const writeFavorites = (
  items: FavoriteRecord[],
): { ok: boolean; failed: number; error?: string } => {
  try {
    const payload: FavoriteStorePayload = {
      version: 1,
      items: items.slice(0, MAX_FAVORITES),
    };
    Storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(payload));
    emitFavoritesChange();
    return { ok: true, failed: 0 };
  } catch (error) {
    return {
      ok: false,
      failed: 1,
      error: error instanceof Error ? error.message : "favorites_write_failed",
    };
  }
};

export const getFavorites = (
  type?: FavoriteItemType,
): FavoriteRecord[] => {
  const { items } = readFavorites();
  return type ? items.filter((item) => item.type === type) : items;
};

export const isFavorite = (type: FavoriteItemType, itemId: string): boolean =>
  getFavorites(type).some((item) => item.itemId === itemId);

export const getFavorite = (
  type: FavoriteItemType,
  itemId: string,
): FavoriteRecord | undefined =>
  getFavorites(type).find((item) => item.itemId === itemId);

export interface FavoriteMutationOutcome {
  ok: boolean;
  favorite?: FavoriteRecord;
  removed?: FavoriteRecord;
  skipped: number;
  failed: number;
  locked?: boolean;
  error?: string;
}

interface FavoriteMutationOptions {
  source?: "catalog" | "custom";
  tags?: FavoriteTag[];
  recipeId?: string;
  now?: number;
}

interface FavoriteRecipeField {
  recipeId?: string;
}

const normalizeFoodAliases = (aliases?: string[]): string[] | undefined => {
  if (!aliases) return undefined;
  const filtered = aliases.filter(Boolean);
  if (filtered.length === 0) return undefined;
  return filtered;
};

type FavoriteFoodIdentityFields = FavoriteIdentityFields &
  Pick<FavoriteMetaFields, "categoryId">;

const buildFavoriteFoodIdentityFields = (
  food: FavoriteFoodInput,
): FavoriteFoodIdentityFields => {
  const fields: FavoriteFoodIdentityFields = {};
  if (food.name_en) fields.name_en = food.name_en;
  if (food.name_ar) fields.name_ar = food.name_ar;
  const aliases = normalizeFoodAliases(food.aliases);
  if (aliases) fields.aliases = aliases;
  if (food.categoryId !== undefined) fields.categoryId = food.categoryId;
  if (food.category) fields.category = food.category;
  if (food.category_ar) fields.category_ar = food.category_ar;
  if (food.image) fields.image = food.image;
  return fields;
};

const resolveNewFavoriteSource = ({
  source,
  itemId,
}: {
  source?: "catalog" | "custom";
  itemId: string;
}): "catalog" | "custom" => {
  if (source) return source;
  if (itemId.startsWith("custom-")) return "custom";
  return "catalog";
};

const buildRecipeIdField = (recipeId?: string): FavoriteRecipeField => {
  if (recipeId) return { recipeId };
  return {};
};

const buildFavoriteRecord = (
  type: FavoriteItemType,
  food: FavoriteFoodInput,
  options: FavoriteMutationOptions,
): FavoriteRecord => {
  const now = options.now ?? Date.now();
  const key = favoriteCompositeKey(type, food.id);
  return {
    key,
    type,
    itemId: food.id,
    source: resolveNewFavoriteSource({ source: options.source, itemId: food.id }),
    name: food.name,
    ...buildFavoriteFoodIdentityFields(food),
    energy: finiteNonNegative(food.energy),
    protein: finiteNonNegative(food.protein),
    carbohydrate: finiteNonNegative(food.carbohydrate),
    fat: finiteNonNegative(food.fat),
    tags: normalizeTags(options.tags),
    createdAt: now,
    updatedAt: now,
    usageCount: 0,
    ...buildRecipeIdField(options.recipeId),
  };
};

const buildAddFavoriteRecord = ({
  type,
  food,
  options,
  existing,
}: {
  type: FavoriteItemType;
  food: FavoriteFoodInput;
  options: FavoriteMutationOptions;
  existing?: FavoriteRecord;
}): FavoriteRecord => {
  if (!existing) {
    return buildFavoriteRecord(type, food, {
      ...options,
      now: options.now ?? Date.now(),
    });
  }
  const now = options.now ?? Date.now();
  const baseRecord = buildFavoriteRecord(type, food, {
    ...options,
    now: existing.createdAt,
  });
  const record: FavoriteRecord = {
    ...existing,
    ...baseRecord,
    createdAt: existing.createdAt,
    updatedAt: now,
    usageCount: existing.usageCount,
    tags:
      options.tags !== undefined ? normalizeTags(options.tags) : existing.tags,
  };
  if (existing.lastUsedAt) record.lastUsedAt = existing.lastUsedAt;
  return record;
};

const lockedFavoriteFailure = (): FavoriteMutationOutcome => ({
  ok: false,
  skipped: 1,
  failed: 0,
  locked: true,
});

const readFailureOutcome = (
  read: FavoritesReadResult,
): FavoriteMutationOutcome => ({
  ok: false,
  skipped: 0,
  failed: read.failed,
  error: read.error,
});

const writeFailureOutcome = (write: {
  failed: number;
  error?: string;
}): FavoriteMutationOutcome => ({
  ok: false,
  skipped: 0,
  failed: write.failed,
  error: write.error,
});

const runLockedFavoriteMutation = ({
  type,
  itemId,
  run,
}: {
  type: FavoriteItemType;
  itemId: string;
  run: () => FavoriteMutationOutcome;
}): FavoriteMutationOutcome => {
  if (!tryBeginFavoriteLock(type, itemId)) return lockedFavoriteFailure();
  try {
    return run();
  } finally {
    endFavoriteLock(type, itemId);
  }
};

export const addFavorite = (
  type: FavoriteItemType,
  food: FavoriteFoodInput,
  options: FavoriteMutationOptions = {},
): FavoriteMutationOutcome =>
  runLockedFavoriteMutation({
    type,
    itemId: food.id,
    run: () => {
      const read = readFavorites();
      if (read.failed > 0) return readFailureOutcome(read);
      const existing = read.items.find(
        (item) => item.key === favoriteCompositeKey(type, food.id),
      );
      const nextRecord = buildAddFavoriteRecord({
        type,
        food,
        options,
        existing,
      });
      const nextItems = [
        nextRecord,
        ...read.items.filter((item) => item.key !== nextRecord.key),
      ];
      const write = writeFavorites(nextItems);
      if (!write.ok) return writeFailureOutcome(write);
      return { ok: true, favorite: nextRecord, skipped: 0, failed: 0 };
    },
  });

export const removeFavorite = (
  type: FavoriteItemType,
  itemId: string,
): FavoriteMutationOutcome =>
  runLockedFavoriteMutation({
    type,
    itemId,
    run: () => {
      const read = readFavorites();
      if (read.failed > 0) return readFailureOutcome(read);
      const removed = read.items.find(
        (item) => item.key === favoriteCompositeKey(type, itemId),
      );
      if (!removed) {
        return { ok: true, skipped: 1, failed: 0 };
      }
      const write = writeFavorites(
        read.items.filter((item) => item.key !== removed.key),
      );
      if (!write.ok) return writeFailureOutcome(write);
      return { ok: true, removed, skipped: 0, failed: 0 };
    },
  });

export const restoreFavorite = (
  record: FavoriteRecord,
): FavoriteMutationOutcome =>
  runLockedFavoriteMutation({
    type: record.type,
    itemId: record.itemId,
    run: () => {
      const read = readFavorites();
      if (read.failed > 0) return readFailureOutcome(read);
      const normalized = normalizeFavoriteRecord({
        ...record,
        updatedAt: Date.now(),
      });
      if (!normalized) {
        return {
          ok: false,
          skipped: 1,
          failed: 0,
          error: "invalid_favorite_record",
        };
      }
      const write = writeFavorites([
        normalized,
        ...read.items.filter((item) => item.key !== normalized.key),
      ]);
      if (!write.ok) return writeFailureOutcome(write);
      return { ok: true, favorite: normalized, skipped: 0, failed: 0 };
    },
  });

export const toggleFavorite = (
  type: FavoriteItemType,
  food: FavoriteFoodInput,
  options: FavoriteMutationOptions = {},
): FavoriteMutationOutcome =>
  runLockedFavoriteMutation({
    type,
    itemId: food.id,
    run: () => {
      const existing = getFavorite(type, food.id);
      if (existing) {
        const read = readFavorites();
        if (read.failed > 0) return readFailureOutcome(read);
        const write = writeFavorites(
          read.items.filter((item) => item.key !== existing.key),
        );
        if (!write.ok) return writeFailureOutcome(write);
        return { ok: true, removed: existing, skipped: 0, failed: 0 };
      }
      const record = buildFavoriteRecord(type, food, {
        ...options,
        now: options.now ?? Date.now(),
      });
      const read = readFavorites();
      if (read.failed > 0) return readFailureOutcome(read);
      const write = writeFavorites([record, ...read.items]);
      if (!write.ok) return writeFailureOutcome(write);
      return { ok: true, favorite: record, skipped: 0, failed: 0 };
    },
  });

export const setFavoriteTags = (
  type: FavoriteItemType,
  itemId: string,
  tags: FavoriteTag[],
): FavoriteMutationOutcome =>
  runLockedFavoriteMutation({
    type,
    itemId,
    run: () => {
      const read = readFavorites();
      if (read.failed > 0) return readFailureOutcome(read);
      const existing = read.items.find(
        (item) => item.key === favoriteCompositeKey(type, itemId),
      );
      if (!existing) {
        return { ok: false, skipped: 1, failed: 0 };
      }
      const updated: FavoriteRecord = {
        ...existing,
        tags: normalizeTags(tags),
        updatedAt: Date.now(),
      };
      const write = writeFavorites(
        read.items.map((item) => (item.key === updated.key ? updated : item)),
      );
      if (!write.ok) return writeFailureOutcome(write);
      return { ok: true, favorite: updated, skipped: 0, failed: 0 };
    },
  });
export const recordFavoriteUsage = (
  type: FavoriteItemType,
  itemId: string,
  now: number = Date.now(),
): void => {
  try {
    const read = readFavorites();
    if (read.failed > 0) return;
    const existing = read.items.find(
      (item) => item.key === favoriteCompositeKey(type, itemId),
    );
    if (!existing) return;
    const updated: FavoriteRecord = {
      ...existing,
      lastUsedAt: now,
      usageCount: existing.usageCount + 1,
    };
    writeFavorites(
      read.items.map((item) => (item.key === updated.key ? updated : item)),
    );
  } catch {
    // Usage telemetry must never block logging.
  }
};

export const clearFavoritesDetailed = (): { deleted: number; failed: number; error?: string } => {
  try {
    const existing = readFavorites();
    Storage.removeItem(FAVORITES_STORAGE_KEY);
    emitFavoritesChange();
    return { deleted: existing.items.length > 0 ? existing.items.length : 1, failed: 0 };
  } catch (error) {
    return {
      deleted: 0,
      failed: 1,
      error: error instanceof Error ? error.message : "favorites_clear_failed",
    };
  }
};

export const clearFavorites = (): void => {
  clearFavoritesDetailed();
};

const mergeRestoreFavorites = ({
  incoming,
  existingKeys,
}: {
  incoming: FavoriteRecord[];
  existingKeys: Set<string>;
}): { additions: FavoriteRecord[]; skipped: number } => {
  const additions: FavoriteRecord[] = [];
  let skipped = 0;
  for (const raw of incoming) {
    const normalized = normalizeFavoriteRecord(raw);
    if (!normalized) {
      skipped += 1;
      continue;
    }
    if (existingKeys.has(normalized.key)) {
      skipped += 1;
      continue;
    }
    existingKeys.add(normalized.key);
    additions.push(normalized);
  }
  return { additions, skipped };
};

export const replaceFavoritesForRestore = (
  incoming: FavoriteRecord[],
): { restored: number; skipped: number; failed: number; error?: string } => {
  try {
    const read = readFavorites();
    if (read.failed > 0) {
      return { restored: 0, skipped: 0, failed: read.failed, error: read.error };
    }
    const existingKeys = new Set(read.items.map((item) => item.key));
    const { additions, skipped } = mergeRestoreFavorites({
      incoming,
      existingKeys,
    });
    if (additions.length === 0) {
      return { restored: 0, skipped, failed: 0 };
    }
    const write = writeFavorites([...additions, ...read.items]);
    if (!write.ok) {
      return {
        restored: 0,
        skipped,
        failed: write.failed,
        error: write.error,
      };
    }
    return { restored: additions.length, skipped, failed: 0 };
  } catch (error) {
    return {
      restored: 0,
      skipped: 0,
      failed: 1,
      error:
        error instanceof Error ? error.message : "favorites_restore_failed",
    };
  }
};

export const inferFoodItemType = (
  input: {
    id?: string;
    categoryId?: number;
    category_id?: number;
    itemType?: FavoriteItemType;
  },
): FavoriteItemType => {
  if (input.itemType === "food" || input.itemType === "drink") {
    return input.itemType;
  }
  if (input.id?.startsWith("custom-drink-")) return "drink";
  if (input.id?.startsWith("custom-meal-")) return "food";
  const categoryId = input.categoryId ?? input.category_id;
  return categoryId === 14 ? "drink" : "food";
};

export const favoriteInputFromFood = (
  food: {
    id: string;
    name?: string;
    name_en?: string;
    name_ar?: string;
    aliases?: string[];
    energy?: number;
    protein?: number;
    carbohydrate?: number;
    fat?: number;
    categoryId?: number;
    category_id?: number;
    category?: string;
    category_description?: string;
    category_ar?: string;
    image?: string;
  },
  fallbackName?: string,
): FavoriteFoodInput => ({
  id: food.id,
  name:
    food.name ??
    food.name_en ??
    food.name_ar ??
    fallbackName ??
    food.id,
  name_en: food.name_en ?? food.name,
  name_ar: food.name_ar ?? food.name,
  aliases: food.aliases,
  energy: food.energy ?? 0,
  protein: food.protein ?? 0,
  carbohydrate: food.carbohydrate ?? 0,
  fat: food.fat ?? 0,
  categoryId: food.categoryId ?? food.category_id,
  category: food.category ?? food.category_description,
  category_ar: food.category_ar,
  image: food.image,
});
