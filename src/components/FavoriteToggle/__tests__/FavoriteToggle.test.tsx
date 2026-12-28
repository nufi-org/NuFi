import React from "react";
import { Alert, Pressable } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import FavoriteToggle from "../index";
import {
  addFavorite,
  readFavorites,
  resetFavoritesMemoryState,
} from "@/src/utils/favorites";

const mockStorageData = new Map<string, string>();
const mockFailSetKeys = new Set<string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error("favorites write failed");
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { resolvedLanguage: "en", language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

jest.mock("@expo/vector-icons", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      ReactActual.createElement(RN.View, props),
  };
});

const apple = {
  id: "apple",
  name: "Apple",
  name_en: "Apple",
  energy: 52,
  protein: 0.3,
  carbohydrate: 14,
  fat: 0.2,
  categoryId: 9,
};

const findPressable = (
  root: TestRenderer.ReactTestInstance,
  testID: string,
): TestRenderer.ReactTestInstance => {
  const matches = root.findAll(
    (node) => node.props?.testID === testID && typeof node.props.onPress === "function",
  );
  if (!matches[0]) throw new Error(`pressable ${testID} not found`);
  return matches[0];
};

describe("FavoriteToggle", () => {
  let alertSpy: jest.SpyInstance;
  let mountedTree: TestRenderer.ReactTestRenderer | null = null;

  afterEach(async () => {
    if (mountedTree) {
      await act(async () => {
        mountedTree?.unmount();
      });
      mountedTree = null;
    }
    alertSpy.mockRestore();
  });

  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    resetFavoritesMemoryState();
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });

  it("isolates its press target with hitSlop/a11y and toggles without invoking parent handlers", async () => {
    const parentPress = jest.fn();
    const onChange = jest.fn();
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <Pressable testID="parent-card" onPress={parentPress}>
          <FavoriteToggle food={apple} onChange={onChange} />
        </Pressable>,
      );
      mountedTree = tree;
    });

    const toggle = findPressable(
      tree.root,
      "favorite-toggle-food-apple",
    );
    expect(toggle.props.hitSlop).toBeGreaterThan(0);
    expect(toggle.props.accessibilityRole).toBe("button");
    expect(toggle.props.accessibilityLabel).toContain("favorites.toggle.add");
    expect(toggle.props.accessibilityHint).toBe("favorites.toggle.hint");
    expect(toggle.props.accessibilityState).toMatchObject({
      selected: false,
      disabled: false,
    });
    expect(toggle.props.onPress).not.toBe(parentPress);

    const stopPropagation = jest.fn();
    await act(async () => {
      toggle.props.onPress({ stopPropagation });
    });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(parentPress).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(true);
    expect(readFavorites().items.map((item) => item.key)).toEqual(["food:apple"]);

    const updated = findPressable(tree.root, "favorite-toggle-food-apple");
    expect(updated.props.accessibilityState).toMatchObject({
      selected: true,
      disabled: false,
    });
    expect(updated.props.accessibilityLabel).toContain("favorites.toggle.remove");

    await act(async () => {
      updated.props.onPress({ stopPropagation });
    });
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(readFavorites().items).toEqual([]);
  });

  it("keeps food and drink toggles with the same item id independent", async () => {
    await act(async () => {
      addFavorite("drink", apple);
    });
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <>
          <FavoriteToggle food={apple} itemType="food" />
          <FavoriteToggle food={apple} itemType="drink" />
        </>,
      );
      mountedTree = tree;
    });
    expect(
      findPressable(tree.root, "favorite-toggle-food-apple").props
        .accessibilityState,
    ).toMatchObject({ selected: false });
    expect(
      findPressable(tree.root, "favorite-toggle-drink-apple").props
        .accessibilityState,
    ).toMatchObject({ selected: true });

    await act(async () => {
      findPressable(tree.root, "favorite-toggle-food-apple").props.onPress({
        stopPropagation: jest.fn(),
      });
    });
    expect(
      readFavorites()
        .items.map((item) => item.key)
        .sort(),
    ).toEqual(["drink:apple", "food:apple"]);
  });

  it("rolls back optimistic state and shows error feedback when storage fails", async () => {
    const onError = jest.fn();
    const onChange = jest.fn();
    mockFailSetKeys.add("FAVORITES");
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <FavoriteToggle food={apple} onError={onError} onChange={onChange} />,
      );
      mountedTree = tree;
    });
    const toggle = findPressable(tree.root, "favorite-toggle-food-apple");
    await act(async () => {
      toggle.props.onPress({ stopPropagation: jest.fn() });
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "favorites.toggle.errorTitle",
      "favorites.toggle.errorMessage",
    );
    expect(onError).toHaveBeenCalledWith("favorites write failed");
    expect(onChange).not.toHaveBeenCalled();
    expect(readFavorites().items).toEqual([]);
    const after = findPressable(tree.root, "favorite-toggle-food-apple");
    expect(after.props.accessibilityState).toMatchObject({
      selected: false,
      disabled: false,
    });
  });
});
