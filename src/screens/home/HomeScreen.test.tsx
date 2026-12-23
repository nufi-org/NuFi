import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  HomeWidgetRenderer,
  type HomeDailyTargetsSummary,
} from "./HomeWidgetRenderer";
import { useHomeScreen } from "./useHomeScreen";

const mockInitializeForDay = jest.fn();
const mockRemoveItem = jest.fn();
const mockHydrate = jest.fn();
const mockSyncUsageSignals = jest.fn();
const mockRouterPush = jest.fn();

const mockUseEffect = React.useEffect;
const mockCreateComponent = (name: string) => {
  const MockComponent = (props: Record<string, unknown>): React.ReactElement =>
    React.createElement(name, props);
  MockComponent.displayName = name;
  return MockComponent;
};

let mockSearchParams: Record<string, string | string[] | undefined> = {};
let mockCustomizationState = {
  isEditing: false,
  layouts: {
    home: [
      {
        instanceId: "i1",
        widgetId: "calories_summary.overview",
        visible: true,
        size: "full",
      },
    ] as LayoutItem[],
  },
  draftLayouts: {
    home: [
      {
        instanceId: "i2",
        widgetId: "meals_tracker.list",
        visible: true,
        size: "full",
      },
    ] as LayoutItem[],
  },
  removeItem: mockRemoveItem,
};

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockRouterPush(...args),
  },
  useFocusEffect: (cb: () => (() => void) | void) => {
    mockUseEffect(() => cb(), [cb]);
  },
  useLocalSearchParams: () => mockSearchParams,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) =>
    mockCreateComponent("MockIonicons")(props),
}));

jest.mock("@/src/context/EntryTimestampContext", () => ({
  useEntryTimestamp: () => ({
    initializeForDay: mockInitializeForDay,
  }),
}));

jest.mock("@/src/store/customizationStore", () => ({
  useCustomizationStore: (
    selector: (s: typeof mockCustomizationState) => unknown,
  ) => selector(mockCustomizationState),
}));

jest.mock("@/src/screens/customization/builtInRegistry", () => ({
  getBuiltInWidgets: jest.fn(() => []),
  getUnifiedWidgetRegistry: jest.fn(async () => []),
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  readAppUsageSignalsFromStorage: jest.fn(() => ({
    mealsLoggedDays: 0,
    waterLoggedDays: 0,
  })),
  useNutritionSystemStore: (
    selector: (s: {
      state: { updatedAt: string };
      plan: Record<string, unknown>;
      usageSignalsRevision: number;
      hydrate: typeof mockHydrate;
      syncUsageSignals: typeof mockSyncUsageSignals;
    }) => unknown,
  ) =>
    selector({
      state: { updatedAt: "2026-12-23T00:00:00.000Z" },
      plan: {},
      usageSignalsRevision: 0,
      hydrate: mockHydrate,
      syncUsageSignals: mockSyncUsageSignals,
    }),
}));

jest.mock("@/src/utils/nutritionSystem", () => ({
  evaluateNutritionCapabilities: jest.fn(() => ({ tier: "standard" })),
  resolveActiveDailyTargets: jest.fn(() => ({
    tier: "standard",
    tdeeKcal: 2400,
    bmrKcal: 1700,
    isDayAdjusted: false,
    dayOfWeek: "wednesday",
    hydrationTargetMl: 2600,
  })),
}));

jest.mock("@/src/utils/navigation/focusTarget", () => ({
  buildFocusNonce: () => "nonce-1",
  getFirstParam: (val?: string | string[]) =>
    Array.isArray(val) ? val[0] : val,
  resolveHomeFocusSection: (val?: string | string[]) =>
    Array.isArray(val) ? val[0] : val,
}));

jest.mock("@/src/components/AIRecommendation", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockAiRecommendation")(props),
}));
jest.mock("@/src/components/DailyTips", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockDailyTips")(props),
}));
jest.mock("@/src/components/DatePickerSlider", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockDatePickerSlider")(props),
}));
jest.mock("@/src/components/DynamicAddonRenderer", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockDynamicAddonRenderer")(props),
}));
jest.mock("@/src/components/FocusHighlight", () => ({
  FocusHighlight: (props: Record<string, unknown>) =>
    mockCreateComponent("MockFocusHighlight")(props),
}));
jest.mock("@/src/components/IconButton", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockIconButton")(props),
}));
jest.mock("@/src/components/Meals", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockMeals")(props),
}));
jest.mock("@/src/components/NumberSelector", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockNumberSelector")(props),
}));
jest.mock("@/src/components/Overview", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockOverview")(props),
}));
jest.mock("@/src/components/VoiceMicButton", () => ({
  VoiceMicButton: (props: Record<string, unknown>) =>
    mockCreateComponent("MockVoiceMicButton")(props),
}));
jest.mock("@/src/components/WaterOverview", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockWaterOverview")(props),
}));
jest.mock("./components/HomeNutritionInsightsCard", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    mockCreateComponent("MockHomeNutritionInsightsCard")(props),
}));

const sampleTargets: HomeDailyTargetsSummary = {
  tier: "standard",
  tdeeKcal: 2400,
  bmrKcal: 1700,
  isDayAdjusted: false,
  dayOfWeek: "wednesday",
  hydrationTargetMl: 2600,
};

const makeItem = (widgetId: string, instanceId = "inst-1"): LayoutItem =>
  ({
    instanceId,
    widgetId,
    visible: true,
    size: "full",
  }) as LayoutItem;

describe("HomeWidgetRenderer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders all built-in home widgets mapped by widgetId with specific props", () => {
    const cases: { widgetId: string; expectedType: string }[] = [
      { widgetId: "navigation.meal_history", expectedType: "MockIconButton" },
      { widgetId: "addons_store.shortcut", expectedType: "MockIconButton" },
      {
        widgetId: "calendar_selector.slider",
        expectedType: "MockDatePickerSlider",
      },
      { widgetId: "calories_summary.overview", expectedType: "MockOverview" },
      {
        widgetId: "nutrition_insights.card",
        expectedType: "MockHomeNutritionInsightsCard",
      },
      { widgetId: "meals_tracker.list", expectedType: "MockMeals" },
      { widgetId: "water_tracker.overview", expectedType: "MockWaterOverview" },
      {
        widgetId: "weight_tracker.selector",
        expectedType: "MockNumberSelector",
      },
      { widgetId: "daily_tips.cards", expectedType: "MockDailyTips" },
      {
        widgetId: "voice_input.floating_mic",
        expectedType: "MockVoiceMicButton",
      },
      { widgetId: "recommendation.ai", expectedType: "MockAiRecommendation" },
    ];

    for (const { widgetId, expectedType } of cases) {
      let renderer!: ReactTestRenderer;
      act(() => {
        renderer = create(
          <HomeWidgetRenderer
            item={makeItem(widgetId)}
            startDate="2026-12-20"
            endDate="2026-12-20"
            dailyTargets={sampleTargets}
            iconColor="black"
            chevronName="chevron-forward"
            onDateChange={jest.fn()}
            onHideAddon={jest.fn()}
          />,
        );
      });
      expect(renderer.root.findAllByType(expectedType as never)).toHaveLength(
        1,
      );
      act(() => {
        renderer.unmount();
      });
    }
  });

  it("renders dailyTargets card and routes to nutritionSystem when pressed", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <HomeWidgetRenderer
          item={makeItem("daily_targets.summary")}
          startDate="2026-12-20"
          endDate="2026-12-20"
          dailyTargets={{
            ...sampleTargets,
            isDayAdjusted: true,
            dayOfWeek: "monday",
          }}
          iconColor="black"
          chevronName="chevron-forward"
          onDateChange={jest.fn()}
          onHideAddon={jest.fn()}
        />,
      );
    });

    const card = renderer.root.findByProps({
      testID: "home-daily-targets-card",
    });
    act(() => {
      card.props.onPress();
    });

    expect(mockRouterPush).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
        params: expect.objectContaining({
          focusIntent: "day_schedule",
          focusDay: "monday",
        }),
      }),
    );

    act(() => {
      renderer.unmount();
    });
  });

  it("renders DynamicAddonRenderer for installed addons and returns null for unknown widgetIds", () => {
    const onHideAddon = jest.fn();
    const addonDescriptor = {
      id: "addon.custom",
      installedWidget: { id: "addon.custom", name: "Custom" },
    } as unknown as CustomizableWidget;

    let addonRenderer!: ReactTestRenderer;
    act(() => {
      addonRenderer = create(
        <HomeWidgetRenderer
          item={makeItem("addon.custom", "inst-addon")}
          descriptor={addonDescriptor}
          startDate="2026-12-20"
          endDate="2026-12-20"
          dailyTargets={sampleTargets}
          iconColor="black"
          chevronName="chevron-forward"
          onDateChange={jest.fn()}
          onHideAddon={onHideAddon}
        />,
      );
    });

    const addonEl = addonRenderer.root.findByType(
      "MockDynamicAddonRenderer" as never,
    );
    act(() => {
      addonEl.props.onHide();
    });
    expect(onHideAddon).toHaveBeenCalledWith("inst-addon");
    act(() => {
      addonRenderer.unmount();
    });

    let unknownRenderer!: ReactTestRenderer;
    act(() => {
      unknownRenderer = create(
        <HomeWidgetRenderer
          item={makeItem("unknown.widget.id")}
          startDate="2026-12-20"
          endDate="2026-12-20"
          dailyTargets={sampleTargets}
          iconColor="black"
          chevronName="chevron-forward"
          onDateChange={jest.fn()}
          onHideAddon={jest.fn()}
        />,
      );
    });
    expect(unknownRenderer.toJSON()).toBeNull();
    act(() => {
      unknownRenderer.unmount();
    });
  });
});

describe("useHomeScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = {};
    mockCustomizationState = {
      ...mockCustomizationState,
      isEditing: false,
    };
  });

  it("updates selectedDateRange and syncs EntryTimestampContext on handleDateChange", () => {
    let latest!: ReturnType<typeof useHomeScreen>;
    const Harness = () => {
      latest = useHomeScreen();
      return null;
    };

    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(React.createElement(Harness));
    });

    const firstHandler = latest.handleDateChange;
    act(() => {
      latest.handleDateChange(new Date(2026, 11, 15, 10, 30));
    });

    expect(latest.selectedDateRange).toEqual({
      startDate: "2026-12-15",
      endDate: "2026-12-15",
    });
    expect(mockInitializeForDay).toHaveBeenCalledWith("2026-12-15");
    expect(latest.handleDateChange).toBe(firstHandler);

    // Invalid Date is safely ignored
    mockInitializeForDay.mockClear();
    act(() => {
      latest.handleDateChange(new Date("invalid-date"));
    });
    expect(latest.selectedDateRange.startDate).toBe("2026-12-15");
    expect(mockInitializeForDay).not.toHaveBeenCalled();

    act(() => {
      renderer.unmount();
    });
  });

  it("uses draftLayouts when customize=1 and store isEditing", () => {
    mockSearchParams = { customize: "1" };
    mockCustomizationState = {
      ...mockCustomizationState,
      isEditing: true,
    };

    let latest!: ReturnType<typeof useHomeScreen>;
    const Harness = () => {
      latest = useHomeScreen();
      return null;
    };

    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(React.createElement(Harness));
    });

    expect(latest.isEditMode).toBe(true);
    expect(latest.layout).toEqual(mockCustomizationState.draftLayouts.home);

    act(() => {
      renderer.unmount();
    });
  });
});
