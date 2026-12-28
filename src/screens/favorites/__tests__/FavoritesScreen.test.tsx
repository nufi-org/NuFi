import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import FavoritesScreen from "../FavoritesScreen";
import { router } from "expo-router";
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
  useLocalSearchParams: () => ({}),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      resolvedLanguage: "en",
      language: "en",
      dir: () => "ltr",
    },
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
      mode?: string;
      onSelect: (food: Record<string, unknown>) => void;
      onClose: () => void;
    }) =>
      props.visible
        ? ReactActual.createElement(
            RN.View,
            { testID: "mock-picker" },
            ReactActual.createElement(RN.Text, null, props.mode ?? ""),
            ReactActual.createElement(RN.Pressable, {
              testID: "mock-picker-select",
              onPress: () =>
                props.onSelect({
                  id: "banana",
                  name_en: "Banana",
                  name_ar: "موز",
                  aliases: [],
                  energy: 89,
                  protein: 1.1,
                  carbohydrate: 23,
                  fat: 0.3,
                  categoryId: 9,
                }),
            }),
            ReactActual.createElement(RN.Pressable, {
              testID: "mock-picker-close",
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

const appleFood = {
  id: "apple",
  name: "Apple",
  name_en: "Apple",
  name_ar: "تفاح",
  energy: 52,
  protein: 0.3,
  carbohydrate: 14,
  fat: 0.2,
  categoryId: 9,
};

const colaFood = {
  id: "cola",
  name: "Cola",
  name_en: "Cola",
  name_ar: "كولا",
  energy: 42,
  protein: 0,
  carbohydrate: 10.6,
  fat: 0,
  categoryId: 14,
};

const press = async (
  root: TestRenderer.ReactTestInstance,
  testID: string,
): Promise<void> => {
  const matches = root.findAll(
    (node) => node.props?.testID === testID && typeof node.props.onPress === "function",
  );
  if (!matches[0]) throw new Error(`pressable ${testID} not found`);
  await act(async () => {
    matches[0]!.props.onPress();
  });
};

const exists = (root: TestRenderer.ReactTestInstance, testID: string): boolean =>
  root.findAll((node) => node.props?.testID === testID).length > 0;

const textOf = (root: TestRenderer.ReactTestInstance, testID: string): string => {
  const node = root.findAll((item) => item.props?.testID === testID)[0];
  if (!node) return "";
  const collect = (child: TestRenderer.ReactTestInstance | string): string =>
    typeof child === "string"
      ? child
      : child.children
        ? child.children.map(collect).join("")
        : "";
  return node.children.map(collect).join("");
};

describe("FavoritesScreen", () => {
  let mountedTree: TestRenderer.ReactTestRenderer | null = null;

  afterEach(async () => {
    if (mountedTree) {
      await act(async () => {
        mountedTree?.unmount();
      });
      mountedTree = null;
    }
  });

  beforeEach(() => {
    mockStorageData.clear();
    resetFavoritesMemoryState();
    resetCustomRecipesMemoryState();
    (router.push as jest.Mock).mockClear();
  });

  it("separates food and drink tabs, filters/tags, removes with undo, and adds from catalog", async () => {
    addFavorite("food", appleFood, { tags: ["quick"] });
    addFavorite("drink", colaFood);
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<FavoritesScreen />);
      mountedTree = tree;
    });

    expect(textOf(tree.root, "favorites-count-food")).toBe("1");
    expect(textOf(tree.root, "favorites-count-drink")).toBe("1");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(true);
    expect(exists(tree.root, "favorite-row-drink:cola")).toBe(false);
    expect(exists(tree.root, "favorites-edit-food:apple")).toBe(false);

    await press(tree.root, "favorites-tab-drink");
    expect(exists(tree.root, "favorite-row-drink:cola")).toBe(true);
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(false);

    await press(tree.root, "favorites-tab-food");
    await press(tree.root, "favorites-filter-staple");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(false);
    await press(tree.root, "favorites-filter-quick");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(true);

    await press(tree.root, "favorites-tag-food:apple-staple");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(true);
    await press(tree.root, "favorites-filter-staple");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(true);

    await press(tree.root, "favorites-remove-food:apple");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(false);
    expect(exists(tree.root, "favorites-undo-banner")).toBe(true);
    expect(textOf(tree.root, "favorites-count-food")).toBe("0");

    await press(tree.root, "favorites-undo");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(true);
    expect(exists(tree.root, "favorites-undo-banner")).toBe(false);
    expect(textOf(tree.root, "favorites-count-food")).toBe("1");

    await press(tree.root, "favorites-filter-all");
    await press(tree.root, "favorites-add-button");
    expect(exists(tree.root, "mock-picker")).toBe(true);
    expect(textOf(tree.root, "mock-picker")).toContain("food");
    await press(tree.root, "mock-picker-select");
    expect(exists(tree.root, "mock-picker")).toBe(false);
    expect(exists(tree.root, "favorite-row-food:banana")).toBe(true);
    expect(textOf(tree.root, "favorites-count-food")).toBe("2");
    expect(exists(tree.root, "favorites-notice")).toBe(true);
    expect(readFavorites().items.some((item) => item.itemId === "banana")).toBe(
      true,
    );
  });

  it("supports tagging, catalog add on drink tab, and builder navigation", async () => {
    addFavorite("food", appleFood);
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<FavoritesScreen />);
      mountedTree = tree;
    });

    await press(tree.root, "favorites-tag-food:apple-quick");
    await press(tree.root, "favorites-filter-quick");
    expect(exists(tree.root, "favorite-row-food:apple")).toBe(true);
    expect(
      readFavorites().items.find((item) => item.key === "food:apple")?.tags,
    ).toEqual(["quick"]);

    await press(tree.root, "favorites-tab-drink");
    await press(tree.root, "favorites-add-button");
    expect(textOf(tree.root, "mock-picker")).toContain("drink");
    await press(tree.root, "mock-picker-select");
    expect(exists(tree.root, "favorite-row-drink:banana")).toBe(true);
    expect(textOf(tree.root, "favorites-count-drink")).toBe("1");

    await press(tree.root, "favorites-build-meal");
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/customBuilder",
      params: { type: "meal" },
    });
    await press(tree.root, "favorites-build-drink");
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/customBuilder",
      params: { type: "drink" },
    });
  });

  it("lists custom recipes with edit, duplicate, and restore-favorite actions", async () => {
    const created = await createCustomRecipe({
      type: "food",
      name: "Oats Bowl",
      servings: 1,
      components: [{ foodId: "local-oats", quantity: 150, unit: "g" }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const recipeId = created.recipe.id;

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<FavoritesScreen />);
      mountedTree = tree;
    });
    const key = `food:${recipeId}`;
    expect(exists(tree.root, `favorite-row-${key}`)).toBe(true);
    expect(exists(tree.root, `favorites-edit-${key}`)).toBe(true);
    expect(exists(tree.root, `favorites-duplicate-${key}`)).toBe(true);
    expect(textOf(tree.root, `favorite-row-${key}`)).toContain(
      "favorites.badges.custom",
    );

    await press(tree.root, `favorites-edit-${key}`);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/customBuilder",
      params: { type: "meal", recipeId },
    });

    await press(tree.root, `favorites-duplicate-${key}`);
    expect(readCustomRecipes().recipes).toHaveLength(2);
    expect(exists(tree.root, "favorites-notice")).toBe(true);

    const unFavorited = readFavorites()
      .items.find((item) => item.itemId === recipeId);
    await press(tree.root, `favorites-remove-${unFavorited!.key}`);
    expect(exists(tree.root, `favorite-recipe-${recipeId}`)).toBe(true);
    const restoreButtons = tree.root.findAll(
      (node) =>
        node.props?.accessibilityLabel === "favorites.actions.restoreFavorite" &&
        typeof node.props.onPress === "function",
    );
    expect(restoreButtons.length).toBeGreaterThan(0);
  });
});
