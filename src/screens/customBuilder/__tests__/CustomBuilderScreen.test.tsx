import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Alert } from "react-native";
import CustomBuilderScreen from "../CustomBuilderScreen";
import { router } from "expo-router";
import Storage from "@/src/storage";
import {
  addFavorite,
  readFavorites,
  resetFavoritesMemoryState,
} from "@/src/utils/favorites";
import {
  createCustomRecipe,
  readCustomRecipes,
  resetCustomRecipesMemoryState,
} from "@/src/utils/customRecipes";

const mockStorageData = new Map<string, string>();
const mockRouterState: { params: Record<string, string> } = { params: {} };
const mockInsertMealAsync = jest.fn().mockResolvedValue(undefined);
let mockPickerFood: Record<string, unknown> = {
  id: "local-oats",
  name_en: "Oats, cooked",
  name_ar: "شوفان مطبوخ",
  aliases: [],
  energy: 71,
  protein: 2.5,
  carbohydrate: 12,
  fat: 1.5,
  categoryId: 8,
};

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockRouterState.params,
}));

jest.mock("@/src/query/hooks/useInsertMeal", () => ({
  __esModule: true,
  default: () => ({
    insertMeal: jest.fn(),
    insertMealAsync: mockInsertMealAsync,
    isPending: false,
  }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { resolvedLanguage: "en", language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      ReactActual.createElement(RN.View, props),
  };
});

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

jest.mock("@/src/components/ScreenView", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(RN.View, null, children),
  };
});

jest.mock("@/src/components/CatalogPickerModal", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    __esModule: true,
    default: (props: {
      visible: boolean;
      title: string;
      onSelect: (food: Record<string, unknown>) => void;
      onClose: () => void;
    }) =>
      props.visible
        ? ReactActual.createElement(
            RN.View,
            { testID: "builder-mock-picker" },
            ReactActual.createElement(RN.Text, null, props.title),
            ReactActual.createElement(RN.Pressable, {
              testID: "builder-mock-pick",
              onPress: () => props.onSelect(mockPickerFood),
            }),
            ReactActual.createElement(RN.Pressable, {
              testID: "builder-mock-close",
              onPress: props.onClose,
            }),
          )
        : null,
  };
});

jest.mock("@/src/utils/usda/usdaAssetAndChunkLoader", () => ({
  getCachedUsdaSearchEntry: () => undefined,
}));

jest.mock("@/src/utils/usda/usdaSearchAndHydration", () => ({
  getUsdaFoodDetails: jest.fn().mockResolvedValue(null),
}));

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const findById = ({
  root,
  testID,
}: {
  root: TestRenderer.ReactTestInstance;
  testID: string;
}): TestRenderer.ReactTestInstance | undefined =>
  root.findAll((node) => node.props?.testID === testID)[0];

const exists = (params: {
  root: TestRenderer.ReactTestInstance;
  testID: string;
}): boolean => Boolean(findById(params));

const press = async (params: {
  root: TestRenderer.ReactTestInstance;
  testID: string;
}) => {
  const { root, testID } = params;
  const node = root
    .findAll(
      (item) =>
        item.props?.testID === testID && typeof item.props.onPress === "function",
    )[0];
  if (!node) throw new Error(`pressable ${testID} not found`);
  await act(async () => {
    node.props.onPress();
  });
  await flush();
};

const changeText = async (params: {
  root: TestRenderer.ReactTestInstance;
  testID: string;
  value: string;
}) => {
  const { root, testID, value } = params;
  const node = root
    .findAll(
      (item) =>
        item.props?.testID === testID && typeof item.props.onChangeText === "function",
    )[0];
  if (!node) throw new Error(`input ${testID} not found`);
  await act(async () => {
    node.props.onChangeText(value);
  });
  await flush();
};

const flattenText = (node: TestRenderer.ReactTestInstance): string =>
  node.children
    .map((child) =>
      typeof child === "string"
        ? child
        : child.children
          ? flattenText(child)
          : "",
    )
    .join("");

describe("CustomBuilderScreen", () => {
  let mountedTree: TestRenderer.ReactTestRenderer | null = null;

  beforeEach(() => {
    mockStorageData.clear();
    mockRouterState.params = { type: "meal" };
    mockInsertMealAsync.mockClear();
    (router.back as jest.Mock).mockClear();
    mockPickerFood = {
      id: "local-oats",
      name_en: "Oats, cooked",
      name_ar: "شوفان مطبوخ",
      aliases: [],
      energy: 71,
      protein: 2.5,
      carbohydrate: 12,
      fat: 1.5,
      categoryId: 8,
    };
    resetFavoritesMemoryState();
    resetCustomRecipesMemoryState();
  });

  afterEach(async () => {
    if (mountedTree) {
      await act(async () => {
        mountedTree?.unmount();
      });
      mountedTree = null;
    }
  });

  it("validates inputs, computes totals, supports component swap, saves, auto-favorites, and quick-logs", async () => {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<CustomBuilderScreen />);
    });
    mountedTree = tree;
    expect(exists({ root: tree.root, testID: "custom-builder-screen" })).toBe(true);
    expect(flattenText(findById({ root: tree.root, testID: "builder-validation-error" })!)).toContain(
      "favorites.builder.errors.nameRequired",
    );

    await changeText({ root: tree.root, testID: "builder-name-input", value: "Morning Bowl" });
    expect(flattenText(findById({ root: tree.root, testID: "builder-validation-error" })!)).toContain(
      "favorites.builder.errors.noComponents",
    );

    await press({ root: tree.root, testID: "builder-add-component" });
    expect(exists({ root: tree.root, testID: "builder-mock-picker" })).toBe(true);
    await press({ root: tree.root, testID: "builder-mock-pick" });
    expect(exists({ root: tree.root, testID: "builder-component-0" })).toBe(true);
    expect(exists({ root: tree.root, testID: "builder-component-increase-0" })).toBe(true);
    expect(
      flattenText(tree.root),
    ).toContain("favorites.builder.components.guidance");
    expect(
      flattenText(tree.root),
    ).toContain("favorites.builder.components.totalQuantity");
    await press({ root: tree.root, testID: "builder-component-increase-0" });
    expect(
      findById({ root: tree.root, testID: "builder-component-quantity-0" })?.props
        .value,
    ).toBe("110");
    expect(exists({ root: tree.root, testID: "builder-totals" })).toBe(true);
    const totalsAfterAdd = flattenText(findById({ root: tree.root, testID: "builder-totals" })!);
    expect(totalsAfterAdd).toContain('"energy":"71"');
    expect(totalsAfterAdd).toContain('"protein":"2.5"');

    await changeText({ root: tree.root, testID: "builder-component-quantity-0", value: "0" });
    expect(flattenText(findById({ root: tree.root, testID: "builder-validation-error" })!)).toContain(
      "favorites.builder.errors.invalidQuantity",
    );
    expect(pressableDisabled(tree.root, "builder-save")).toBe(true);

    await changeText({ root: tree.root, testID: "builder-component-quantity-0", value: "100" });
    await changeText({ root: tree.root, testID: "builder-servings-input", value: "2" });
    const totalsTwoServings = flattenText(findById({ root: tree.root, testID: "builder-totals" })!);
    expect(totalsTwoServings).toContain('"energy":"71"');
    expect(totalsTwoServings).toContain('"energy":"35.5"');

    mockPickerFood = {
      id: "local-banana",
      name_en: "Bananas, raw",
      name_ar: "موز نيء",
      aliases: [],
      energy: 89,
      protein: 1.1,
      carbohydrate: 22.8,
      fat: 0.3,
      categoryId: 9,
    };
    await press({ root: tree.root, testID: "builder-component-swap-0" });
    await press({ root: tree.root, testID: "builder-mock-pick" });
    expect(flattenText(findById({ root: tree.root, testID: "builder-totals" })!)).toContain(
      '"energy":"89"',
    );
    expect(exists({ root: tree.root, testID: "builder-component-1" })).toBe(false);

    await press({ root: tree.root, testID: "builder-save" });
    expect(exists({ root: tree.root, testID: "builder-notice" })).toBe(true);
    expect(flattenText(findById({ root: tree.root, testID: "builder-notice" })!)).toContain(
      "favorites.builder.messages.saved",
    );
    const saved = readCustomRecipes().recipes;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: "Morning Bowl",
      type: "food",
      servings: 2,
    });
    expect(saved[0]?.components[0]?.foodId).toBe("local-banana");
    expect(saved[0]?.macroSnapshot.totals.energy).toBe(89);
    expect(saved[0]?.macroSnapshot.perServing.energy).toBe(44.5);
    expect(readFavorites().items.map((item) => item.key)).toEqual([
      `food:${saved[0]!.id}`,
    ]);

    await press({ root: tree.root, testID: "builder-log-now" });
    expect(mockInsertMealAsync).toHaveBeenCalledTimes(1);
    const variables = mockInsertMealAsync.mock.calls[0]?.[0] as {
      mealTime?: string;
      foods?: { id?: string; energy?: number }[];
    };
    expect(variables.mealTime).toBe("breakfast");
    expect(variables.foods?.[0]?.id).toBe(saved[0]!.id);
    expect(flattenText(findById({ root: tree.root, testID: "builder-notice" })!)).toContain(
      "favorites.builder.messages.logged",
    );
  });

  it("normalizes drink volumes and shows per-serving volume while keeping total volume", async () => {
    mockRouterState.params = { type: "drink" };
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<CustomBuilderScreen />);
    });
    mountedTree = tree;
    await changeText({ root: tree.root, testID: "builder-name-input", value: "Oat Shake" });
    await press({ root: tree.root, testID: "builder-add-component" });
    await press({ root: tree.root, testID: "builder-mock-pick" });
    await changeText({ root: tree.root, testID: "builder-component-quantity-0", value: "200" });
    await changeText({ root: tree.root, testID: "builder-servings-input", value: "2" });
    await changeText({ root: tree.root, testID: "builder-volume-input", value: "250" });

    const totals = flattenText(findById({ root: tree.root, testID: "builder-totals" })!);
    expect(totals).toContain("favorites.builder.totals.per100ml");
    expect(flattenText(findById({ root: tree.root, testID: "builder-total-volume" })!)).toContain(
      '"volume":"250"',
    );
    expect(flattenText(findById({ root: tree.root, testID: "builder-serving-volume" })!)).toContain(
      '"volume":"125"',
    );
    expect(pressableDisabled(tree.root, "builder-save")).toBe(false);

    await changeText({ root: tree.root, testID: "builder-volume-input", value: "-5" });
    expect(flattenText(findById({ root: tree.root, testID: "builder-validation-error" })!)).toContain(
      "favorites.builder.errors.invalidVolume",
    );
    expect(pressableDisabled(tree.root, "builder-save")).toBe(true);
  });

  it("flags catalog drift and missing components and only syncs on explicit action", async () => {
    const created = await createCustomRecipe({
      type: "food",
      name: "Oats Bowl",
      servings: 1,
      components: [{ foodId: "local-oats", quantity: 150, unit: "g" }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const recipeId = created.recipe.id;
    const raw = JSON.parse(
      Storage.getItem("CUSTOM_RECIPES" as never)!,
    ) as { version: 1; recipes: Record<string, any>[] };
    raw.recipes[0].componentSnapshots[0].energy = 999;
    Storage.setItem("CUSTOM_RECIPES" as never, JSON.stringify(raw));
    resetCustomRecipesMemoryState();

    mockRouterState.params = { type: "meal", recipeId };
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<CustomBuilderScreen />);
    });
    mountedTree = tree;
    await flush();
    expect(exists({ root: tree.root, testID: "builder-drift-badge" })).toBe(true);
    expect(exists({ root: tree.root, testID: "builder-component-changed-0" })).toBe(true);
    expect(flattenText(findById({ root: tree.root, testID: "builder-totals" })!)).toContain(
      '"energy":"106.5"',
    );

    await press({ root: tree.root, testID: "builder-sync" });
    expect(flattenText(findById({ root: tree.root, testID: "builder-notice" })!)).toContain(
      "favorites.builder.messages.synced",
    );
    const synced = readCustomRecipes().recipes[0]!;
    expect(synced.componentSnapshots[0]?.energy).toBe(71);
    expect(exists({ root: tree.root, testID: "builder-drift-badge" })).toBe(false);

    const rawMissing = JSON.parse(
      Storage.getItem("CUSTOM_RECIPES" as never)!,
    ) as { version: 1; recipes: Record<string, any>[] };
    rawMissing.recipes[0].components[0].foodId = "missing-food";
    Storage.setItem("CUSTOM_RECIPES" as never, JSON.stringify(rawMissing));
    resetCustomRecipesMemoryState();
    await act(async () => {
      mountedTree?.unmount();
    });
    mountedTree = null;
    await act(async () => {
      tree = TestRenderer.create(<CustomBuilderScreen />);
    });
    mountedTree = tree;
    await flush();
    expect(exists({ root: tree.root, testID: "builder-component-missing-0" })).toBe(true);
    expect(exists({ root: tree.root, testID: "builder-missing-badge" })).toBe(true);
    expect(flattenText(findById({ root: tree.root, testID: "builder-validation-error" })!)).toContain(
      "favorites.builder.errors.missingMacros",
    );
    expect(pressableDisabled(tree.root, "builder-save")).toBe(true);
    expect(pressableDisabled(tree.root, "builder-log-now")).toBe(true);
    expect(mockInsertMealAsync).not.toHaveBeenCalled();
  });

  it("deletes a saved custom recipe and its favorite after confirmation", async () => {
    addFavorite("food", {
      id: "apple",
      name: "Apple",
      energy: 52,
      protein: 0.3,
      carbohydrate: 14,
      fat: 0.2,
    });
    const created = await createCustomRecipe({
      type: "food",
      name: "Delete Me",
      servings: 1,
      components: [{ foodId: "local-oats", quantity: 100, unit: "g" }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    mockRouterState.params = { type: "meal", recipeId: created.recipe.id };
    const alertSpy = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<CustomBuilderScreen />);
    });
    mountedTree = tree;
    await flush();
    await press({ root: tree.root, testID: "builder-delete" });
    expect(alertSpy).toHaveBeenCalled();
    const buttons = alertSpy.mock.calls[0]?.[2] as {
      text: string;
      onPress?: () => void;
    }[];
    const destructive = buttons.find((button) => button.onPress);
    await act(async () => {
      destructive?.onPress?.();
    });
    expect(readCustomRecipes().recipes).toHaveLength(0);
    expect(readFavorites().items.map((item) => item.key)).toEqual(["food:apple"]);
    expect(router.back).toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});

function pressableDisabled(
  root: TestRenderer.ReactTestInstance,
  testID: string,
): boolean {
  const node = root.findAll((item) => item.props?.testID === testID)[0];
  return Boolean(node?.props?.accessibilityState?.disabled ?? node?.props?.disabled);
}
