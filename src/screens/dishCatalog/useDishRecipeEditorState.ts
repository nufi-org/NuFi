import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { LocalFoodDetails } from "@/src/mocks/foodCatalog";
import {
  DishRecipeNutritionCalculator,
  getDishRecipeIngredientLibrary,
  type DishRecipe,
  type DishRecipeComponent,
  type DishRecipeIngredientLibraryItem,
  type DishRecipeNutrition,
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

type FoodsMap = ReadonlyMap<number, LocalFoodDetails | null>;
type FoodsState = Dispatch<SetStateAction<FoodsMap>>;

interface RecipeFoodsState {
  foodsByFdcId: FoodsMap;
  setFoodsByFdcId: FoodsState;
  loading: boolean;
  loadFailed: boolean;
}

interface IngredientMutationsInput {
  recipe: DishRecipe | undefined;
  foodsByFdcId: FoodsMap;
  setFoodsByFdcId: FoodsState;
  setIngredientState: Dispatch<SetStateAction<EditorIngredientsState>>;
  nextInstanceId: number;
  setNextInstanceId: Dispatch<SetStateAction<number>>;
}

interface RecipeNutritionInput {
  recipe: DishRecipe | undefined;
  components: readonly DishRecipeComponent[];
  previousComponents: readonly DishRecipeComponent[] | null;
  foodsByFdcId: FoodsMap;
}

const useRecipeFoods = (recipe: DishRecipe | undefined): RecipeFoodsState => {
  const [foodsByFdcId, setFoodsByFdcId] = useState<FoodsMap>(new Map());
  const [loading, setLoading] = useState(Boolean(recipe));
  const [loadFailed, setLoadFailed] = useState(false);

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

  return { foodsByFdcId, setFoodsByFdcId, loading, loadFailed };
};

const useIngredientEdits = (
  setIngredientState: Dispatch<SetStateAction<EditorIngredientsState>>,
) => {
  const [editFailed, setEditFailed] = useState(false);

  const updateComponent = useCallback(
    (
      ingredientId: string,
      update: (component: DishRecipeComponent) => DishRecipeComponent,
    ) => {
      setIngredientState((current) => ({
        previousComponents: current.components,
        components: updateDishRecipeComponentAtPath(
          current.components,
          ingredientId,
          update,
        ),
      }));
    },
    [setIngredientState],
  );

  const changeGrams = useCallback(
    (ingredientId: string, grams: number) => {
      updateComponent(ingredientId, (component) => ({
        ...component,
        batchGrams: grams,
      }));
      setEditFailed(false);
    },
    [updateComponent],
  );

  const changePreparation = useCallback(
    (ingredientId: string, preparationState: PreparationState) => {
      updateComponent(ingredientId, (component) => ({
        ...component,
        preparationState,
      }));
    },
    [updateComponent],
  );

  const removeIngredient = useCallback(
    (ingredientId: string) => {
      setIngredientState((current) => ({
        previousComponents: current.components,
        components: removeDishRecipeComponentAtPath(
          current.components,
          ingredientId,
        ),
      }));
    },
    [setIngredientState],
  );

  return {
    editFailed,
    setEditFailed,
    changeGrams,
    changePreparation,
    removeIngredient,
  };
};

const useAddIngredient = ({
  foodsByFdcId,
  setFoodsByFdcId,
  setIngredientState,
  nextInstanceId,
  setNextInstanceId,
}: Omit<IngredientMutationsInput, "recipe">) => {
  const [addFailed, setAddFailed] = useState(false);

  const addIngredient = useCallback(
    async (ingredient: DishRecipeIngredientLibraryItem): Promise<boolean> => {
      try {
        let food = foodsByFdcId.get(ingredient.fdcId) ?? null;
        if (!food?.rawNutrientValues) {
          food = await getUsdaFoodDetails(`usda-${ingredient.fdcId}`);
          if (!food?.rawNutrientValues) {
            throw new Error(
              `Missing local nutrient map for ${ingredient.fdcId}`,
            );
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
    [
      foodsByFdcId,
      nextInstanceId,
      setFoodsByFdcId,
      setIngredientState,
      setNextInstanceId,
    ],
  );

  return { addFailed, setAddFailed, addIngredient };
};

const buildPreviousMaps = (nutrition: DishRecipeNutrition | null) => {
  if (!nutrition) return { totals: undefined, subtotals: undefined };
  return {
    totals: new Map(
      nutrition.nutrients.map(({ id, totals }) => [id, totals]),
    ),
    subtotals: new Map(
      nutrition.nutrients.map(({ id, measuredSubtotal }) => [
        id,
        measuredSubtotal,
      ]),
    ),
  };
};

const useRecipeNutrition = ({
  recipe,
  components,
  previousComponents,
  foodsByFdcId,
}: RecipeNutritionInput) => {
  const calculator = useMemo(() => new DishRecipeNutritionCalculator(), []);
  const output = useMemo(
    () =>
      recipe
        ? {
            rootNodeId: recipe.canonicalKey,
            servingGrams: recipe.defaultServingGrams,
            cookedYieldFactor: recipe.yieldFactorEdible,
          }
        : null,
    [recipe],
  );
  const previousNutrition = useMemo(
    () =>
      recipe && previousComponents && output
        ? calculator.calculate(
            previousComponents,
            recipe.components,
            foodsByFdcId,
            { output },
          )
        : null,
    [calculator, foodsByFdcId, previousComponents, output, recipe],
  );
  const previousMaps = useMemo(
    () => buildPreviousMaps(previousNutrition),
    [previousNutrition],
  );
  const nutrition = useMemo(
    () =>
      recipe && output
        ? calculator.calculate(components, recipe.components, foodsByFdcId, {
            previousTotals: previousMaps.totals,
            previousSubtotals: previousMaps.subtotals,
            output,
          })
        : null,
    [calculator, components, foodsByFdcId, output, previousMaps, recipe],
  );
  return nutrition;
};

const useDishRecipeEditorState = (recipe: DishRecipe | undefined) => {
  const [ingredientState, setIngredientState] =
    useState<EditorIngredientsState>({
      components: recipe?.components ?? [],
      previousComponents: null,
    });
  const { components, previousComponents } = ingredientState;
  const { foodsByFdcId, setFoodsByFdcId, loading, loadFailed } =
    useRecipeFoods(recipe);
  const [nextInstanceId, setNextInstanceId] = useState(1);
  const ingredientLibrary = useMemo(() => getDishRecipeIngredientLibrary(), []);
  const edits = useIngredientEdits(setIngredientState);
  const addition = useAddIngredient({
    foodsByFdcId,
    setFoodsByFdcId,
    setIngredientState,
    nextInstanceId,
    setNextInstanceId,
  });
  const nutrition = useRecipeNutrition({
    recipe,
    components,
    previousComponents,
    foodsByFdcId,
  });
  const reset = useCallback(() => {
    if (recipe) {
      setIngredientState((current) => ({
        previousComponents: current.components,
        components: recipe.components,
      }));
    }
    edits.setEditFailed(false);
    addition.setAddFailed(false);
  }, [addition, edits, recipe, setIngredientState]);

  return {
    addFailed: addition.addFailed,
    addIngredient: addition.addIngredient,
    changeGrams: edits.changeGrams,
    changePreparation: edits.changePreparation,
    components,
    editFailed: edits.editFailed,
    ingredientLibrary,
    loadFailed,
    loading,
    nutrition,
    onInvalid: () => edits.setEditFailed(true),
    removeIngredient: edits.removeIngredient,
    reset,
  };
};

export default useDishRecipeEditorState;
