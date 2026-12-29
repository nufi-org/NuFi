import { useCallback, useState } from "react";
import type {
  CustomRecipe,
  RecipeType,
} from "@/src/utils/customRecipes";
import { mapRecipeComponents } from "./form";
import type { BuilderComponent } from "./types";

export function useBuilderFields(
  initialRecipe: CustomRecipe | undefined,
  recipeType: RecipeType,
) {
  const [savedRecipe, setSavedRecipe] = useState<CustomRecipe | undefined>(
    initialRecipe,
  );
  const [name, setName] = useState(initialRecipe?.name ?? "");
  const [servingsText, setServingsText] = useState(
    String(initialRecipe?.servings ?? 1),
  );
  const [volumeText, setVolumeText] = useState(
    initialRecipe?.volumeMl !== undefined ? String(initialRecipe.volumeMl) : "",
  );
  const [components, setComponents] = useState<BuilderComponent[]>(() =>
    mapRecipeComponents(initialRecipe),
  );
  const [mealTime, setMealTime] = useState<string>(
    recipeType === "drink" ? "drink" : "breakfast",
  );
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const syncFromRecipe = useCallback((recipe: CustomRecipe) => {
    setSavedRecipe(recipe);
    setName(recipe.name);
    setServingsText(String(recipe.servings));
    setVolumeText(
      recipe.volumeMl !== undefined ? String(recipe.volumeMl) : "",
    );
    setComponents(mapRecipeComponents(recipe));
    setDirty(false);
  }, []);
  const touch = useCallback(() => {
    setDirty(true);
    setNotice(null);
  }, []);
  return {
    savedRecipe,
    name,
    setName,
    servingsText,
    setServingsText,
    volumeText,
    setVolumeText,
    components,
    setComponents,
    mealTime,
    setMealTime,
    busy,
    setBusy,
    dirty,
    setDirty,
    notice,
    setNotice,
    errorMessage,
    setErrorMessage,
    syncFromRecipe,
    touch,
  };
}
