import { useCallback } from "react";
import type { TFunction } from "i18next";
import type { InsertMealVariables } from "@/src/query/hooks/useInsertMeal";
import {
  createCustomRecipe,
  logCustomRecipeNow,
  updateCustomRecipe,
  type CustomRecipe,
  type RecipeCreateInput,
} from "@/src/utils/customRecipes";
import { builderExceptionError, builderOutcomeError } from "./feedback";

type LogRecipeResult =
  | { ok: true; recipe: CustomRecipe }
  | { ok: false; error: string };

interface LogActionContext {
  savedRecipe?: CustomRecipe;
  dirty: boolean;
  mealTime: string;
  validationErrorKey: string | null;
  buildInput: () => RecipeCreateInput | null;
  syncFromRecipe: (recipe: CustomRecipe) => void;
  insertMealAsync: (variables: InsertMealVariables) => Promise<unknown>;
  setBusy: (value: boolean) => void;
  setNotice: (value: string | null) => void;
  setErrorMessage: (value: string | null) => void;
  t: TFunction;
}

const needsSave = (recipe: CustomRecipe | undefined, dirty: boolean): boolean => {
  if (!recipe) return true;
  return dirty;
};

const persistForLog = async ({
  savedRecipe,
  dirty,
  buildInput,
  syncFromRecipe,
  t,
}: {
  savedRecipe?: CustomRecipe;
  dirty: boolean;
  buildInput: () => RecipeCreateInput | null;
  syncFromRecipe: (recipe: CustomRecipe) => void;
  t: TFunction;
}): Promise<LogRecipeResult> => {
  let recipeToLog = savedRecipe;
  if (needsSave(recipeToLog, dirty)) {
    const input = buildInput();
    if (!input) {
      return {
        ok: false,
        error: t("favorites.builder.errors.invalidForm"),
      };
    }
    const outcome = recipeToLog?.id
      ? await updateCustomRecipe(recipeToLog.id, input)
      : await createCustomRecipe(input);
    if (!outcome.ok) {
      return { ok: false, error: builderOutcomeError(t, outcome.error) };
    }
    recipeToLog = outcome.recipe;
    syncFromRecipe(outcome.recipe);
  }
  return { ok: true, recipe: recipeToLog! };
};

const runLogAction = async (ctx: LogActionContext): Promise<void> => {
  if (ctx.validationErrorKey) {
    ctx.setErrorMessage(ctx.t(ctx.validationErrorKey));
    return;
  }
  ctx.setBusy(true);
  ctx.setErrorMessage(null);
  ctx.setNotice(null);
  try {
    const prepared = await persistForLog({
      savedRecipe: ctx.savedRecipe,
      dirty: ctx.dirty,
      buildInput: ctx.buildInput,
      syncFromRecipe: ctx.syncFromRecipe,
      t: ctx.t,
    });
    if (!prepared.ok) {
      ctx.setErrorMessage(prepared.error);
      return;
    }
    const logOutcome = await logCustomRecipeNow({
      recipe: prepared.recipe,
      mealTime: ctx.mealTime,
      date: new Date(),
      insert: (input) => ctx.insertMealAsync(input as InsertMealVariables),
    });
    if (!logOutcome.ok) {
      ctx.setErrorMessage(builderOutcomeError(ctx.t, logOutcome.error));
      return;
    }
    ctx.setNotice(ctx.t("favorites.builder.messages.logged"));
  } catch (error) {
    ctx.setErrorMessage(
      builderExceptionError(ctx.t, error, "favorites.builder.errors.logFailed"),
    );
  } finally {
    ctx.setBusy(false);
  }
};

export function useLogRecipeAction(context: LogActionContext) {
  const {
    savedRecipe,
    dirty,
    mealTime,
    validationErrorKey,
    buildInput,
    syncFromRecipe,
    insertMealAsync,
    setBusy,
    setNotice,
    setErrorMessage,
    t,
  } = context;
  const handleLogNow = useCallback(
    () =>
      runLogAction({
        savedRecipe,
        dirty,
        mealTime,
        validationErrorKey,
        buildInput,
        syncFromRecipe,
        insertMealAsync,
        setBusy,
        setNotice,
        setErrorMessage,
        t,
      }),
    [
      buildInput,
      dirty,
      insertMealAsync,
      mealTime,
      savedRecipe,
      setBusy,
      setErrorMessage,
      setNotice,
      syncFromRecipe,
      t,
      validationErrorKey,
    ],
  );
  return { handleLogNow };
}
