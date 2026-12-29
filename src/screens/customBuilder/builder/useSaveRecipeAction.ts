import { useCallback } from "react";
import type { TFunction } from "i18next";
import {
  createCustomRecipe,
  updateCustomRecipe,
  type CustomRecipe,
  type LiveRecipeEvaluation,
  type RecipeCreateInput,
} from "@/src/utils/customRecipes";
import { builderExceptionError, builderOutcomeError } from "./feedback";

interface SaveInputResolution {
  input?: RecipeCreateInput;
  error?: string;
}

const resolveSaveInput = ({
  input,
  evaluation,
  validationErrorKey,
  t,
}: {
  input: RecipeCreateInput | null;
  evaluation: LiveRecipeEvaluation | null;
  validationErrorKey: string | null;
  t: TFunction;
}): SaveInputResolution => {
  if (!input) {
    if (!validationErrorKey) return {};
    return { error: t(validationErrorKey) };
  }
  if (evaluation?.hasMissing) {
    return { error: t("favorites.builder.errors.missingMacros") };
  }
  return { input };
};

const persistSavedRecipe = async (
  savedRecipe: CustomRecipe | undefined,
  input: RecipeCreateInput,
) => {
  if (savedRecipe?.id) return updateCustomRecipe(savedRecipe.id, input);
  return createCustomRecipe(input);
};

const runSaveAction = async ({
  buildInput,
  evaluation,
  savedRecipe,
  validationErrorKey,
  syncFromRecipe,
  setBusy,
  setNotice,
  setErrorMessage,
  t,
}: {
  buildInput: () => RecipeCreateInput | null;
  evaluation: LiveRecipeEvaluation | null;
  savedRecipe?: CustomRecipe;
  validationErrorKey: string | null;
  syncFromRecipe: (recipe: CustomRecipe) => void;
  setBusy: (value: boolean) => void;
  setNotice: (value: string | null) => void;
  setErrorMessage: (value: string | null) => void;
  t: TFunction;
}): Promise<CustomRecipe | null> => {
  const resolved = resolveSaveInput({
    input: buildInput(),
    evaluation,
    validationErrorKey,
    t,
  });
  if (!resolved.input) {
    if (resolved.error) setErrorMessage(resolved.error);
    return null;
  }
  setBusy(true);
  setErrorMessage(null);
  setNotice(null);
  try {
    const outcome = await persistSavedRecipe(savedRecipe, resolved.input);
    if (!outcome.ok) {
      setErrorMessage(builderOutcomeError(t, outcome.error));
      return null;
    }
    syncFromRecipe(outcome.recipe);
    setNotice(t("favorites.builder.messages.saved"));
    return outcome.recipe;
  } catch (error) {
    setErrorMessage(
      builderExceptionError(t, error, "favorites.builder.errors.writeFailed"),
    );
    return null;
  } finally {
    setBusy(false);
  }
};

export function useSaveRecipeAction(context: {
  buildInput: () => RecipeCreateInput | null;
  evaluation: LiveRecipeEvaluation | null;
  savedRecipe?: CustomRecipe;
  validationErrorKey: string | null;
  syncFromRecipe: (recipe: CustomRecipe) => void;
  setBusy: (value: boolean) => void;
  setNotice: (value: string | null) => void;
  setErrorMessage: (value: string | null) => void;
  t: TFunction;
}) {
  const {
    buildInput,
    evaluation,
    savedRecipe,
    validationErrorKey,
    syncFromRecipe,
    setBusy,
    setNotice,
    setErrorMessage,
    t,
  } = context;
  const handleSave = useCallback(
    () =>
      runSaveAction({
        buildInput,
        evaluation,
        savedRecipe,
        validationErrorKey,
        syncFromRecipe,
        setBusy,
        setNotice,
        setErrorMessage,
        t,
      }),
    [
      buildInput,
      evaluation,
      savedRecipe,
      setBusy,
      setErrorMessage,
      setNotice,
      syncFromRecipe,
      t,
      validationErrorKey,
    ],
  );
  return { handleSave };
}
