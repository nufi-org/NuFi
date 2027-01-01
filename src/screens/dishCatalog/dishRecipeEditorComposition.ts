import {
  getDishRecipeComponentPath,
  type DishRecipe,
  type DishRecipeComponent,
} from "@/src/utils/dishCatalog/recipeNutrition";

export const updateDishRecipeShares = (
  components: readonly DishRecipeComponent[],
): DishRecipeComponent[] => {
  const totalGrams = components.reduce(
    (total, component) => total + component.batchGrams,
    0,
  );
  return components.map((component) => ({
    ...component,
    sharePct:
      totalGrams > 0 ? (component.batchGrams / totalGrams) * 100 : 0,
  }));
};

export const updateDishRecipeComponentAtPath = (
  components: readonly DishRecipeComponent[],
  targetPath: string,
  update: (component: DishRecipeComponent) => DishRecipeComponent,
  parentPath = "",
): DishRecipeComponent[] => {
  let changed = false;
  const next = components.map((component, index) => {
    const componentPath = getDishRecipeComponentPath(
      component,
      parentPath,
      index,
    );
    if (componentPath === targetPath) {
      changed = true;
      return update(component);
    }
    if (!component.subDish) return component;
    const childComponents = updateDishRecipeComponentAtPath(
      component.subDish.components,
      targetPath,
      update,
      componentPath,
    );
    if (childComponents === component.subDish.components) return component;
    changed = true;
    const subDishComponents = updateDishRecipeShares(childComponents);
    return {
      ...component,
      subDish: {
        ...component.subDish,
        components: subDishComponents,
        inputBatchGrams: subDishComponents.reduce(
          (sum, child) => sum + child.batchGrams,
          0,
        ),
      },
    };
  });
  return changed ? updateDishRecipeShares(next) : (components as DishRecipeComponent[]);
};

export const removeDishRecipeComponentAtPath = (
  components: readonly DishRecipeComponent[],
  targetPath: string,
  parentPath = "",
): DishRecipeComponent[] => {
  let changed = false;
  const next: DishRecipeComponent[] = [];
  for (const [index, component] of components.entries()) {
    const componentPath = getDishRecipeComponentPath(
      component,
      parentPath,
      index,
    );
    if (componentPath === targetPath) {
      changed = true;
      continue;
    }
    if (!component.subDish) {
      next.push(component);
      continue;
    }
    const childComponents = removeDishRecipeComponentAtPath(
      component.subDish.components,
      targetPath,
      componentPath,
    );
    if (childComponents === component.subDish.components) {
      next.push(component);
      continue;
    }
    changed = true;
    const subDishComponents = updateDishRecipeShares(childComponents);
    next.push({
      ...component,
      subDish: {
        ...component.subDish,
        components: subDishComponents,
        inputBatchGrams: subDishComponents.reduce(
          (sum, child) => sum + child.batchGrams,
          0,
        ),
      },
    });
  }
  return changed ? updateDishRecipeShares(next) : (components as DishRecipeComponent[]);
};

export const getNestedRecipeFdcIds = (recipe: DishRecipe): number[] => {
  const ids = new Set<number>();
  const visited = new Set<string>();
  const visit = (current: DishRecipe, depth: number) => {
    if (depth > 32 || visited.has(current.canonicalKey)) return;
    visited.add(current.canonicalKey);
    for (const component of current.components) {
      if (component.fdcId !== null) ids.add(component.fdcId);
      if (component.subDish) visit(component.subDish, depth + 1);
    }
  };
  visit(recipe, 0);
  return [...ids];
};
