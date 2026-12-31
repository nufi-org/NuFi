import React, { useEffect, useMemo, useSyncExternalStore } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { router, useLocalSearchParams } from "expo-router";
import { ModeQuickAddButton } from "@/src/components/ModeQuickAddButton";
import { QuickAddModeBanner } from "@/src/screens/addMeal/components/QuickAddModeBanner";
import { useAddMealController } from "@/src/screens/addMeal/useAddMealController";
import { useFoodsSearchController } from "@/src/screens/foods/useFoodsScreenParts";
import { NutritionFieldReview } from "@/src/screens/nutritionLabelLab/NutritionFieldReview";
import { CustomizationItemActionBar } from "@/src/components/customizableScreenLayout/CustomizableScreenSections";
import { clearSessionDrafts, getSessionDraft } from "@/src/utils/sessionEntryDraft";
import { ModesContext, type ModesContextValue } from "../context";
import { resolveModeTokens } from "../resolveMode";
import { createModesStore } from "../store";
import type { ModeTokens } from "../types";

const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock;

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: jest.fn(),
}));
jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "ltr", language: "en" },
  }),
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View: RNView } = jest.requireActual("react-native");
    return ReactActual.createElement(RNView, props);
  },
}));
jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (n: number) => n,
  }),
  useProportionalScaleValue: () => 1,
}));
jest.mock("@/src/utils/usdaDatabase", () => ({
  getUsdaCategoryInfo: () => ({ name: "Protein", icon: "nutrition-outline" }),
  localizeFoodDisplayName: (food: { name: string }) => food.name,
  getAvailableFoodCategories: () => Promise.resolve([]),
  getStaticFoodCategories: () => [],
}));
jest.mock("@/src/screens/addMeal/useAddMealFoodSelection", () => ({
  useAddMealFoodSelection: () => ({
    selectedItems: [],
    evaluatedNow: new Date("2026-01-01T00:00:00.000Z"),
  }),
}));
jest.mock("@/src/screens/addMeal/useAddMealDraftController", () => ({
  useAddMealDraftController: () => ({
    getSubmitPayload: () => ({ day: "2026-01-01" }),
  }),
}));
jest.mock("@/src/hooks/useDebounce", () => ({
  __esModule: true,
  default: (value: string) => value,
}));
jest.mock("@/src/query/hooks/useFoodSearch", () => ({
  FOOD_SEARCH_PAGE_SIZE: 20,
  useFoodSearch: () => ({
    results: [],
    isLoading: false,
    fetchNextPage: jest.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isError: false,
  }),
}));
jest.mock("@/src/components/CustomizationToolbarHost", () => ({
  ItemActionsCollapseButton: () => null,
}));
jest.mock("@/src/modes/useModalFocusContainment", () => ({
  useModalFocusContainment: jest.fn(),
}));

const memoryAdapter = {
  read: () => undefined,
  write: () => undefined,
  remove: () => undefined,
  quarantine: () => undefined,
};

type TestStore = ReturnType<typeof createModesStore>;

const Harness = ({
  store,
  children,
  isRTL = false,
  tokenPatch,
}: {
  store: TestStore;
  children: React.ReactNode;
  isRTL?: boolean;
  tokenPatch?: Partial<ModeTokens>;
}) => {
  const state = useSyncExternalStore(
    store.subscribe,
    () => store.getState().state,
    () => store.getState().state,
  );
  const tokens = useMemo(
    () => ({
      ...resolveModeTokens(state, { isRTL, isDark: false }),
      ...tokenPatch,
    }),
    [state, isRTL, tokenPatch],
  );
  const value = useMemo<ModesContextValue>(
    () => ({ state, tokens, isRTL }),
    [state, tokens, isRTL],
  );
  return <ModesContext.Provider value={value}>{children}</ModesContext.Provider>;
};

describe("quickAdd runtime wiring", () => {
  beforeEach(() => {
    (router.push as jest.Mock).mockClear();
    mockUseLocalSearchParams.mockReturnValue({});
  });

  it("shows quick-add only when quickAdd token is enabled and routes with quickAdd param", () => {
    const store = createModesStore(memoryAdapter);
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store}>
          <ModeQuickAddButton />
        </Harness>,
      );
    });
    expect(tree.root.findAllByProps({ testID: "home-quick-add-button" })).toHaveLength(0);

    act(() => store.getState().switchMode("fast"));
    const button = tree.root.findByProps({ testID: "home-quick-add-button" });
    expect(button.props.style).toMatchObject({ minHeight: 44, outlineWidth: 2 });
    act(() => button.props.onPress());
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/(auth)/(tabs)/(home)/addMeal",
      params: { mealTime: "breakfast", quickAdd: "1" },
    });
  });

  it("shows quick-add banner only when visible and applies token direction", () => {
    const store = createModesStore(memoryAdapter);
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store}>
          <QuickAddModeBanner visible={false} />
        </Harness>,
      );
    });
    expect(tree.root.findAllByProps({ testID: "add-meal-quick-add-banner" })).toHaveLength(0);
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} isRTL>
          <QuickAddModeBanner visible />
        </Harness>,
      );
    });
    const banner = tree.root.findByProps({ testID: "add-meal-quick-add-banner" });
    expect(banner.props.style).toMatchObject({
      direction: "rtl",
      paddingHorizontal: 12,
      paddingVertical: 8,
    });
  });

  it("derives addMeal quickAdd mode from route param or active mode token", () => {
    const store = createModesStore(memoryAdapter);
    let captured: ReturnType<typeof useAddMealController> | undefined;
    const Probe = () => {
      const value = useAddMealController();
      useEffect(() => {
        captured = value;
      }, [value]);
      return null;
    };
    const renderWith = () =>
      act(() => {
        TestRenderer.create(
          <Harness store={store}>
            <Probe />
          </Harness>,
        );
      });

    mockUseLocalSearchParams.mockReturnValue({ mealTime: "breakfast", startDate: "2026-01-01" });
    renderWith();
    expect(captured?.isQuickAddMode).toBe(false);

    mockUseLocalSearchParams.mockReturnValue({
      mealTime: "breakfast",
      startDate: "2026-01-01",
      quickAdd: "1",
    });
    renderWith();
    expect(captured?.isQuickAddMode).toBe(true);

    mockUseLocalSearchParams.mockReturnValue({ mealTime: "breakfast", startDate: "2026-01-01" });
    act(() => store.getState().switchMode("fast"));
    renderWith();
    expect(captured?.isQuickAddMode).toBe(true);
  });
});

describe("zero redundant entry runtime wiring", () => {
  beforeEach(() => clearSessionDrafts());

  it("persists and restores foods search draft only while zeroRedundantEntry is enabled", () => {
    const store = createModesStore(memoryAdapter);
    let latest: ReturnType<typeof useFoodsSearchController> | undefined;
    const Probe = () => {
      const value = useFoodsSearchController({
        excludedCategoryIds: [],
        t: ((key: string) => key) as never,
      });
      useEffect(() => {
        latest = value;
      }, [value]);
      return null;
    };
    const render = (tokenPatch?: Partial<ModeTokens>) => {
      let tree!: TestRenderer.ReactTestRenderer;
      act(() => {
        tree = TestRenderer.create(
          <Harness store={store} tokenPatch={tokenPatch}>
            <Probe />
          </Harness>,
        );
      });
      return tree;
    };

    let tree = render();
    expect(latest?.searchTerm).toBe("");
    act(() => latest?.setSearchTerm("apple"));
    expect(latest?.searchTerm).toBe("apple");
    expect(getSessionDraft("foods.search")).toBe("apple");
    act(() => tree.unmount());

    tree = render();
    expect(latest?.searchTerm).toBe("apple");
    act(() => tree.unmount());

    clearSessionDrafts();
    tree = render({ zeroRedundantEntry: false });
    expect(latest?.searchTerm).toBe("");
    act(() => latest?.setSearchTerm("banana"));
    expect(getSessionDraft("foods.search")).toBe("");
    act(() => tree.unmount());
  });
});

describe("safety flag runtime wiring", () => {
  it("renders manual nutrient confirmation note when autoConfirmNutrients is disabled", () => {
    const store = createModesStore(memoryAdapter);
    const field = {
      nutrientId: "sugars",
      amount: null,
      observedAmount: 5,
      unit: null,
      percentDailyValue: null,
      observedPercentDailyValue: null,
      status: "unconfirmed" as const,
      flags: [],
      provenance: [],
    };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} tokenPatch={{ autoConfirmNutrients: false }}>
          <NutritionFieldReview field={field} t={((k: string) => k) as never} onApply={jest.fn()} />
        </Harness>,
      );
    });
    expect(tree.root.findAllByProps({ testID: "nutrition-field-manual-sugars" }).length).toBeGreaterThan(0);

    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} tokenPatch={{ autoConfirmNutrients: true }}>
          <NutritionFieldReview field={field} t={((k: string) => k) as never} onApply={jest.fn()} />
        </Harness>,
      );
    });
    expect(tree.root.findAllByProps({ testID: "nutrition-field-manual-sugars" })).toHaveLength(0);
  });

  it("gates non-drag move alternatives on nonDragAlternatives flag", () => {
    const store = createModesStore(memoryAdapter);
    const model = {
      isRTL: false,
      title: "Widget",
      deselectLabel: "deselect",
      onDeselect: jest.fn(),
      allowMove: true,
      dragSelectedLabel: "move",
      moveStatusMessage: "moved",
      nudgeActions: [
        { direction: "up" as const, icon: "arrow-up" as const, label: "up", disabled: false, onPress: jest.fn() },
      ],
      resizeActions: [],
      allowHide: true,
      hideLabel: "hide",
      onHide: jest.fn(),
      allowRemove: true,
      removeLabel: "remove",
      onRemove: jest.fn(),
      customActions: [],
    };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} tokenPatch={{ nonDragAlternatives: true }}>
          <CustomizationItemActionBar model={model} />
        </Harness>,
      );
    });
    expect(tree.root.findAllByProps({ testID: "customization-nudge-up" }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: "customization-move-status" }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: "customization-remove-selected" }).length).toBeGreaterThan(0);

    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} tokenPatch={{ nonDragAlternatives: false }}>
          <CustomizationItemActionBar model={model} />
        </Harness>,
      );
    });
    expect(tree.root.findAllByProps({ testID: "customization-nudge-up" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: "customization-move-status" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: "customization-remove-selected" }).length).toBeGreaterThan(0);
  });
});
