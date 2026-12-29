import Storage from "@/src/storage";
import { addFavorite, readFavorites, resetFavoritesMemoryState } from "@/src/utils/favorites";
import {
  CUSTOM_RECIPES_STORAGE_KEY,
  createCustomRecipe,
  deleteCustomRecipe,
  duplicateCustomRecipe,
  evaluateRecipeLive,
  getCustomRecipeById,
  logCustomRecipeNow,
  readCustomRecipes,
  resetCustomRecipesMemoryState,
  syncCustomRecipeWithLive,
  updateCustomRecipe,
  type ResolvedRecipeFood,
  type RecipeFoodResolver,
} from "../index";

const mockStorageData = new Map<string, string>();
const mockFailSetKeys = new Set<string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error("storage write failed");
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("@/src/mocks/foodCatalog", () => ({
  findFood: () => undefined,
}));

jest.mock("@/src/utils/usda/usdaAssetAndChunkLoader", () => ({
  getCachedUsdaSearchEntry: () => undefined,
}));

jest.mock("@/src/utils/usda/usdaSearchAndHydration", () => ({
  getUsdaFoodDetails: jest.fn().mockResolvedValue(null),
}));

const makeFood = (
  foodId: string,
  overrides: Partial<ResolvedRecipeFood> = {},
): ResolvedRecipeFood => ({
  foodId,
  name: foodId,
  name_en: foodId,
  name_ar: foodId,
  energy: 100,
  protein: 10,
  carbohydrate: 20,
  fat: 5,
  ...overrides,
});

const createResolver = (
  foods: Record<string, ResolvedRecipeFood | null>,
): RecipeFoodResolver => (foodId) => foods[foodId] ?? null;

const createRecipeOrThrow = async (
  draft: Parameters<typeof createCustomRecipe>[0],
  options: Parameters<typeof createCustomRecipe>[1],
) => {
  const outcome = await createCustomRecipe(draft, options);
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) throw new Error("recipe creation failed");
  return outcome.recipe;
};

const createChickenAndRiceMeal = () =>
  createRecipeOrThrow(
    {
      type: "food",
      name: "Chicken & rice",
      servings: 2,
      components: [
        { foodId: "chicken", quantity: 150 },
        { foodId: "rice", quantity: 200 },
      ],
    },
    {
      resolver: createResolver({
        chicken: makeFood("chicken", {
          energy: 200,
          protein: 30,
          carbohydrate: 0,
          fat: 8,
        }),
        rice: makeFood("rice", {
          energy: 130,
          protein: 2.5,
          carbohydrate: 28,
          fat: 0.3,
        }),
      }),
      now: 1000,
    },
  );

const createShakeDrink = () =>
  createRecipeOrThrow(
    {
      type: "drink",
      name: "Shake",
      servings: 2,
      volumeMl: 500,
      components: [
        { foodId: "milk", quantity: 200, unit: "ml" },
        { foodId: "banana", quantity: 100 },
      ],
    },
    {
      resolver: createResolver({
        milk: makeFood("milk", { energy: 50, protein: 3, carbohydrate: 5, fat: 2 }),
        banana: makeFood("banana", { energy: 90, protein: 1, carbohydrate: 20, fat: 0 }),
      }),
      now: 2000,
    },
  );

const createAutoVolumeDrink = () =>
  createRecipeOrThrow(
    {
      type: "drink",
      name: "Auto volume",
      components: [{ foodId: "milk", quantity: 250, unit: "ml" }],
    },
    {
      resolver: createResolver({
        milk: makeFood("milk", { energy: 50, protein: 3, carbohydrate: 5, fat: 2 }),
      }),
      now: 3000,
    },
  );

const createOatBowl = (resolver: RecipeFoodResolver) =>
  createRecipeOrThrow(
    {
      type: "food",
      name: "Oat bowl",
      servings: 1,
      components: [{ foodId: "oats", quantity: 100 }],
    },
    { resolver, now: 1000 },
  );

describe("custom recipes domain", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    resetFavoritesMemoryState();
    resetCustomRecipesMemoryState();
  });

  it("computes totals, servings, and drink volume normalization from catalog components", async () => {
    const meal = await createChickenAndRiceMeal();
    expect(meal.macroSnapshot).toMatchObject({
      totals: { energy: 560, protein: 50, carbohydrate: 56, fat: 12.6 },
      perServing: { energy: 280, protein: 25, carbohydrate: 28, fat: 6.3 },
      servings: 2,
      totalVolumeMl: 0,
      perServingVolumeMl: 0,
      per100ml: null,
    });
    const drink = await createShakeDrink();
    expect(drink.macroSnapshot).toMatchObject({
      totals: { energy: 190, protein: 7, carbohydrate: 30, fat: 4 },
      perServing: { energy: 95, protein: 3.5, carbohydrate: 15, fat: 2 },
      per100ml: { energy: 38, protein: 1.4, carbohydrate: 6, fat: 0.8 },
      servings: 2,
      totalVolumeMl: 500,
      perServingVolumeMl: 250,
    });
    const autoVolumeDrink = await createAutoVolumeDrink();
    expect(autoVolumeDrink.macroSnapshot).toMatchObject({
      servings: 1,
      totalVolumeMl: 250,
      perServingVolumeMl: 250,
      per100ml: { energy: 50, protein: 3, carbohydrate: 5, fat: 2 },
    });
  });

  it("blocks zero, negative, and NaN quantities and records explicit partial failures", async () => {
    const resolver = createResolver({ apple: makeFood("apple") });
    for (const quantity of [0, -20, Number.NaN, Number.POSITIVE_INFINITY]) {
      const outcome = await createCustomRecipe(
        {
          type: "food",
          name: "Bad",
          components: [{ foodId: "apple", quantity }],
        },
        { resolver },
      );
      expect(outcome).toMatchObject({ ok: false, error: "invalid_quantity" });
    }
    expect(readCustomRecipes().recipes).toEqual([]);

    mockFailSetKeys.add("CUSTOM_RECIPES");
    const failed = await createCustomRecipe(
      {
        type: "food",
        name: "Write fail",
        components: [{ foodId: "apple", quantity: 100 }],
      },
      { resolver },
    );
    expect(failed).toMatchObject({ ok: false, failed: 1 });
    expect(failed.ok ? 0 : failed.failed).toBeGreaterThan(0);
  });

  it("flags missing macros and changed catalog components instead of silently zeroing", async () => {
    let resolver = createResolver({
      oats: makeFood("oats", { energy: 380, protein: 13, carbohydrate: 67, fat: 7 }),
    });
    const created = await createCustomRecipe(
      {
        type: "food",
        name: "Oats",
        components: [{ foodId: "oats", quantity: 50 }],
      },
      { resolver, now: 1000 },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const missing = await evaluateRecipeLive(created.recipe, () => null);
    expect(missing).toMatchObject({
      hasMissing: true,
      complete: false,
      totals: null,
      perServing: null,
    });
    expect(missing.missingComponentIds).toEqual(["oats"]);

    const incompleteMacro = await evaluateRecipeLive(
      created.recipe,
      () => makeFood("oats", { energy: Number.NaN }),
    );
    expect(incompleteMacro.hasMissing).toBe(true);

    resolver = createResolver({
      oats: makeFood("oats", { energy: 400, protein: 14, carbohydrate: 65, fat: 8 }),
    });
    const drifted = await evaluateRecipeLive(created.recipe, resolver);
    expect(drifted.hasDrift).toBe(true);
    expect(drifted.changedComponentIds).toEqual(["oats"]);
    expect(drifted.totals?.energy).toBe(200);

    const blockedLogInsert = jest.fn();
    const blockedLog = await logCustomRecipeNow({
      recipe: created.recipe,
      mealTime: "breakfast",
      date: new Date("2026-12-18T09:00:00.000Z"),
      insert: blockedLogInsert,
      resolver: () => null,
    });
    expect(blockedLog).toMatchObject({ ok: false, error: "missing_component_macros" });
    expect(blockedLogInsert).not.toHaveBeenCalled();
  });

  it("keeps historical logged snapshots immutable after catalog edits and only updates via explicit sync/swap", async () => {
    const initialResolver = createResolver({
      oats: makeFood("oats", { energy: 380, protein: 13, carbohydrate: 67, fat: 7 }),
      milk: makeFood("milk", { energy: 50, protein: 3, carbohydrate: 5, fat: 2 }),
    });
    const createdRecipe = await createOatBowl(initialResolver);
    const updatedResolver = createResolver({
      oats: makeFood("oats", { energy: 450, protein: 15, carbohydrate: 60, fat: 9 }),
      milk: makeFood("milk", { energy: 60, protein: 4, carbohydrate: 5, fat: 2 }),
    });
    const firstInsert = jest.fn().mockResolvedValue(undefined);
    const logged = await logCustomRecipeNow({
      recipe: createdRecipe,
      mealTime: "breakfast",
      date: new Date("2026-12-18T09:00:00.000Z"),
      insert: firstInsert,
      resolver: updatedResolver,
    });
    expect(logged.ok).toBe(true);
    expect(firstInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        foods: [
          expect.objectContaining({
            id: createdRecipe.id,
            energy: 380,
            protein: 13,
            carbohydrate: 67,
            fat: 7,
          }),
        ],
      }),
    );
    const storedAfterLog = getCustomRecipeById(createdRecipe.id);
    expect(storedAfterLog).toEqual(createdRecipe);
    expect(storedAfterLog?.macroSnapshot.totals.energy).toBe(380);
    expect(storedAfterLog?.componentSnapshots[0]).toMatchObject({ energy: 380 });
    expect(JSON.stringify(storedAfterLog)).not.toContain("NaN");
    const synced = await syncCustomRecipeWithLive(createdRecipe.id, {
      resolver: updatedResolver,
      now: 2000,
    });
    expect(synced.ok).toBe(true);
    if (!synced.ok) return;
    expect(synced.recipe.macroSnapshot.totals.energy).toBe(450);
    expect(synced.recipe.componentSnapshots[0]).toMatchObject({ energy: 450 });
    const secondInsert = jest.fn().mockResolvedValue(undefined);
    const loggedAgain = await logCustomRecipeNow({
      recipe: synced.recipe,
      mealTime: "lunch",
      date: new Date("2026-12-19T12:00:00.000Z"),
      insert: secondInsert,
      resolver: updatedResolver,
    });
    expect(loggedAgain.ok).toBe(true);
    expect(secondInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        foods: [expect.objectContaining({ energy: 450 })],
      }),
    );
    expect(firstInsert.mock.calls[0][0].foods[0].energy).toBe(380);
  });

  it("auto-saves recipes to matching favorites and supports duplicate/update/delete", async () => {
    const resolver = createResolver({
      apple: makeFood("apple", { energy: 52, protein: 0.3, carbohydrate: 14, fat: 0.2 }),
      banana: makeFood("banana", { energy: 89, protein: 1.1, carbohydrate: 23, fat: 0.3 }),
    });
    const created = await createCustomRecipe(
      {
        type: "drink",
        name: "Fruit drink",
        components: [{ foodId: "apple", quantity: 100 }],
      },
      { resolver, now: 1000 },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(readFavorites().items.some((item) => item.key === `drink:${created.recipe.id}`)).toBe(
      true,
    );

    const updated = await updateCustomRecipe(
      created.recipe.id,
      {
        type: "drink",
        name: "Fruit drink v2",
        servings: 2,
        components: [
          { foodId: "apple", quantity: 100 },
          { foodId: "banana", quantity: 100 },
        ],
      },
      { resolver, now: 1500 },
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.recipe.type).toBe("drink");
    expect(updated.recipe.macroSnapshot.totals.energy).toBe(141);
    expect(updated.recipe.macroSnapshot.perServing.energy).toBe(70.5);

    const duplicate = duplicateCustomRecipe(
      created.recipe.id,
      "Fruit drink copy",
      { now: 2000 },
    );
    expect(duplicate.ok).toBe(true);
    expect(readCustomRecipes().recipes).toHaveLength(2);

    const deleted = deleteCustomRecipe(created.recipe.id);
    expect(deleted).toMatchObject({ ok: true, failed: 0 });
    expect(getCustomRecipeById(created.recipe.id)).toBeUndefined();
    expect(addFavorite("food", { id: "x", name: "x", energy: 1, protein: 1, carbohydrate: 1, fat: 1 }).ok).toBe(true);
  });

  it("sanitizes malformed stored recipes without throwing or exposing NaN", () => {
    Storage.setItem(CUSTOM_RECIPES_STORAGE_KEY, "{broken");
    expect(() => readCustomRecipes()).not.toThrow();
    expect(readCustomRecipes().failed).toBeGreaterThan(0);

    Storage.setItem(
      CUSTOM_RECIPES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        recipes: [
          {
            id: "custom-meal-bad",
            name: "Broken",
            components: [{ foodId: "a", quantity: 0 }],
            macroSnapshot: {
              totals: { energy: Number.NaN, protein: 1, carbohydrate: 1, fat: 1 },
              perServing: { energy: 1, protein: 1, carbohydrate: 1, fat: 1 },
              servings: 1,
              totalVolumeMl: 0,
              perServingVolumeMl: 0,
            },
          },
          {
            id: "custom-drink-legacy",
            name: "Legacy",
            components: [{ foodId: "water", quantity: 200 }],
            macroSnapshot: {
              totals: { energy: 0, protein: 0, carbohydrate: 0, fat: 0 },
              perServing: { energy: 0, protein: 0, carbohydrate: 0, fat: 0 },
              per100ml: null,
              servings: 1,
              totalVolumeMl: 200,
              perServingVolumeMl: 200,
            },
            componentSnapshots: [],
          },
        ],
      }),
    );
    const read = readCustomRecipes();
    expect(read.failed).toBe(0);
    expect(read.recipes).toHaveLength(1);
    expect(read.recipes[0]).toMatchObject({
      id: "custom-drink-legacy",
      type: "drink",
      servings: 1,
    });
    expect(JSON.stringify(read.recipes)).not.toContain("NaN");
  });
});
