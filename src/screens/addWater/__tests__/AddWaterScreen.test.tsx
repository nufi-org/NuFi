import React from "react";
import { AccessibilityInfo } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";
import AddWater from "../index";
import {
  OVERFLOW_COOLDOWN_MS,
  RESTORE_FEEDBACK_MS,
  recordSessionLoggedVessel,
  resetSessionWaterMemory,
} from "../waterLoggingLogic";
import {
  clearWaterVesselPreferences,
  recordValidCommittedVesselLog,
} from "../waterVesselCustomization";

let mockDir: "ltr" | "rtl" = "ltr";
const mockMutate = jest.fn();
const mockRouterBack = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    back: () => mockRouterBack(),
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/src/query/hooks/useAddWater", () => ({
  __esModule: true,
  default: () => ({
    mutate: (payload: unknown) => mockMutate(payload),
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number>) => {
      if (!params) return key;
      return `${key}:${JSON.stringify(params)}`;
    },
    i18n: {
      language: mockDir === "rtl" ? "ar" : "en",
      dir: () => mockDir,
    },
  }),
}));

jest.mock("@/src/components/ConsumedAtChip", () => ({
  ConsumedAtChip: ({ testID }: { testID?: string }) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, { testID });
  },
}));

jest.mock("react-native-svg", () => {
  const ReactActual = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  const make = (name: string) => {
    const Comp = ({ children, ...rest }: { children?: React.ReactNode }) =>
      ReactActual.createElement(View, { ...rest, "data-svg": name }, children);
    Comp.displayName = name;
    return Comp;
  };
  return {
    __esModule: true,
    default: make("Svg"),
    Svg: make("Svg"),
    Path: make("Path"),
    Rect: make("Rect"),
    Defs: make("Defs"),
    ClipPath: make("ClipPath"),
    LinearGradient: make("LinearGradient"),
    Stop: make("Stop"),
  };
});

const mountedRenderers: TestRenderer.ReactTestRenderer[] = [];

const mountScreen = () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <EntryTimestampProvider>
        <AddWater />
      </EntryTimestampProvider>,
    );
  });
  mountedRenderers.push(renderer);
  return renderer;
};

const findByTestId = (
  renderer: TestRenderer.ReactTestRenderer,
  testID: string,
) => renderer.root.findByProps({ testID });

const queryByTestId = (
  renderer: TestRenderer.ReactTestRenderer,
  testID: string,
) => {
  const found = renderer.root.findAllByProps({ testID });
  return found.length > 0 ? found[0] : null;
};

describe("AddWater screen", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockDir = "ltr";
    resetSessionWaterMemory();
    clearWaterVesselPreferences();
    const origSpring = jest.requireActual("react-native").Animated.spring;
    const origTiming = jest.requireActual("react-native").Animated.timing;
    const { Animated } = jest.requireActual("react-native");
    jest.spyOn(Animated, "spring").mockImplementation((val, cfg) =>
      origSpring(val, { ...(cfg as object), useNativeDriver: false }),
    );
    jest.spyOn(Animated, "timing").mockImplementation((val, cfg) =>
      origTiming(val, { ...(cfg as object), useNativeDriver: false }),
    );
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockReturnValue(new Promise<boolean>(() => {}));
    jest
      .spyOn(AccessibilityInfo, "addEventListener")
      .mockReturnValue({ remove: jest.fn() } as never);
  });

  afterEach(() => {
    while (mountedRenderers.length > 0) {
      const renderer = mountedRenderers.pop();
      act(() => {
        renderer?.unmount();
      });
    }
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    resetSessionWaterMemory();
    clearWaterVesselPreferences();
  });

  it("preserves the existing time picker chip and always shows multi-stage guidance", () => {
    const renderer = mountScreen();
    expect(findByTestId(renderer, "add-water-consumed-at-chip")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-multistage-guidance")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-cups-stage")).toBeTruthy();
  });

  it("rejects NaN, zero, and negative manual inputs without corrupting the last valid snapshot", () => {
    const renderer = mountScreen();
    const input = findByTestId(renderer, "add-water-manual-input");

    // Establish valid snapshot (250 ml)
    act(() => {
      input.props.onChangeText("250");
    });
    expect(queryByTestId(renderer, "add-water-validation-error")).toBeNull();

    // Invalid inputs
    for (const bad of ["abc", "0", "-50"]) {
      act(() => {
        input.props.onChangeText(bad);
      });
      expect(findByTestId(renderer, "add-water-validation-error")).toBeTruthy();
    }

    // Undo/Cancel restores last valid 250 ml snapshot
    act(() => {
      findByTestId(renderer, "add-water-undo-cancel-btn").props.onPress();
    });
    expect(findByTestId(renderer, "add-water-manual-input").props.value).toBe("250");
    expect(findByTestId(renderer, "add-water-restore-feedback")).toBeTruthy();
  });

  it("auto-promotes hero vessel on manual overflow past cup capacity and reverts cleanly", () => {
    const renderer = mountScreen();
    const input = findByTestId(renderer, "add-water-manual-input");

    // Starts on standard_glass (250 ml)
    expect(findByTestId(renderer, "add-water-center-marker-standard_glass")).toBeTruthy();

    // Entering 650 ml auto-promotes to sports_bottle (700 ml)
    act(() => {
      input.props.onChangeText("650");
    });
    expect(findByTestId(renderer, "add-water-center-marker-sports_bottle")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-autoswap-chip")).toBeTruthy();

    // Compact revert button returns to standard_glass
    act(() => {
      findByTestId(renderer, "add-water-autoswap-revert-btn").props.onPress();
    });
    expect(findByTestId(renderer, "add-water-center-marker-standard_glass")).toBeTruthy();
    expect(queryByTestId(renderer, "add-water-autoswap-chip")).toBeNull();
  });

  it("swaps tapped side cup into hero center and adapts scale ticks on vessel and unit switches", () => {
    const renderer = mountScreen();

    // Swap liter_bottle into center
    act(() => {
      findByTestId(renderer, "add-water-side-cup-liter_bottle").props.onPress();
    });
    expect(findByTestId(renderer, "add-water-center-marker-liter_bottle")).toBeTruthy();
    // Previous center vessel (standard_glass) now lives in the side strip
    expect(findByTestId(renderer, "add-water-side-cup-standard_glass")).toBeTruthy();

    // Top scale tick reflects 1000 ml
    const mlMaxTick = findByTestId(renderer, "add-water-scale-tick-4");
    expect(mlMaxTick.findAllByProps({ children: "1000" }).length).toBeGreaterThan(0);

    // Switch to oz -> tick updates dynamically to 33.8 without mutating canonical ml
    act(() => {
      findByTestId(renderer, "add-water-unit-oz").props.onPress();
    });
    const ozMaxTick = findByTestId(renderer, "add-water-scale-tick-4");
    expect(ozMaxTick.findAllByProps({ children: "33.8" }).length).toBeGreaterThan(0);
  });

  it("handles >2500 ml extreme overflow: hides cups, renders overlay, enforces 4500ms red inert Save cooldown, then enables Save", () => {
    const renderer = mountScreen();
    const input = findByTestId(renderer, "add-water-manual-input");

    // First enter valid 300 ml
    act(() => {
      input.props.onChangeText("300");
    });

    // Now enter extreme overflow 3000 ml
    act(() => {
      input.props.onChangeText("3000");
    });

    // Cups hidden from view and accessibility trees
    expect(queryByTestId(renderer, "add-water-cups-stage")).toBeNull();
    // Translucent rising overlay & overflow warning visible
    expect(findByTestId(renderer, "add-water-overflow-overlay")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-overflow-warning")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-cooldown-label")).toBeTruthy();

    // Save button is red, disabled, and strictly no-op during cooldown
    const saveDuring = findByTestId(renderer, "add-water-submit-btn");
    expect(saveDuring.props.disabled).toBe(true);
    expect(saveDuring.props.className).toContain("bg-red-600");
    act(() => {
      saveDuring.props.onPress();
    });
    expect(mockMutate).not.toHaveBeenCalled();

    // After full 4500ms cooldown, Save button returns to normal state and works
    act(() => {
      jest.advanceTimersByTime(OVERFLOW_COOLDOWN_MS);
    });
    const saveAfter = findByTestId(renderer, "add-water-submit-btn");
    expect(saveAfter.props.disabled).toBe(false);
    expect(saveAfter.props.className).toContain("bg-sky-600");

    act(() => {
      saveAfter.props.onPress();
    });
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 3000 }),
    );
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("clears cooldown, overlay, and red Save state immediately when edited back to <= 2500 ml", () => {
    const renderer = mountScreen();
    const input = findByTestId(renderer, "add-water-manual-input");

    act(() => {
      input.props.onChangeText("2800");
    });
    expect(findByTestId(renderer, "add-water-overflow-overlay")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-submit-btn").props.disabled).toBe(true);

    act(() => {
      input.props.onChangeText("2500");
    });
    expect(queryByTestId(renderer, "add-water-overflow-overlay")).toBeNull();
    expect(queryByTestId(renderer, "add-water-overflow-warning")).toBeNull();
    expect(findByTestId(renderer, "add-water-cups-stage")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-submit-btn").props.disabled).toBe(false);
  });

  it("keeps Undo/Cancel active during cooldown, restores last valid snapshot, clears timers, and auto-dismisses micro-feedback", () => {
    const renderer = mountScreen();
    const input = findByTestId(renderer, "add-water-manual-input");

    // Establish valid 480 ml state (auto-swaps to tumbler)
    act(() => {
      input.props.onChangeText("480");
    });
    expect(findByTestId(renderer, "add-water-center-marker-tumbler")).toBeTruthy();

    // Trigger extreme overflow 3200 ml
    act(() => {
      input.props.onChangeText("3200");
    });
    expect(findByTestId(renderer, "add-water-overflow-overlay")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-submit-btn").props.disabled).toBe(true);

    // Undo/Cancel MUST remain enabled during cooldown
    const undoBtn = findByTestId(renderer, "add-water-undo-cancel-btn");
    expect(undoBtn.props.accessibilityState).toEqual({ disabled: false });

    act(() => {
      undoBtn.props.onPress();
    });

    // Restores 480 ml, tumbler vessel, clears overflow & cooldown, returns Save to normal
    expect(findByTestId(renderer, "add-water-manual-input").props.value).toBe("480");
    expect(findByTestId(renderer, "add-water-center-marker-tumbler")).toBeTruthy();
    expect(queryByTestId(renderer, "add-water-overflow-overlay")).toBeNull();
    expect(queryByTestId(renderer, "add-water-cooldown-label")).toBeNull();
    expect(findByTestId(renderer, "add-water-submit-btn").props.disabled).toBe(false);
    expect(findByTestId(renderer, "add-water-restore-feedback")).toBeTruthy();

    // Auto-dismisses micro-feedback after deterministic duration
    act(() => {
      jest.advanceTimersByTime(RESTORE_FEEDBACK_MS);
    });
    expect(queryByTestId(renderer, "add-water-restore-feedback")).toBeNull();
  });

  it("auto-selects from frequent valid committed logs and falls back to session hero when no pin or frequent log exists", () => {
    // 1. Committed valid log promotes ceramic_mug via frequent-log auto-selection
    const first = mountScreen();
    act(() => {
      findByTestId(first, "add-water-side-cup-ceramic_mug").props.onPress();
      findByTestId(first, "add-water-full-btn").props.onPress();
    });
    act(() => {
      findByTestId(first, "add-water-submit-btn").props.onPress();
    });
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 330 }),
    );

    const second = mountScreen();
    expect(findByTestId(second, "add-water-center-marker-ceramic_mug")).toBeTruthy();
    expect(findByTestId(second, "add-water-frequent-badge")).toBeTruthy();

    // 2. When local preferences are clear, pure in-session vessel preference wins
    clearWaterVesselPreferences();
    recordSessionLoggedVessel("sports_bottle");
    const third = mountScreen();
    expect(findByTestId(third, "add-water-center-marker-sports_bottle")).toBeTruthy();
    expect(findByTestId(third, "add-water-session-badge")).toBeTruthy();
  });

  it("supports RTL layout without altering vessel IDs or capacities", () => {
    mockDir = "rtl";
    const renderer = mountScreen();
    expect(findByTestId(renderer, "add-water-side-strip")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-center-marker-standard_glass")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-side-cup-pitcher")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-side-cup-small_glass")).toBeTruthy();
  });

  it("saves customization as a brand-new custom cup keeping original preset intact, shows all cups without horizontal scroll, and supports editing/deleting custom cups", () => {
    const first = mountScreen();

    // Main Add Water screen has NO inline customization panel and NO horizontal ScrollView in vessel strip
    expect(queryByTestId(first, "add-water-customize-panel")).toBeNull();
    expect(queryByTestId(first, "add-water-customize-studio")).toBeNull();
    const strip = findByTestId(first, "add-water-side-strip");
    expect(strip.findAllByProps({ horizontal: true }).length).toBe(0);

    // Enter 180 ml in main screen -> must remain untouched while customizing in studio
    act(() => {
      findByTestId(first, "add-water-manual-input").props.onChangeText("180");
    });

    // Open dedicated customization studio
    act(() => {
      findByTestId(first, "add-water-customize-toggle-btn").props.onPress();
    });
    expect(findByTestId(first, "add-water-customize-studio")).toBeTruthy();

    // Switch starting template via compact picker to ceramic_mug (330 ml)
    act(() => {
      findByTestId(first, "add-water-template-switcher-btn").props.onPress();
    });
    expect(findByTestId(first, "add-water-template-picker")).toBeTruthy();
    act(() => {
      findByTestId(first, "add-water-template-ceramic_mug").props.onPress();
    });
    expect(queryByTestId(first, "add-water-template-picker")).toBeNull();

    // Direct drag on top-right handle widens mouth WITHOUT changing water volume
    const beforeTopDrag = findByTestId(first, "add-water-shape-topWidthPct-val")
      .props.children;
    const topRightHandle = findByTestId(first, "add-water-drag-handle-top_right");
    act(() => {
      topRightHandle.props.onResponderGrant({
        nativeEvent: { pageX: 100, pageY: 100 },
      });
      topRightHandle.props.onResponderMove({
        nativeEvent: { pageX: 130, pageY: 100 },
      });
      topRightHandle.props.onResponderRelease();
    });
    const afterTopDrag = findByTestId(first, "add-water-shape-topWidthPct-val")
      .props.children;
    expect(afterTopDrag).not.toBe(beforeTopDrag);

    // Set custom name, capacity (400 ml), and straw accent
    act(() => {
      findByTestId(first, "add-water-custom-name-input").props.onChangeText(
        "Morning Mug",
      );
      findByTestId(first, "add-water-capacity-input").props.onChangeText("400");
      findByTestId(first, "add-water-accent-straw").props.onPress();
    });
    act(() => {
      findByTestId(first, "add-water-capacity-apply-btn").props.onPress();
    });

    // Save as a BRAND-NEW custom cup!
    act(() => {
      findByTestId(first, "add-water-studio-save-new-btn").props.onPress();
    });
    expect(queryByTestId(first, "add-water-customize-studio")).toBeNull();

    // Still 180 ml after reshaping in studio!
    expect(findByTestId(first, "add-water-manual-input").props.value).toBe("180");

    // Original ceramic_mug preset MUST STILL EXIST intact (330 ml)!
    expect(findByTestId(first, "add-water-side-cup-ceramic_mug")).toBeTruthy();
    // Active hero is now the NEW custom cup (400 ml scale tick)!
    expect(
      findByTestId(first, "add-water-scale-tick-4").findAllByProps({
        children: "400",
      }).length,
    ).toBeGreaterThan(0);

    // Pin the new custom cup on main screen
    act(() => {
      findByTestId(first, "add-water-pin-preferred-btn").props.onPress();
    });

    // Remount -> custom cup persists AND stays pinned AND original ceramic_mug is untouched
    const second = mountScreen();
    expect(findByTestId(second, "add-water-side-cup-ceramic_mug")).toBeTruthy();
    expect(findByTestId(second, "add-water-pinned-badge")).toBeTruthy();
    expect(
      findByTestId(second, "add-water-scale-tick-4").findAllByProps({
        children: "400",
      }).length,
    ).toBeGreaterThan(0);

    // Re-open studio on the custom cup -> delete action is available & restores safely
    act(() => {
      findByTestId(second, "add-water-customize-toggle-btn").props.onPress();
    });
    act(() => {
      findByTestId(second, "add-water-studio-delete-btn").props.onPress();
    });
    expect(queryByTestId(second, "add-water-customize-studio")).toBeNull();
    expect(
      findByTestId(second, "add-water-center-marker-standard_glass"),
    ).toBeTruthy();
    expect(findByTestId(second, "add-water-side-cup-ceramic_mug")).toBeTruthy();
  });

  it("prioritizes pinned preferred vessel over frequent valid logs and session hero", () => {
    // Seed frequent valid logs for pitcher
    recordValidCommittedVesselLog("pitcher", 1750);
    recordValidCommittedVesselLog("pitcher", 1750);
    // Overflow >2500 ml must be ignored
    recordValidCommittedVesselLog("small_glass", 3000);

    const fromFrequent = mountScreen();
    expect(findByTestId(fromFrequent, "add-water-center-marker-pitcher")).toBeTruthy();
    expect(findByTestId(fromFrequent, "add-water-frequent-badge")).toBeTruthy();

    // Now pin tumbler -> pinned takes priority over frequent pitcher on remount
    act(() => {
      findByTestId(fromFrequent, "add-water-side-cup-tumbler").props.onPress();
    });
    act(() => {
      findByTestId(fromFrequent, "add-water-pin-preferred-btn").props.onPress();
    });

    const fromPinned = mountScreen();
    expect(findByTestId(fromPinned, "add-water-center-marker-tumbler")).toBeTruthy();
    expect(findByTestId(fromPinned, "add-water-pinned-badge")).toBeTruthy();
  });

  it("triggers overflow cooldown accurately from oz manual input (>2500 ml) and restores last valid draft on Undo/Cancel", () => {
    const renderer = mountScreen();

    // Switch to oz
    act(() => {
      findByTestId(renderer, "add-water-unit-oz").props.onPress();
    });
    const input = findByTestId(renderer, "add-water-manual-input");

    // 10 oz = ~296 ml (valid snapshot)
    act(() => {
      input.props.onChangeText("10");
    });
    expect(queryByTestId(renderer, "add-water-overflow-overlay")).toBeNull();

    // 90 oz = ~2662 ml (>2500 ml extreme overflow!)
    act(() => {
      input.props.onChangeText("90");
    });
    expect(findByTestId(renderer, "add-water-overflow-overlay")).toBeTruthy();
    expect(queryByTestId(renderer, "add-water-cups-stage")).toBeNull();
    expect(findByTestId(renderer, "add-water-submit-btn").props.disabled).toBe(true);

    // Undo/Cancel stays active during cooldown and restores last valid ~296 ml (10 oz)
    act(() => {
      findByTestId(renderer, "add-water-undo-cancel-btn").props.onPress();
    });
    expect(queryByTestId(renderer, "add-water-overflow-overlay")).toBeNull();
    expect(findByTestId(renderer, "add-water-cups-stage")).toBeTruthy();
    expect(findByTestId(renderer, "add-water-submit-btn").props.disabled).toBe(false);
    expect(findByTestId(renderer, "add-water-manual-input").props.value).toBe("10");
    expect(findByTestId(renderer, "add-water-restore-feedback")).toBeTruthy();
  });
});
