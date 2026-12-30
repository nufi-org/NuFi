import React, { Profiler } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Text } from "react-native";
import NutritionSystemScreen from "../index";
import PhysiologySection from "../components/PhysiologySection";
import ScheduleSection from "../components/ScheduleSection";
import RecommendedTierSection from "../components/RecommendedTierSection";
import { SectionErrorBoundary } from "../shared/SectionErrorBoundary";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";

const mockSearchParams: Record<string, string> = {};

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockSearchParams,
  router: { push: jest.fn() },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("react-native-safe-area-context", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return {
    SafeAreaView: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(MockView, null, children),
  };
});

jest.mock("@/src/components/ScreenView", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return function MockScreenView({ children }: { children?: React.ReactNode }) {
    return ReactActual.createElement(MockView, null, children);
  };
});

jest.mock("@/src/components/FocusHighlight", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return {
    FocusHighlightProvider: ({
      children,
      targetId,
      targetNonce,
    }: {
      children?: React.ReactNode;
      targetId?: string | null;
      targetNonce?: string | null;
    }) =>
      ReactActual.createElement(
        MockView,
        { testID: "focus-highlight-provider", targetId, targetNonce },
        children,
      ),
    FocusHighlight: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(MockView, null, children),
  };
});

jest.mock("@/src/components/BedtimePickerField", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return function MockBedtimePicker() {
    return ReactActual.createElement(MockView, { testID: "mock-bedtime" });
  };
});

jest.mock("../components/BodyFatSection", () => () => null);
jest.mock("../components/MealPreferencesSection", () => () => null);
jest.mock("../components/ProfileBedtimeCard", () => () => null);
jest.mock("../components/StandardTierSection", () => () => null);
jest.mock("../components/EnergyMacrosSection", () => () => null);
jest.mock("../components/CalibrationSection", () => () => null);
jest.mock("../components/CapabilitiesInsightsCard", () => () => null);

describe("NutritionSystemScreen flows, resilience, and render isolation", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    for (const key of Object.keys(mockSearchParams)) {
      delete mockSearchParams[key];
    }
    useNutritionSystemStore.getState().resetAll();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("navigates tiers and tabs end-to-end and reflects profile/schedule updates after remount", () => {
    const flushRaf = () => {
      act(() => {
        jest.runAllTimers();
      });
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<NutritionSystemScreen />);
    });
    flushRaf();

    // Switch to advanced tier
    act(() => {
      renderer.root.findByProps({ testID: "tier-switch-advanced" }).props.onPress();
    });
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("advanced");

    // Switch to schedule tab and change day to Monday
    act(() => {
      renderer.root
        .findByProps({ testID: "nutrition-tab-schedule" })
        .props.onPress();
    });
    expect(
      renderer.root.findByProps({ testID: "schedule-day-pill-saturday" }).props
        .accessibilityState,
    ).toEqual({ selected: true });

    act(() => {
      renderer.root
        .findByProps({ testID: "schedule-day-pill-monday" })
        .props.onPress();
    });
    expect(
      renderer.root.findByProps({ testID: "schedule-day-pill-monday" }).props
        .accessibilityState,
    ).toEqual({ selected: true });

    // Open workout drawer and verify expanded state
    act(() => {
      renderer.root
        .findByProps({ testID: "schedule-workout-toggle" })
        .props.onPress();
    });
    expect(
      renderer.root.findByProps({ testID: "schedule-workout-toggle" }).props
        .accessibilityState,
    ).toEqual({ expanded: true });

    // Update profile weight -> unmount -> remount retains state
    act(() => {
      useNutritionSystemStore.getState().updateProfile({ weightKg: 82 });
    });
    act(() => {
      renderer.unmount();
    });
    expect(useNutritionSystemStore.getState().state.profile.weightKg).toBe(82);

    act(() => {
      renderer = TestRenderer.create(<NutritionSystemScreen />);
    });
    flushRaf();
    expect(useNutritionSystemStore.getState().state.profile.weightKg).toBe(82);
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("advanced");
    act(() => renderer.unmount());
  });

  it("keeps the focus destination stable when switching tiers and re-resolves on a new focus nonce", () => {
    mockSearchParams.focusIntent = "daily_targets";
    mockSearchParams.focusTs = "focus-1";
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<NutritionSystemScreen />);
    });
    act(() => {
      jest.runAllTimers();
    });

    const provider = () =>
      renderer.root.findByProps({ testID: "focus-highlight-provider" });
    expect(provider().props.targetId).toBe("standard-targets");
    expect(provider().props.targetNonce).toBe("focus-1");

    act(() => {
      renderer
        .root
        .findByProps({ testID: "tier-switch-recommended" })
        .props.onPress();
    });
    act(() => {
      jest.runAllTimers();
    });
    expect(useNutritionSystemStore.getState().state.systemTier).toBe(
      "recommended",
    );
    expect(provider().props.targetId).toBe("standard-targets");
    expect(provider().props.targetNonce).toBe("focus-1");

    act(() => {
      renderer
        .root
        .findByProps({ testID: "tier-switch-advanced" })
        .props.onPress();
    });
    act(() => {
      jest.runAllTimers();
    });
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("advanced");
    expect(provider().props.targetId).toBe("standard-targets");
    expect(provider().props.targetNonce).toBe("focus-1");

    mockSearchParams.focusTs = "focus-2";
    act(() => {
      renderer.update(<NutritionSystemScreen />);
    });
    act(() => {
      jest.runAllTimers();
    });
    expect(provider().props.targetId).toBe("schedule-day");
    expect(provider().props.targetNonce).toBe("focus-2");
    act(() => renderer.unmount());
  });

  it("isolates PhysiologySection metadata edits from forcing ScheduleSection re-renders", () => {
    let physiologyRenders = 0;
    let scheduleRenders = 0;
    let recommendedRenders = 0;

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <>
          <Profiler
            id="physiology"
            onRender={() => {
              physiologyRenders += 1;
            }}
          >
            <PhysiologySection />
          </Profiler>
          <Profiler
            id="schedule"
            onRender={() => {
              scheduleRenders += 1;
            }}
          >
            <ScheduleSection />
          </Profiler>
          <Profiler
            id="recommended"
            onRender={() => {
              recommendedRenders += 1;
            }}
          >
            <RecommendedTierSection />
          </Profiler>
        </>,
      );
    });

    const beforePhys = physiologyRenders;
    const beforeSched = scheduleRenders;
    const beforeRec = recommendedRenders;

    // Update Physiology-only water log (neither Schedule nor Recommended subscribes to dailyWaterLoggedMl)
    act(() => {
      useNutritionSystemStore.getState().updateProfile({ dailyWaterLoggedMl: 1850 });
    });

    expect(physiologyRenders).toBeGreaterThan(beforePhys);
    expect(scheduleRenders).toBe(beforeSched);
    expect(recommendedRenders).toBe(beforeRec);

    // Update labResults (recomputes bodyComp/recommended tier summaries, still must NOT churn ScheduleSection)
    const afterWaterPhys = physiologyRenders;
    act(() => {
      useNutritionSystemStore
        .getState()
        .updateProfile({ labResults: "Ferritin 45 ng/mL" });
    });
    expect(physiologyRenders).toBeGreaterThan(afterWaterPhys);
    expect(scheduleRenders).toBe(beforeSched);

    act(() => renderer.unmount());
  });

  it("recovers from section render errors via retry and resetKey changes", () => {
    const consoleSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    let shouldThrow = true;
    const FlakyChild = () => {
      if (shouldThrow) throw new Error("Boom");
      return <Text testID="recovered">{String("OK")}</Text>;
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <SectionErrorBoundary resetKey="k1" testID="eb-test">
          <FlakyChild />
        </SectionErrorBoundary>,
      );
    });

    expect(
      renderer.root.findAllByProps({ testID: "eb-test" }).length,
    ).toBeGreaterThan(0);

    // Retry while still throwing stays in fallback safely
    shouldThrow = false;
    act(() => {
      renderer.root.findByProps({ testID: "eb-test-retry" }).props.onPress();
    });
    expect(
      renderer.root.findAllByProps({ testID: "recovered" }).length,
    ).toBeGreaterThan(0);

    // Trigger error again and verify resetKey clears it
    shouldThrow = true;
    act(() => {
      renderer.update(
        <SectionErrorBoundary resetKey="k2" testID="eb-test">
          <FlakyChild />
        </SectionErrorBoundary>,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "eb-test" }).length,
    ).toBeGreaterThan(0);

    shouldThrow = false;
    act(() => {
      renderer.update(
        <SectionErrorBoundary resetKey="k3" testID="eb-test">
          <FlakyChild />
        </SectionErrorBoundary>,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "recovered" }).length,
    ).toBeGreaterThan(0);

    consoleSpy.mockRestore();
    act(() => renderer.unmount());
  });
});
