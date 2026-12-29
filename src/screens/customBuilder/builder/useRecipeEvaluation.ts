import { useEffect, useState } from "react";
import {
  evaluateRecipeLive,
  type CustomRecipe,
  type LiveRecipeEvaluation,
  type RecipeType,
} from "@/src/utils/customRecipes";
import {
  buildTempRecipe,
  isEvaluationInputValid,
} from "./form";
import type { BuilderComponent } from "./types";

interface EvaluationTempRecipe {
  type: RecipeType;
  servings: number;
  volumeMl: number | undefined;
  components: ReturnType<typeof buildTempRecipe>["components"];
  componentSnapshots: ReturnType<typeof buildTempRecipe>["componentSnapshots"];
}

const evaluateRecipeSafely = async ({
  tempRecipe,
  isCancelled,
  setEvaluation,
  setEvaluating,
}: {
  tempRecipe: EvaluationTempRecipe;
  isCancelled: () => boolean;
  setEvaluation: (value: LiveRecipeEvaluation | null) => void;
  setEvaluating: (value: boolean) => void;
}): Promise<void> => {
  await Promise.resolve();
  if (isCancelled()) return;
  setEvaluating(true);
  try {
    const result = await evaluateRecipeLive(tempRecipe);
    if (!isCancelled()) setEvaluation(result);
  } catch {
    if (!isCancelled()) setEvaluation(null);
  } finally {
    if (!isCancelled()) setEvaluating(false);
  }
};

export function useRecipeEvaluation({
  recipeType,
  components,
  parsedServings,
  parsedVolume,
  invalidQuantityIndex,
  volumeInvalid,
  savedRecipe,
}: {
  recipeType: RecipeType;
  components: BuilderComponent[];
  parsedServings: number | null;
  parsedVolume: number | null;
  invalidQuantityIndex: number;
  volumeInvalid: boolean;
  savedRecipe?: CustomRecipe;
}) {
  const [evaluation, setEvaluation] = useState<LiveRecipeEvaluation | null>(
    null,
  );
  const [evaluating, setEvaluating] = useState(false);
  useEffect(() => {
    const valid = isEvaluationInputValid({
      components,
      parsedServings,
      invalidQuantityIndex,
      volumeInvalid,
    });
    let cancelled = false;
    if (!valid) {
      void Promise.resolve().then(() => {
        if (cancelled) return;
        setEvaluation(null);
        setEvaluating(false);
      });
      return () => {
        cancelled = true;
      };
    }
    const tempRecipe = buildTempRecipe({
      recipeType,
      servings: parsedServings!,
      volumeMl: parsedVolume,
      components,
      savedRecipe,
    });
    void evaluateRecipeSafely({
      tempRecipe,
      isCancelled: () => cancelled,
      setEvaluation,
      setEvaluating,
    });
    return () => {
      cancelled = true;
    };
  }, [
    components,
    invalidQuantityIndex,
    parsedServings,
    parsedVolume,
    recipeType,
    savedRecipe,
    volumeInvalid,
  ]);
  return { evaluation, evaluating };
}
