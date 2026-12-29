import { useCallback } from "react";
import type {
  CustomRecipe,
  RecipeType,
} from "@/src/utils/customRecipes";
import { useBuilderFields } from "./useBuilderFields";
import type { BuilderComponent } from "./types";

export function useBuilderForm(
  initialRecipe: CustomRecipe | undefined,
  recipeType: RecipeType,
) {
  const fields = useBuilderFields(initialRecipe, recipeType);
  const { setComponents, touch } = fields;
  const updateComponent = useCallback(
    (key: string, patch: Partial<BuilderComponent>) => {
      setComponents((prev) =>
        prev.map((component) =>
          component.key === key ? { ...component, ...patch } : component,
        ),
      );
      touch();
    },
    [setComponents, touch],
  );
  const removeComponent = useCallback(
    (key: string) => {
      setComponents((prev) =>
        prev.filter((component) => component.key !== key),
      );
      touch();
    },
    [setComponents, touch],
  );
  return { ...fields, updateComponent, removeComponent };
}
