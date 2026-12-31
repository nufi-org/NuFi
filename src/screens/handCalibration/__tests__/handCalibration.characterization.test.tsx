import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import Storage from "@/src/storage";
import { createDefaultHandCalibrationSession } from "@/src/utils/handCalibration";
import { transitionCalibrationSession } from "../calibrationActions";
import DefaultHandCalibrationScreen, {
  HandCalibrationScreen,
} from "../index";

const mockRouterBack = jest.fn();
const mockRouterNavigate = jest.fn();
const mockRouterReplace = jest.fn();
const mockRouterCanGoBack = jest.fn(() => false);
const mockNavCanGoBack = jest.fn(() => false);
const mockNavGoBack = jest.fn();
const mockNavDispatch = jest.fn();
let mockDir: "rtl" | "ltr" = "ltr";

jest.mock("expo-router", () => ({
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    navigate: (...args: unknown[]) => mockRouterNavigate(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
    setParams: () => undefined,
    canGoBack: () => mockRouterCanGoBack(),
  },
  useGlobalSearchParams: () => ({}),
  useLocalSearchParams: () => ({}),
  useSegments: () => ["(auth)", "(tabs)", "(profile)", "handCalibration"],
  useNavigation: () => ({
    canGoBack: () => mockNavCanGoBack(),
    goBack: () => mockNavGoBack(),
    dispatch: (...args: unknown[]) => mockNavDispatch(...args),
  }),
}));

jest.mock("react-native-safe-area-context", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    SafeAreaView: ({ children, ...rest }: { children?: React.ReactNode }) =>
      mockReact.createElement("SafeAreaView", rest, children),
    useSafeAreaInsets: () => ({ top: 10, right: 0, bottom: 12, left: 0 }),
  };
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { dir: () => mockDir },
  }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@expo/vector-icons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      mockReact.createElement("Ionicons", props),
  };
});

jest.mock("@/src/components/FocusHighlight", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    FocusHighlightProvider: ({ children }: { children?: React.ReactNode }) =>
      mockReact.createElement(mockReact.Fragment, null, children),
    FocusHighlight: ({ children }: { children?: React.ReactNode }) =>
      mockReact.createElement(mockReact.Fragment, null, children),
  };
});

jest.mock("@/src/storage", () => {
  const box: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn((key: string) => box[key] ?? null),
      setItem: jest.fn((key: string, val: string) => {
        box[key] = val;
      }),
      removeItem: jest.fn((key: string) => {
        delete box[key];
      }),
    },
  };
});

const mockResolveBackPlan = jest.fn(() => ({
  type: "replace_fallback",
  target: "/(auth)/(tabs)/(profile)",
}));
const mockPopVisitedRoute = jest.fn();

jest.mock("@/src/utils/navigation/routeOrigin", () => {
  const actualRouteOrigin = jest.requireActual(
    "@/src/utils/navigation/routeOrigin",
  );
  return {
    ...actualRouteOrigin,
    buildRouteHref: () => "/(auth)/(tabs)/(profile)/handCalibration",
    popVisitedRoute: (...args: unknown[]) => mockPopVisitedRoute(...args),
    resolveBackPlan: () => mockResolveBackPlan(),
  };
});

jest.mock("../CardCalibrationStage", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    CardCalibrationStage: (props: Record<string, unknown>) =>
      mockReact.createElement("CardCalibrationStage", props),
  };
});

jest.mock("../HandMeasurementStage", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    HandMeasurementStage: (props: Record<string, unknown>) =>
      mockReact.createElement("HandMeasurementStage", props),
  };
});

jest.mock("../DiagnosticsPanel", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    DiagnosticsPanel: (props: Record<string, unknown>) =>
      mockReact.createElement("DiagnosticsPanel", props),
  };
});

jest.mock("../ProfileAndShadowPanel", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    ProfileAndShadowPanel: (props: Record<string, unknown>) =>
      mockReact.createElement("ProfileAndShadowPanel", props),
  };
});

describe("HandCalibrationScreen characterization", () => {
  it("preserves the screen's named and default exports", () => {
    expect(DefaultHandCalibrationScreen).toBe(HandCalibrationScreen);
  });

  const mountedTrees: ReactTestRenderer[] = [];

  beforeEach(() => {
    jest.clearAllMocks();
    mockDir = "ltr";
  });

  afterEach(async () => {
    while (mountedTrees.length > 0) {
      const t = mountedTrees.pop();
      if (t) {
        await act(async () => {
          t.unmount();
        });
      }
    }
  });

  it.each(["ltr", "rtl"] as const)(
    "keeps translated accessible controls available in %s layouts",
    async (direction) => {
      mockDir = direction;
      let tree!: ReactTestRenderer;
      await act(async () => {
        tree = create(<HandCalibrationScreen />);
      });
      mountedTrees.push(tree);

      const backButton = tree.root.findByProps({
        accessibilityLabel: "handCalibration.common.back",
      });
      const settingsButton = tree.root.findByProps({
        accessibilityLabel: "handCalibration.flow.openSettings",
      });
      expect(backButton.props.accessibilityRole).toBe("button");
      expect(settingsButton.props.accessibilityRole).toBe("button");
      expect(
        tree.root.findAll(
          (node) => node.props.children === "handCalibration.screenTitle",
        ),
      ).not.toHaveLength(0);
    },
  );

  it("progresses through guided steps, renders SummaryRow in review, and saves calibrated session", async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<HandCalibrationScreen />);
    });
    mountedTrees.push(tree);

    // Starts at step "screen"
    const cardStage = tree.root.findByType(
      "CardCalibrationStage" as unknown as React.ComponentType<
        Record<string, unknown>
      >,
    );
    await act(async () => {
      cardStage.props.onSelectMethod("card_template");
    });

    const pressPrimary = async () => {
      const buttons = tree.root.findAll(
        (node) =>
          node.props.accessibilityRole === "button" &&
          typeof node.props.onPress === "function",
      );
      const primary = buttons[buttons.length - 1];
      await act(async () => {
        primary.props.onPress();
      });
    };

    // Advance screen -> hand -> palm -> fist -> thumb -> review
    await pressPrimary(); // hand
    const handStage = tree.root.findByType(
      "HandMeasurementStage" as unknown as React.ComponentType<
        Record<string, unknown>
      >,
    );
    expect(handStage.props.shapeKind).toBe("hand");

    // Lock palm manually, then apply silhouette scale -> palm stays unchanged while fist/thumb update
    await act(async () => {
      tree.root
        .findByProps({ accessibilityLabel: "handCalibration.flow.openSettings" })
        .props.onPress();
    });
    const profilePanel = tree.root.findByType(
      "ProfileAndShadowPanel" as unknown as React.ComponentType<
        Record<string, unknown>
      >,
    );
    const initialPalmWidth = profilePanel.props.session.handMetrics.palm.widthMm;
    await act(async () => {
      profilePanel.props.onToggleManualLock("palm");
    });
    await act(async () => {
      tree.root
        .findByProps({
          accessibilityLabel: "handCalibration.flow.closeSettings",
        })
        .props.onPress();
    });

    const handStageAfterLock = tree.root.findByType(
      "HandMeasurementStage" as unknown as React.ComponentType<
        Record<string, unknown>
      >,
    );
    await act(async () => {
      handStageAfterLock.props.onGestureStart();
      handStageAfterLock.props.onApplySilhouetteScale(1.18);
      handStageAfterLock.props.onGestureEnd();
    });
    expect(
      tree.root.findByType(
        "HandMeasurementStage" as unknown as React.ComponentType<
          Record<string, unknown>
        >,
      ).props.session.handMetrics.palm.widthMm,
    ).toBe(initialPalmWidth);

    // Advance through palm -> fist -> thumb -> review
    await pressPrimary(); // palm
    await pressPrimary(); // fist
    await pressPrimary(); // thumb
    await pressPrimary(); // review

    // Review screen renders SummaryRow rows (including cuppedHand emphasized row)
    const texts = tree.root.findAll(
      (node) => typeof node.props.children === "string",
    );
    expect(
      texts.some((n) => n.props.children === "handCalibration.measurement.steps.cuppedHand"),
    ).toBe(true);

    // Primary CTA on review triggers save -> persists to storage & shows savedToast
    await pressPrimary();
    expect(Storage.setItem).toHaveBeenCalled();
    const afterSaveTexts = tree.root.findAll(
      (node) => typeof node.props.children === "string",
    );
    expect(
      afterSaveTexts.some(
        (n) => n.props.children === "handCalibration.measurement.savedToast",
      ),
    ).toBe(true);
  }, 15000);

  it("supports settings profile reset/delete and back navigation plan resolution", async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<HandCalibrationScreen />);
    });
    mountedTrees.push(tree);

    // Open settings -> Profile -> Delete profile clears storage
    await act(async () => {
      tree.root
        .findByProps({ accessibilityLabel: "handCalibration.flow.openSettings" })
        .props.onPress();
    });
    const profilePanel = tree.root.findByType(
      "ProfileAndShadowPanel" as unknown as React.ComponentType<
        Record<string, unknown>
      >,
    );
    await act(async () => {
      profilePanel.props.onDeleteProfile();
    });
    expect(Storage.removeItem).toHaveBeenCalledWith("HAND_CALIBRATION_STATE");

    // Close settings and trigger back button
    await act(async () => {
      tree.root
        .findByProps({
          accessibilityLabel: "handCalibration.flow.closeSettings",
        })
        .props.onPress();
    });

    mockResolveBackPlan.mockReturnValueOnce({
      type: "cross_tab_navigate",
      target: "/(auth)/(tabs)/(home)",
      popLocalStack: false,
    } as never);

    await act(async () => {
      tree.root
        .findByProps({ accessibilityLabel: "handCalibration.common.back" })
        .props.onPress();
    });
    expect(mockPopVisitedRoute).toHaveBeenCalled();
    expect(mockRouterNavigate).toHaveBeenCalledWith("/(auth)/(tabs)/(home)");
  });

  it("applies reset, lock, adjustment, and commit transitions with valid handoff checksums", () => {
    const nowIso = "2026-12-20T00:00:00.000Z";
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-transition",
      profileLabel: "Transition",
      nowIso,
    });

    const locked = transitionCalibrationSession(session, {
      type: "lock",
      metric: "palm",
      nowIso,
    });
    expect(locked.handMetrics.palm.manualLockOnMetric).toBe(true);

    const adjusted = transitionCalibrationSession(locked, {
      type: "adjust",
      metric: "palm",
      widthMm: 90,
      lengthMm: 190,
      nowIso,
    });
    expect(adjusted.handMetrics.palm).toMatchObject({
      widthMm: 90,
      lengthMm: 190,
      manualLockOnMetric: true,
    });
    expect(adjusted.blockChecksums.metrics).not.toBe(session.blockChecksums.metrics);

    const calibrating = transitionCalibrationSession(adjusted, {
      type: "commit",
      state: "calibrating",
      nowIso,
    });
    expect(calibrating.state).toBe("calibrating");

    const reset = transitionCalibrationSession(calibrating, {
      type: "reset",
      nowIso,
    });
    expect(reset).toMatchObject({
      calibrationId: session.calibrationId,
      profileLabel: session.profileLabel,
      state: "idle",
    });
  });
});
