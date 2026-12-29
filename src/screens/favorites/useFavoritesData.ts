import { useMemo, useState, useSyncExternalStore } from "react";
import {
  getFavoritesRevision,
  readFavorites,
  subscribeFavorites,
  type FavoriteRecord,
} from "@/src/utils/favorites";
import {
  getCustomRecipesRevision,
  readCustomRecipes,
  subscribeCustomRecipes,
} from "@/src/utils/customRecipes";
import {
  countFavorites,
  filterVisibleFavorites,
  type FilterKey,
  type TabKey,
} from "./favoritesHelpers";

export function useFavoritesData() {
  const favoritesRevision = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesRevision,
    getFavoritesRevision,
  );
  const recipesRevision = useSyncExternalStore(
    subscribeCustomRecipes,
    getCustomRecipesRevision,
    getCustomRecipesRevision,
  );
  const [tab, setTab] = useState<TabKey>("food");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [undoRecord, setUndoRecord] = useState<FavoriteRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const favorites = useMemo(
    () => (favoritesRevision >= 0 ? readFavorites().items : []),
    [favoritesRevision],
  );
  const recipes = useMemo(
    () => (recipesRevision >= 0 ? readCustomRecipes().recipes : []),
    [recipesRevision],
  );
  const counts = useMemo(() => countFavorites(favorites), [favorites]);
  const visibleFavorites = useMemo(
    () => filterVisibleFavorites(favorites, tab, filter),
    [favorites, filter, tab],
  );
  const visibleRecipes = useMemo(
    () => recipes.filter((recipe) => recipe.type === tab),
    [recipes, tab],
  );
  const favoriteKeySet = useMemo(
    () => new Set(favorites.map((item) => item.key)),
    [favorites],
  );
  const unfavoritedRecipes = useMemo(
    () =>
      visibleRecipes.filter(
        (recipe) => !favoriteKeySet.has(`${recipe.type}:${recipe.id}`),
      ),
    [favoriteKeySet, visibleRecipes],
  );
  return {
    tab,
    setTab,
    filter,
    setFilter,
    pickerOpen,
    setPickerOpen,
    undoRecord,
    setUndoRecord,
    notice,
    setNotice,
    errorMessage,
    setErrorMessage,
    favorites,
    recipes,
    counts,
    visibleFavorites,
    unfavoritedRecipes,
  };
}
