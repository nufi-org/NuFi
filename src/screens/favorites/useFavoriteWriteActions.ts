import { addFavorite, favoriteInputFromFood } from "@/src/utils/favorites";
import {
  duplicateCustomRecipe,
  type CustomRecipe,
} from "@/src/utils/customRecipes";
import type { CatalogPickerFood } from "@/src/components/CatalogPickerModal";
import type { FavoriteItemType } from "@/src/utils/favorites";
import type { TFunction } from "i18next";

export function useFavoriteWriteActions({
  tab,
  t,
  displayName,
  setErrorMessage,
  setNotice,
  setPickerOpen,
}: {
  tab: FavoriteItemType;
  t: TFunction;
  displayName: (item: {
    name?: string;
    name_en?: string;
    name_ar?: string;
    id?: string;
  }) => string;
  setErrorMessage: (value: string | null) => void;
  setNotice: (value: string | null) => void;
  setPickerOpen: (value: boolean) => void;
}) {
  const handlePick = (food: CatalogPickerFood) => {
    const outcome = addFavorite(tab, favoriteInputFromFood(food));
    if (!outcome.ok) {
      setErrorMessage(outcome.error ?? "favorites_write_failed");
      return;
    }
    setErrorMessage(null);
    setNotice(t("favorites.messages.added", { name: displayName(food) }));
    setPickerOpen(false);
  };
  const handleDuplicate = (recipe: CustomRecipe) => {
    const outcome = duplicateCustomRecipe(
      recipe.id,
      t("favorites.actions.copyName", { name: recipe.name }),
    );
    if (!outcome.ok) {
      setErrorMessage(outcome.error);
      return;
    }
    setErrorMessage(null);
    setNotice(t("favorites.messages.duplicated", { name: recipe.name }));
  };
  return { handlePick, handleDuplicate };
}
