import React, { useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import Overview from "@/src/components/Overview";
import FoodListItem from "@/src/components/FoodListItem";
import { SearchBarField } from "@/src/components/SearchBar/SearchBarField";
import { HomeWidgetRenderer } from "@/src/screens/home/HomeWidgetRenderer";
import { HomeWidgetSection } from "@/src/screens/home/HomeWidgetSection";
import { ModesContext, type ModesContextValue } from "../context";
import { resolveModeTokens } from "../resolveMode";
import { createModesStore } from "../store";
import { useModeTokens } from "../useModeTokens";
import type { ModeTokens } from "../types";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import type { LayoutItem } from "@/src/store/customizationStore";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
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
  useProportionalScale: () => ({ responsiveSize: (n: number) => n }),
}));
jest.mock("@/src/utils/usdaDatabase", () => ({
  getUsdaCategoryInfo: () => ({ name: "Protein", icon: "nutrition-outline" }),
  localizeFoodDisplayName: (food: { name: string }) => food.name,
}));
jest.mock("@/src/components/Overview/useOverviewController", () => ({
  useOverviewController: () => ({
    hideNumbers: false,
    toggleHideNumbers: jest.fn(),
    showPrecisionSecondaryRow: true,
    metrics: {
      total: 2000,
      consumedCalories: 1000,
      remainingAbs: 1000,
      isOverGoal: false,
      progressPct: 50,
      macroBars: [{ id: "protein", label: "P", text: "100", ratio: 0.5, color: "#000" }],
      fiberSummary: "fiber",
      satFatSummary: "sat",
      isSatFatOverCap: false,
      liveBadges: [],
    },
  }),
}));
jest.mock("@/src/components/ChartCircle", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/src/components/ChartLine", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/src/components/DatePickerSlider", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/src/components/DynamicAddonRenderer", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/src/components/FocusHighlight", () => ({
  FocusHighlight: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/src/components/IconButton", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/src/screens/home/components/HomeNutritionInsightsCard", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/src/screens/home/homeWidgetImports", () => ({
  AiRecommendationView: () => null,
  DailyTips: () => null,
  Meals: () => null,
  NumberSelector: () => null,
  VoiceMicButton: () => null,
  WaterOverview: () => null,
}));
jest.mock("@/src/screens/home/HomeWidgetPlaceholder", () => ({
  HomeWidgetPlaceholder: () => null,
  resolveHomeWidgetPlaceholderHeight: () => 0,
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

const collectIds = (tree: TestRenderer.ReactTestRenderer): string[] => {
  const ids: string[] = [];
  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== "object") return;
    const item = node as { props?: { testID?: string }; children?: unknown };
    if (item.props?.testID) ids.push(item.props.testID);
    walk(item.children);
  };
  walk(tree.toJSON());
  return ids;
};

const makeFood = (id: string, name: string): Datum =>
  ({
    id,
    name,
    image: "",
    energy: 165,
    protein: 31,
    carbohydrate: 0,
    fat: 3.6,
    categoryId: "poultry",
  }) as unknown as Datum;

describe("mode ordering runtime wiring", () => {
  it("reorders Overview sections and status fields per mode while keeping disclaimer anchored last", () => {
    const store = createModesStore(memoryAdapter);
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store}>
          <Overview startDate="2026-01-01" endDate="2026-01-02" />
        </Harness>,
      );
    });
    let ids = collectIds(tree);
    expect(ids.indexOf("overview-section-calorie")).toBeLessThan(
      ids.indexOf("overview-section-macros"),
    );
    expect(ids.indexOf("overview-section-macros")).toBeLessThan(
      ids.indexOf("overview-section-status"),
    );
    expect(ids.indexOf("overview-status-fiber")).toBeLessThan(
      ids.indexOf("overview-status-satFat"),
    );

    act(() => store.getState().switchMode("precision"));
    ids = collectIds(tree);
    expect(ids.indexOf("overview-section-macros")).toBeLessThan(
      ids.indexOf("overview-section-calorie"),
    );
    expect(ids.indexOf("overview-section-calorie")).toBeLessThan(
      ids.indexOf("overview-section-status"),
    );
    expect(ids.indexOf("overview-status-satFat")).toBeLessThan(
      ids.indexOf("overview-status-fiber"),
    );

    act(() => store.getState().switchMode("medical"));
    ids = collectIds(tree);
    expect(ids.indexOf("overview-section-calorie")).toBeLessThan(
      ids.indexOf("overview-section-status"),
    );
    expect(ids.indexOf("overview-section-status")).toBeLessThan(
      ids.indexOf("overview-section-macros"),
    );
    expect(ids.indexOf("overview-status-fiber")).toBeLessThan(
      ids.indexOf("overview-status-satFat"),
    );
    expect(ids).toContain("overview-medical-disclaimer");
    expect(ids.indexOf("overview-medical-disclaimer")).toBeGreaterThan(
      ids.indexOf("overview-section-macros"),
    );
  });

  it("reorders FoodListItem cards/actions and keeps anchors stable on mode switch", () => {
    const store = createModesStore(memoryAdapter);
    const food = makeFood("f1", "Chicken");
    const row = (
      <Harness store={store}>
        <FoodListItem
          food={food}
          selectedQuantity={1}
          onPress={jest.fn()}
          onIncrementQuantity={jest.fn()}
          onDecrementQuantity={jest.fn()}
          secondaryAction={{
            testID: "food-secondary-action",
            icon: "bookmark-outline",
            label: "secondary",
            onPress: jest.fn(),
          }}
        />
      </Harness>
    );
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(row);
    });
    let ids = collectIds(tree);
    expect(ids.indexOf("food-card-primary")).toBeLessThan(
      ids.indexOf("food-card-macro"),
    );
    expect(ids.indexOf("food-card-macro")).toBeLessThan(
      ids.indexOf("food-card-stepper"),
    );
    expect(ids.indexOf("food-secondary-action")).toBeLessThan(
      ids.findIndex((id) => id.startsWith("favorite-toggle-")),
    );

    act(() => store.getState().switchMode("fast"));
    ids = collectIds(tree);
    expect(ids).not.toContain("food-card-macro");
    expect(ids.indexOf("food-card-primary")).toBeLessThan(
      ids.indexOf("food-card-stepper"),
    );

    act(() => store.getState().switchMode("medical"));
    ids = collectIds(tree);
    expect(ids.indexOf("food-card-primary")).toBeLessThan(
      ids.indexOf("food-card-stepper"),
    );
    expect(ids.indexOf("food-card-stepper")).toBeLessThan(
      ids.indexOf("food-card-macro"),
    );
    expect(ids.findIndex((id) => id.startsWith("favorite-toggle-"))).toBeLessThan(
      ids.indexOf("food-secondary-action"),
    );
  });

  it("reorders SearchBar actions per mode recipe", () => {
    const store = createModesStore(memoryAdapter);
    const inputRef = { current: null } as React.RefObject<never>;
    const field = (
      <Harness store={store}>
        <SearchField inputRef={inputRef} />
      </Harness>
    );
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(field);
    });
    let ids = collectIds(tree);
    expect(ids.indexOf("foods-category-filter-btn")).toBeLessThan(
      ids.indexOf("foods-voice-input-btn"),
    );
    expect(ids.indexOf("foods-voice-input-btn")).toBeLessThan(
      ids.indexOf("foods-camera-scan-btn"),
    );

    act(() => store.getState().switchMode("fast"));
    ids = collectIds(tree);
    expect(ids.indexOf("foods-voice-input-btn")).toBeLessThan(
      ids.indexOf("foods-camera-scan-btn"),
    );
    expect(ids.indexOf("foods-camera-scan-btn")).toBeLessThan(
      ids.indexOf("foods-category-filter-btn"),
    );

    act(() => store.getState().switchMode("precision"));
    ids = collectIds(tree);
    expect(ids.indexOf("foods-category-filter-btn")).toBeLessThan(
      ids.indexOf("foods-camera-scan-btn"),
    );
    expect(ids.indexOf("foods-camera-scan-btn")).toBeLessThan(
      ids.indexOf("foods-voice-input-btn"),
    );
  });

  it("applies mode spacing/font/line-height tokens to HomeWidgetSection", () => {
    const store = createModesStore(memoryAdapter);
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} isRTL>
          <HomeWidgetSection testID="section-probe" title="title">
            <View testID="section-child" />
          </HomeWidgetSection>
        </Harness>,
      );
    });
    const findSection = () =>
      tree.root
        .findAllByProps({ testID: "section-probe" })
        .find((node) => node.props.style);
    let section = findSection();
    expect(section?.props.style).toMatchObject({ gap: 4, direction: "rtl" });
    let text = tree.root.findAllByType(Text)[0];
    expect(text.props.style).toMatchObject({
      textAlign: "right",
      fontSize: 16,
    });

    act(() => store.getState().switchMode("medical"));
    section = findSection();
    expect(section?.props.style).toMatchObject({ gap: 6, direction: "rtl" });
    text = tree.root.findAllByType(Text)[0];
    expect(text.props.style.fontSize).toBeGreaterThan(16);
    expect(text.props.style.lineHeight).toBeGreaterThan(16);
  });

  it("applies focus ring style only when focusRing flag is enabled", () => {
    const store = createModesStore(memoryAdapter);
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} tokenPatch={{ focusRing: true }}>
          <Overview startDate="2026-01-01" endDate="2026-01-02" />
        </Harness>,
      );
    });
    expect(
      tree.root.findByProps({ testID: "overview-quiet-toggle" }).props.style,
    ).toMatchObject({ outlineWidth: 2, outlineStyle: "solid" });

    act(() => {
      tree = TestRenderer.create(
        <Harness store={store} tokenPatch={{ focusRing: false }}>
          <Overview startDate="2026-01-01" endDate="2026-01-02" />
        </Harness>,
      );
    });
    const style = tree.root.findByProps({ testID: "overview-quiet-toggle" }).props.style;
    expect(style.outlineWidth).toBeUndefined();
  });

  it("applies mode token spacing/target floors to home DailyTargets widget", () => {
    const store = createModesStore(memoryAdapter);
    const item = {
      instanceId: "daily_t1",
      widgetId: "daily_targets.summary",
      capabilityPrefix: "daily_targets",
      source: "built_in",
      size: "full",
      visible: true,
      order: 0,
    } as unknown as LayoutItem;
    const dailyTargets = {
      tier: "standard" as const,
      tdeeKcal: 2000,
      bmrKcal: 1500,
      isDayAdjusted: false,
      dayOfWeek: "monday" as const,
      hydrationTargetMl: 2000,
    };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Harness store={store}>
          <HomeWidgetRenderer
            item={item}
            startDate="2026-01-01"
            endDate="2026-01-02"
            dailyTargets={dailyTargets}
            iconColor="#000"
            chevronName="chevron-forward"
            onDateChange={jest.fn()}
            onHideAddon={jest.fn()}
          />
        </Harness>,
      );
    });
    let card = tree.root.findByProps({ testID: "home-daily-targets-card" });
    expect(card.props.style).toMatchObject({
      direction: "ltr",
      paddingHorizontal: 12,
      paddingVertical: 8,
      minHeight: 44,
      outlineWidth: 2,
    });

    act(() => store.getState().switchMode("medical"));
    card = tree.root.findByProps({ testID: "home-daily-targets-card" });
    expect(card.props.style).toMatchObject({
      paddingHorizontal: 16,
      paddingVertical: 12,
      minHeight: 48,
      outlineWidth: 2,
    });
  });
});

function SearchField({ inputRef }: { inputRef: React.RefObject<never> }) {
  const tokens = useModeTokens();
  return (
    <SearchBarField
      currentText=""
      disabled={false}
      isDark={false}
      isFocused={false}
      isRTL={false}
      hasActiveFilter={false}
      excludedCount={0}
      showVoiceButton
      isListening={false}
      inputRef={inputRef as never}
      barMinHeight={44}
      actionSize={40}
      iconSize={20}
      fontSize={15}
      actionGap={4}
      actionOrder={tokens.context.actionPriority}
      responsiveSize={(n) => n}
      onFocus={jest.fn()}
      onBlur={jest.fn()}
      onChangeText={jest.fn()}
      onClear={jest.fn()}
      onOpenFilter={jest.fn()}
      onVoicePress={jest.fn()}
      onVoiceLongPress={jest.fn()}
    />
  );
}
