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

const normalizeFavoriteRecord = (value: unknown): FavoriteRecord | null => {
  if (!isRecord(value)) return null;
  const itemId =
    typeof value.itemId === "string"
      ? value.itemId.trim()
      : typeof value.id === "string"
        ? value.id.trim()
        : "";
  if (!itemId) return null;
  const type = normalizeFavoriteType(value.type ?? value.itemType, itemId);
  if (!type) return null;
  const rawName =
    optionalText(value.name) ??
    optionalText(value.name_en) ??
    optionalText(value.name_ar);
  if (!rawName) return null;

  const now = Date.now();
  const createdAt = finiteNonNegative(value.createdAt) || now;
  const updatedAt = finiteNonNegative(value.updatedAt) || createdAt;
  const aliases = Array.isArray(value.aliases)
    ? value.aliases
        .filter((alias): alias is string => typeof alias === "string")
        .map((alias) => alias.trim())
        .filter(Boolean)
    : undefined;
  const categoryId =
    typeof value.categoryId === "number" && Number.isFinite(value.categoryId)
      ? value.categoryId
      : undefined;
  const source =
    value.source === "custom" || itemId.startsWith("custom-")
      ? "custom"
      : "catalog";
  const recipeId = optionalText(value.recipeId);

  return {
    key: favoriteCompositeKey(type, itemId),
    type,
    itemId,
    source,
    name: rawName,
    ...(optionalText(value.name_en)
      ? { name_en: optionalText(value.name_en) }
      : {}),
    ...(optionalText(value.name_ar)
      ? { name_ar: optionalText(value.name_ar) }
      : {}),
    ...(aliases && aliases.length > 0 ? { aliases } : {}),
    energy: finiteNonNegative(value.energy),
    protein: finiteNonNegative(value.protein),
    carbohydrate: finiteNonNegative(value.carbohydrate),
    fat: finiteNonNegative(value.fat),
    ...(categoryId !== undefined ? { categoryId } : {}),
    ...(optionalText(value.category)
      ? { category: optionalText(value.category) }
      : {}),
    ...(optionalText(value.category_ar)
      ? { category_ar: optionalText(value.category_ar) }
      : {}),
    ...(optionalText(value.image) ? { image: optionalText(value.image) } : {}),
    tags: normalizeTags(value.tags),
    createdAt,
    updatedAt,
    ...(finiteNonNegative(value.lastUsedAt) > 0
      ? { lastUsedAt: finiteNonNegative(value.lastUsedAt) }
      : {}),
    usageCount: finiteNonNegative(value.usageCount),
    ...(recipeId ? { recipeId } : {}),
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

const buildFavoriteRecord = (
  type: FavoriteItemType,
  food: FavoriteFoodInput,
  options: {
    source?: "catalog" | "custom";
    tags?: FavoriteTag[];
    recipeId?: string;
    now?: number;
  },
): FavoriteRecord => {
  const now = options.now ?? Date.now();
  const aliases = food.aliases?.filter(Boolean);
  const key = favoriteCompositeKey(type, food.id);
  return {
    key,
    type,
    itemId: food.id,
    source:
      options.source ??
      (food.id.startsWith("custom-") ? "custom" : "catalog"),
    name: food.name,
    ...(food.name_en ? { name_en: food.name_en } : {}),
    ...(food.name_ar ? { name_ar: food.name_ar } : {}),
    ...(aliases && aliases.length > 0 ? { aliases } : {}),
    energy: finiteNonNegative(food.energy),
    protein: finiteNonNegative(food.protein),
    carbohydrate: finiteNonNegative(food.carbohydrate),
    fat: finiteNonNegative(food.fat),
    ...(food.categoryId !== undefined ? { categoryId: food.categoryId } : {}),
    ...(food.category ? { category: food.category } : {}),
    ...(food.category_ar ? { category_ar: food.category_ar } : {}),
    ...(food.image ? { image: food.image } : {}),
    tags: normalizeTags(options.tags ?? []),
    createdAt: now,
    updatedAt: now,
    usageCount: 0,
    ...(options.recipeId ? { recipeId: options.recipeId } : {}),
  };
};

export const addFavorite = (
  type: FavoriteItemType,
  food: FavoriteFoodInput,
  options: {
    source?: "catalog" | "custom";
    tags?: FavoriteTag[];
    recipeId?: string;
    now?: number;
  } = {},
): FavoriteMutationOutcome => {
  if (!tryBeginFavoriteLock(type, food.id)) {
    return { ok: false, skipped: 1, failed: 0, locked: true };
  }
  try {
    const read = readFavorites();
    if (read.failed > 0) {
      return {
        ok: false,
        skipped: 0,
        failed: read.failed,
        error: read.error,
      };
    }
    const existing = read.items.find(
      (item) => item.key === favoriteCompositeKey(type, food.id),
    );
    const now = options.now ?? Date.now();
    const nextRecord = existing
      ? {
          ...existing,
          ...buildFavoriteRecord(type, food, {
            ...options,
            now: existing.createdAt,
          }),
          createdAt: existing.createdAt,
          updatedAt: now,
          usageCount: existing.usageCount,
          ...(existing.lastUsedAt ? { lastUsedAt: existing.lastUsedAt } : {}),
          tags:
            options.tags !== undefined ? normalizeTags(options.tags) : existing.tags,
        }
      : buildFavoriteRecord(type, food, { ...options, now });
    const nextItems = [
      nextRecord,
      ...read.items.filter((item) => item.key !== nextRecord.key),
    ];
    const write = writeFavorites(nextItems);
    if (!write.ok) {
      return {
        ok: false,
        skipped: 0,
        failed: write.failed,
        error: write.error,
      };
    }
    return { ok: true, favorite: nextRecord, skipped: 0, failed: 0 };
  } finally {
    endFavoriteLock(type, food.id);
  }
};

export const removeFavorite = (
  type: FavoriteItemType,
  itemId: string,
): FavoriteMutationOutcome => {
  if (!tryBeginFavoriteLock(type, itemId)) {
    return { ok: false, skipped: 1, failed: 0, locked: true };
  }
  try {
    const read = readFavorites();
    if (read.failed > 0) {
      return {
        ok: false,
        skipped: 0,
        failed: read.failed,
        error: read.error,
      };
    }
    const removed = read.items.find(
      (item) => item.key === favoriteCompositeKey(type, itemId),
    );
    if (!removed) {
      return { ok: true, skipped: 1, failed: 0 };
    }
    const write = writeFavorites(
      read.items.filter((item) => item.key !== removed.key),
    );
    if (!write.ok) {
      return {
        ok: false,
        skipped: 0,
        failed: write.failed,
        error: write.error,
      };
    }
    return { ok: true, removed, skipped: 0, failed: 0 };
  } finally {
    endFavoriteLock(type, itemId);
  }
};

export const restoreFavorite = (
  record: FavoriteRecord,
): FavoriteMutationOutcome => {
  if (!tryBeginFavoriteLock(record.type, record.itemId)) {
    return { ok: false, skipped: 1, failed: 0, locked: true };
  }
  try {
    const read = readFavorites();
    if (read.failed > 0) {
      return {
        ok: false,
        skipped: 0,
        failed: read.failed,
        error: read.error,
      };
    }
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
    if (!write.ok) {
      return {
        ok: false,
        skipped: 0,
        failed: write.failed,
        error: write.error,
      };
    }
    return { ok: true, favorite: normalized, skipped: 0, failed: 0 };
  } finally {
    endFavoriteLock(record.type, record.itemId);
  }
};

export const toggleFavorite = (
  type: FavoriteItemType,
  food: FavoriteFoodInput,
  options: {
    source?: "catalog" | "custom";
    tags?: FavoriteTag[];
    recipeId?: string;
    now?: number;
  } = {},
): FavoriteMutationOutcome => {
  if (!tryBeginFavoriteLock(type, food.id)) {
    return { ok: false, skipped: 1, failed: 0, locked: true };
  }
  try {
    const existing = getFavorite(type, food.id);
    if (existing) {
      const read = readFavorites();
      if (read.failed > 0) {
        return {
          ok: false,
          skipped: 0,
          failed: read.failed,
          error: read.error,
        };
      }
      const write = writeFavorites(
        read.items.filter((item) => item.key !== existing.key),
      );
      if (!write.ok) {
        return {
          ok: false,
          skipped: 0,
          failed: write.failed,
          error: write.error,
        };
      }
      return { ok: true, removed: existing, skipped: 0, failed: 0 };
    }
    const record = buildFavoriteRecord(type, food, {
      ...options,
      now: options.now ?? Date.now(),
    });
    const read = readFavorites();
    if (read.failed > 0) {
      return {
        ok: false,
        skipped: 0,
        failed: read.failed,
        error: read.error,
      };
    }
    const write = writeFavorites([record, ...read.items]);
    if (!write.ok) {
      return {
        ok: false,
        skipped: 0,
        failed: write.failed,
        error: write.error,
      };
    }
    return { ok: true, favorite: record, skipped: 0, failed: 0 };
  } finally {
    endFavoriteLock(type, food.id);
  }
};

export const setFavoriteTags = (
  type: FavoriteItemType,
  itemId: string,
  tags: FavoriteTag[],
): FavoriteMutationOutcome => {
  if (!tryBeginFavoriteLock(type, itemId)) {
    return { ok: false, skipped: 1, failed: 0, locked: true };
  }
  try {
    const read = readFavorites();
    if (read.failed > 0) {
      return {
        ok: false,
        skipped: 0,
        failed: read.failed,
        error: read.error,
      };
    }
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
    if (!write.ok) {
      return {
        ok: false,
        skipped: 0,
        failed: write.failed,
        error: write.error,
      };
    }
    return { ok: true, favorite: updated, skipped: 0, failed: 0 };
  } finally {
    endFavoriteLock(type, itemId);
  }
};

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

export const replaceFavoritesForRestore = (
  incoming: FavoriteRecord[],
): { restored: number; skipped: number; failed: number; error?: string } => {
  try {
    const read = readFavorites();
    if (read.failed > 0) {
      return { restored: 0, skipped: 0, failed: read.failed, error: read.error };
    }
    const existingKeys = new Set(read.items.map((item) => item.key));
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
