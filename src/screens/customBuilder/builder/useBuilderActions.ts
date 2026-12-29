import type { TFunction } from "i18next";
import type { InsertMealVariables } from "@/src/query/hooks/useInsertMeal";
import type { useBuilderEditor } from "./useBuilderEditor";
import { useDeleteRecipeAction } from "./useDeleteRecipeAction";
import { useLogRecipeAction } from "./useLogRecipeAction";
import { useSaveRecipeAction } from "./useSaveRecipeAction";
import { useSyncRecipeAction } from "./useSyncRecipeAction";

export function useBuilderActions({
  editor,
  insertMealAsync,
  t,
}: {
  editor: ReturnType<typeof useBuilderEditor>;
  insertMealAsync: (variables: InsertMealVariables) => Promise<unknown>;
  t: TFunction;
}) {
  const { form, evaluation, validationErrorKey, buildInput } = editor;
  const shared = {
    savedRecipe: form.savedRecipe,
    syncFromRecipe: form.syncFromRecipe,
    setBusy: form.setBusy,
    setNotice: form.setNotice,
    setErrorMessage: form.setErrorMessage,
    t,
  };
  const { handleSave } = useSaveRecipeAction({
    ...shared,
    buildInput,
    evaluation,
    validationErrorKey,
  });
  const { handleSync } = useSyncRecipeAction(shared);
  const { handleLogNow } = useLogRecipeAction({
    ...shared,
    dirty: form.dirty,
    mealTime: form.mealTime,
    buildInput,
    insertMealAsync,
    validationErrorKey,
  });
  const { handleDelete } = useDeleteRecipeAction({
    savedRecipe: form.savedRecipe,
    t,
  });
  return { handleSave, handleSync, handleLogNow, handleDelete };
}
