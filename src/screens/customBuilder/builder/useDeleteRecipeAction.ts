import { useCallback } from "react";
import type { TFunction } from "i18next";
import { router } from "expo-router";
import { Alert } from "react-native";
import {
  deleteCustomRecipe,
  type CustomRecipe,
} from "@/src/utils/customRecipes";
import { removeFavorite } from "@/src/utils/favorites";

export function useDeleteRecipeAction({
  savedRecipe,
  t,
}: {
  savedRecipe?: CustomRecipe;
  t: TFunction;
}) {
  const handleDelete = useCallback(() => {
    if (!savedRecipe?.id) return;
    Alert.alert(
      t("favorites.builder.deleteConfirmTitle"),
      t("favorites.builder.deleteConfirmBody", { name: savedRecipe.name }),
      [
        { text: t("favorites.builder.actions.cancel"), style: "cancel" },
        {
          text: t("favorites.builder.actions.delete"),
          style: "destructive",
          onPress: () => {
            deleteCustomRecipe(savedRecipe.id);
            removeFavorite(savedRecipe.type, savedRecipe.id);
            router.back();
          },
        },
      ],
    );
  }, [savedRecipe, t]);
  return { handleDelete };
}
