import { useCallback } from "react";
import type { TFunction } from "i18next";
import {
  syncCustomRecipeWithLive,
  type CustomRecipe,
} from "@/src/utils/customRecipes";
import { builderExceptionError, builderOutcomeError } from "./feedback";

export function useSyncRecipeAction({
  savedRecipe,
  syncFromRecipe,
  setBusy,
  setNotice,
  setErrorMessage,
  t,
}: {
  savedRecipe?: CustomRecipe;
  syncFromRecipe: (recipe: CustomRecipe) => void;
  setBusy: (value: boolean) => void;
  setNotice: (value: string | null) => void;
  setErrorMessage: (value: string | null) => void;
  t: TFunction;
}) {
  const handleSync = useCallback(async () => {
    if (!savedRecipe?.id) return;
    setBusy(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const outcome = await syncCustomRecipeWithLive(savedRecipe.id);
      if (!outcome.ok) {
        setErrorMessage(builderOutcomeError(t, outcome.error));
        return;
      }
      syncFromRecipe(outcome.recipe);
      setNotice(t("favorites.builder.messages.synced"));
    } catch (error) {
      setErrorMessage(
        builderExceptionError(t, error, "favorites.builder.errors.syncFailed"),
      );
    } finally {
      setBusy(false);
    }
  }, [
    savedRecipe,
    setBusy,
    setErrorMessage,
    setNotice,
    syncFromRecipe,
    t,
  ]);
  return { handleSync };
}
