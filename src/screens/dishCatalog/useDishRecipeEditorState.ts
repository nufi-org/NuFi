import { useCallback, useEffect, useMemo, useState } from "react";
import type { LocalFoodDetails } from "@/src/mocks/foodCatalog";
import {
  DishRecipeNutritionCalculator,
  getDishRecipeIngredientId,
  getDishRecipeIngredientLibrary,
  type DishRecipe,
  type DishRecipeComponent,
  type DishRecipeIngredientLibraryItem,
  type PreparationState,
} from "@/src/utils/dishCatalog/recipeNutrition";
import { getUsdaFoodDetails } from "@/src/utils/usda/usdaSearchAndHydration";
import {
  getNestedRecipeFdcIds,
  removeDishRecipeComponentAtPath,
  updateDishRecipeComponentAtPath,
  updateDishRecipeShares,
} from "./dishRecipeEditorComposition";

interface EditorIngredientsState {
  components: DishRecipeComponent[];
  previousComponents: DishRecipeComponent[] | null;
}

const useDishRecipeEditorState = (recipe: DishRecipe | undefined) => {
  const [ingredientState, setIngredientState] =
    useState<EditorIngredientsState>({
      components: recipe?.components ?? [],
      previousComponents: null,
    });
  const { components, previousComponents } = ingredientState;
  const [foodsByFdcId, setFoodsByFdcId] = useState<
    ReadonlyMap<number, LocalFoodDetails | null>
  >(new Map());
  const [loading, setLoading] = useState(Boolean(recipe));
  const [loadFailed, setLoadFailed] = useState(false);
  const [editFailed, setEditFailed] = useState(false);
  const [addFailed, setAddFailed] = useState(false);
  const calculator = useMemo(() => new DishRecipeNutritionCalculator(), []);
  const [nextInstanceId, setNextInstanceId] = useState(1);
  const ingredientLibrary = useMemo(
    () => getDishRecipeIngredientLibrary(),
    [],
  );

  useEffect(() => {
    if (!recipe) return;
    let active = true;
    const fdcIds = getNestedRecipeFdcIds(recipe);
    void Promise.all(
      fdcIds.map(async (fdcId) => [
        fdcId,
        await getUsdaFoodDetails(`usda-${fdcId}`),
      ] as const),
    )
      .then((entries) => {
        if (active) setFoodsByFdcId(new Map(entries));
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [recipe]);

  const changeGrams = useCallback((ingredientId: string, grams: number) => {
    setIngredientState((current) => ({
      previousComponents: current.components,
      components: updateDishRecipeComponentAtPath(
        current.components,
        ingredientId,
        (component) => ({ ...component, batchGrams: grams }),
      ),
    }));
    setEditFailed(false);
  }, []);

  const changePreparation = useCallback(
    (ingredientId: string, preparationState: PreparationState) => {
      setIngredientState((current) => ({
        previousComponents: current.components,
        components: updateDishRecipeComponentAtPath(
          current.components,
          ingredientId,
          (component) => ({ ...component, preparationState }),
        ),
      }));
    },
    [],
  );

  const removeIngredient = useCallback((ingredientId: string) => {
    setIngredientState((current) => ({
      previousComponents: current.components,
      components: removeDishRecipeComponentAtPath(
        current.components,
        ingredientId,
      ),
    }));
  }, []);

  const addIngredient = useCallback(
    async (ingredient: DishRecipeIngredientLibraryItem): Promise<boolean> => {
      try {
        let food = foodsByFdcId.get(ingredient.fdcId) ?? null;
        if (!food?.rawNutrientValues) {
          food = await getUsdaFoodDetails(`usda-${ingredient.fdcId}`);
          if (!food?.rawNutrientValues) {
            throw new Error(`Missing local nutrient map for ${ingredient.fdcId}`);
          }
          setFoodsByFdcId((current) =>
            new Map(current).set(ingredient.fdcId, food),
          );
        }
        const nextComponent: DishRecipeComponent = {
          ...ingredient,
          instanceId: `added-${ingredient.fdcId}-${nextInstanceId}`,
          batchGrams: 0,
          sharePct: 0,
        };
        setIngredientState((current) => ({
          previousComponents: current.components,
          components: updateDishRecipeShares([
            ...current.components,
            nextComponent,
          ]),
        }));
        setNextInstanceId((current) => current + 1);
        setAddFailed(false);
        return true;
      } catch {
        setAddFailed(true);
        return false;
      }
    },
    [foodsByFdcId, nextInstanceId],
  );

  const reset = useCallback(() => {
    if (recipe) {
      setIngredientState((current) => ({
        previousComponents: current.components,
        components: recipe.components,
      }));
    }
    setEditFailed(false);
    setAddFailed(false);
  }, [recipe]);

  const previousNutrition = useMemo(
    () =>
      recipe && previousComponents
        ? calculator.calculate(
            previousComponents,
            recipe.components,
            foodsByFdcId,
            undefined,
            undefined,
            {
              rootNodeId: recipe.canonicalKey,
              servingGrams: recipe.defaultServingGrams,
              cookedYieldFactor: recipe.yieldFactorEdible,
            },
          )
        : null,
    [calculator, foodsByFdcId, previousComponents, recipe],
  );
  const previousTotals = useMemo(
    () =>
      previousNutrition
        ? new Map(
            previousNutrition.nutrients.map(({ id, totals }) => [id, totals]),
          )
        : undefined,
    [previousNutrition],
  );
  const previousSubtotals = useMemo(
    () =>
      previousNutrition
        ? new Map(
            previousNutrition.nutrients.map(({ id, measuredSubtotal }) => [
              id,
              measuredSubtotal,
            ]),
          )
        : undefined,
    [previousNutrition],
  );
  const nutrition = useMemo(
    () =>
      recipe
        ? calculator.calculate(
            components,
            recipe.components,
            foodsByFdcId,
            previousTotals,
            previousSubtotals,
            {
              rootNodeId: recipe.canonicalKey,
              servingGrams: recipe.defaultServingGrams,
              cookedYieldFactor: recipe.yieldFactorEdible,
            },
          )
        : null,
    [
      calculator,
      components,
      foodsByFdcId,
      previousSubtotals,
      previousTotals,
      recipe,
    ],
  );

  return {
    addFailed,
    addIngredient,
    changeGrams,
    changePreparation,
    components,
    editFailed,
    ingredientLibrary,
    loadFailed,
    loading,
    nutrition,
    onInvalid: () => setEditFailed(true),
    removeIngredient,
    reset,
  };
};

export default useDishRecipeEditorState;
