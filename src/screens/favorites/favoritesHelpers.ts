import { router } from "expo-router";
import type {
  FavoriteItemType,
  FavoriteRecord,
  FavoriteTag,
} from "@/src/utils/favorites";

export type TabKey = FavoriteItemType;
export type FilterKey = "all" | FavoriteTag;

export const FILTER_TAGS: readonly FilterKey[] = ["all", "quick", "staple"];

interface DisplayNameItem {
  name?: string;
  name_en?: string;
  name_ar?: string;
  id?: string;
}

export const resolveDisplayName = (
  item: DisplayNameItem,
  isAr: boolean,
): string =>
  isAr
    ? item.name_ar || item.name || item.id || ""
    : item.name_en || item.name || item.id || "";

export const openFavoriteBuilder = (
  type: FavoriteItemType,
  recipeId?: string,
): void => {
  router.push({
    pathname: "/customBuilder",
    params: {
      type: type === "drink" ? "drink" : "meal",
      ...(recipeId ? { recipeId } : {}),
    },
  });
};

export const openFavoriteDetail = (itemId: string): void => {
  router.push({ pathname: "/foodDetail", params: { foodId: itemId } });
};

export const countFavorites = (favorites: FavoriteRecord[]) => ({
  food: favorites.filter((item) => item.type === "food").length,
  drink: favorites.filter((item) => item.type === "drink").length,
});

export const filterVisibleFavorites = (
  favorites: FavoriteRecord[],
  tab: TabKey,
  filter: FilterKey,
): FavoriteRecord[] =>
  favorites
    .filter((item) => item.type === tab)
    .filter((item) => filter === "all" || item.tags.includes(filter))
    .sort((a, b) => b.updatedAt - a.updatedAt);
