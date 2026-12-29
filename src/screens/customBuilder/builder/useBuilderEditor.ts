import { useCallback } from "react";
import type {
  CustomRecipe,
  RecipeCreateInput,
  RecipeType,
} from "@/src/utils/customRecipes";
import { buildRecipeInput, deriveBuilderValidation } from "./form";
import { useBuilderForm } from "./useBuilderForm";
import { useFieldChangeHandlers } from "./useFieldChangeHandlers";
import { useRecipeEvaluation } from "./useRecipeEvaluation";

export function useBuilderEditor(
  initialRecipe: CustomRecipe | undefined,
  recipeType: RecipeType,
) {
  const form = useBuilderForm(initialRecipe, recipeType);
  const base = deriveBuilderValidation({
    name: form.name,
    components: form.components,
    servingsText: form.servingsText,
    volumeText: form.volumeText,
    evaluation: null,
  });
  const { evaluation, evaluating } = useRecipeEvaluation({
    recipeType,
    components: form.components,
    parsedServings: base.parsedServings,
    parsedVolume: base.parsedVolume,
    invalidQuantityIndex: base.invalidQuantityIndex,
    volumeInvalid: base.volumeInvalid,
    savedRecipe: form.savedRecipe,
  });
  const validationErrorKey = deriveBuilderValidation({
    name: form.name,
    components: form.components,
    servingsText: form.servingsText,
    volumeText: form.volumeText,
    evaluation,
  }).validationErrorKey;
  const buildInput = useCallback(
    (): RecipeCreateInput | null =>
      buildRecipeInput({
        name: form.name,
        recipeType,
        components: form.components,
        parsedServings: base.parsedServings,
        parsedVolume: base.parsedVolume,
        invalidQuantityIndex: base.invalidQuantityIndex,
        volumeInvalid: base.volumeInvalid,
      }),
    [
      base.invalidQuantityIndex,
      base.parsedServings,
      base.parsedVolume,
      base.volumeInvalid,
      form.components,
      form.name,
      recipeType,
    ],
  );
  const fieldHandlers = useFieldChangeHandlers({
    setName: form.setName,
    setServingsText: form.setServingsText,
    setVolumeText: form.setVolumeText,
    touch: form.touch,
  });
  return {
    form,
    evaluation,
    evaluating,
    validationErrorKey,
    buildInput,
    ...fieldHandlers,
  };
}
