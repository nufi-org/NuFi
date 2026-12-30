import React from "react";
import { AccessibilityInfo } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";
import AddWater from "../index";
import { resetSessionWaterMemory } from "../waterLoggingLogic";
import { clearWaterVesselPreferences } from "../waterVesselCustomization";

let mockDir: "ltr" | "rtl" = "ltr";

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/src/query/hooks/useAddWater", () => ({
  __esModule: true,
  default: () => ({ mutate: jest.fn() }),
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
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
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

const layoutDragSurface = (
  renderer: TestRenderer.ReactTestRenderer,
  height = 210,
) => {
  const surface = findByTestId(renderer, "add-water-hero-drag-surface");
  act(() => {
    surface.props.onLayout({
      nativeEvent: { layout: { height, width: 120, x: 0, y: 0 } },
    });
  });
};

const grantAt = (
  renderer: TestRenderer.ReactTestRenderer,
  locationY: number,
) => {
  const surface = findByTestId(renderer, "add-water-hero-drag-surface");
  act(() => {
    surface.props.onResponderGrant({
      nativeEvent: { locationX: 0, locationY, pageX: 0, pageY: locationY },
    });
  });
};

const moveTo = (
  renderer: TestRenderer.ReactTestRenderer,
  locationY: number,
) => {
  const surface = findByTestId(renderer, "add-water-hero-drag-surface");
  act(() => {
    surface.props.onResponderMove({
      nativeEvent: { locationX: 0, locationY, pageX: 0, pageY: locationY },
    });
  });
};

const releaseAt = (
  renderer: TestRenderer.ReactTestRenderer,
  locationY?: number,
) => {
  const surface = findByTestId(renderer, "add-water-hero-drag-surface");
  act(() => {
    if (locationY === undefined) {
      surface.props.onResponderRelease();
      return;
    }
    surface.props.onResponderRelease({
      nativeEvent: { locationX: 0, locationY, pageX: 0, pageY: locationY },
    });
  });
};

const advance = (ms: number) => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
};

const expectHero = (
  renderer: TestRenderer.ReactTestRenderer,
  vesselId: string,
) => {
  expect(
    findByTestId(renderer, `add-water-center-marker-${vesselId}`),
  ).toBeTruthy();
};

describe("AddWater drag cup-size gesture", () => {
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
      act(() => renderer?.unmount());
    }
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    resetSessionWaterMemory();
    clearWaterVesselPreferences();
  });

  it("previews upsize, commits once after dwell, preserves ml, and locks the rest of the gesture", () => {
    const renderer = mountScreen();
    layoutDragSurface(renderer);
    expectHero(renderer, "standard_glass");

    grantAt(renderer, 105);
    moveTo(renderer, -60);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();
    expectHero(renderer, "standard_glass");
    expect(queryByTestId(renderer, "add-water-autoswap-chip")).toBeNull();
    const volumeBeforeCommit = findByTestId(
      renderer,
      "add-water-manual-input",
    ).props.value;

    advance(149);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();
    expectHero(renderer, "standard_glass");

    advance(1);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    expectHero(renderer, "ceramic_mug");
    expect(findByTestId(renderer, "add-water-autoswap-chip")).toBeTruthy();
    const volumeAfterCommit =
      findByTestId(renderer, "add-water-manual-input").props.value;
    expect(volumeAfterCommit).toBe(volumeBeforeCommit);
    expect(Number(volumeAfterCommit)).toBeLessThanOrEqual(330);

    moveTo(renderer, -180);
    advance(300);
    expectHero(renderer, "ceramic_mug");
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();

    moveTo(renderer, 520);
    advance(300);
    expectHero(renderer, "ceramic_mug");
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();

    releaseAt(renderer, 520);
    expectHero(renderer, "ceramic_mug");
  });

  it("ignores edge touches and cancels preview/timer when returning inside the safe zone", () => {
    const renderer = mountScreen();
    layoutDragSurface(renderer);
    grantAt(renderer, 105);

    moveTo(renderer, -47);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(200);
    expectHero(renderer, "standard_glass");

    moveTo(renderer, -48);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(200);
    expectHero(renderer, "standard_glass");

    moveTo(renderer, -60);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();
    advance(100);
    moveTo(renderer, 80);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(400);
    expectHero(renderer, "standard_glass");
    expect(queryByTestId(renderer, "add-water-autoswap-chip")).toBeNull();
    expect(
      findByTestId(renderer, "add-water-manual-input").props.value,
    ).toBe("155");

    moveTo(renderer, 40);
    expect(
      findByTestId(renderer, "add-water-manual-input").props.value,
    ).toBe("202");
    expectHero(renderer, "standard_glass");
    releaseAt(renderer, 40);
  });

  it("requires downsize threshold and locks after a single downgrade", () => {
    const renderer = mountScreen();
    layoutDragSurface(renderer);
    grantAt(renderer, 105);

    moveTo(renderer, 258);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(200);
    expectHero(renderer, "standard_glass");

    moveTo(renderer, 260);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();
    advance(150);
    expectHero(renderer, "small_glass");
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();

    moveTo(renderer, 520);
    advance(250);
    moveTo(renderer, -120);
    advance(250);
    expectHero(renderer, "small_glass");
    releaseAt(renderer, -120);
  });

  it("commits on release inside the valid target zone before dwell elapses", () => {
    const renderer = mountScreen();
    layoutDragSurface(renderer);
    grantAt(renderer, 105);
    moveTo(renderer, -60);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();

    releaseAt(renderer, -60);
    expectHero(renderer, "ceramic_mug");
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(300);
    expectHero(renderer, "ceramic_mug");
  });

  it("blocks preview and switching at min and max cup boundaries", () => {
    const renderer = mountScreen();
    layoutDragSurface(renderer);

    act(() => {
      findByTestId(renderer, "add-water-side-cup-small_glass").props.onPress();
    });
    expectHero(renderer, "small_glass");
    grantAt(renderer, 105);
    moveTo(renderer, 300);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(250);
    expectHero(renderer, "small_glass");
    releaseAt(renderer, 300);

    act(() => {
      findByTestId(renderer, "add-water-side-cup-pitcher").props.onPress();
    });
    expectHero(renderer, "pitcher");
    grantAt(renderer, 105);
    moveTo(renderer, -120);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(250);
    expectHero(renderer, "pitcher");
    releaseAt(renderer, -120);
  });

  it("cleans up preview, timer, and lock on cancel, end, direction change, and unmount", () => {
    const renderer = mountScreen();
    layoutDragSurface(renderer);

    grantAt(renderer, 105);
    moveTo(renderer, -60);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();
    const surface = findByTestId(renderer, "add-water-hero-drag-surface");
    act(() => surface.props.onResponderTerminate());
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(300);
    expectHero(renderer, "standard_glass");

    grantAt(renderer, 105);
    moveTo(renderer, -60);
    const surfaceForEnd = findByTestId(
      renderer,
      "add-water-hero-drag-surface",
    );
    act(() => surfaceForEnd.props.onResponderEnd());
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(300);
    expectHero(renderer, "standard_glass");

    grantAt(renderer, 105);
    moveTo(renderer, -60);
    mockDir = "rtl";
    act(() => {
      renderer.update(
        <EntryTimestampProvider>
          <AddWater />
        </EntryTimestampProvider>,
      );
    });
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeNull();
    advance(300);
    expectHero(renderer, "standard_glass");

    layoutDragSurface(renderer);
    grantAt(renderer, 105);
    moveTo(renderer, -60);
    expect(queryByTestId(renderer, "add-water-cup-switch-preview")).toBeTruthy();
    act(() => renderer.unmount());
    mountedRenderers.pop();
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(renderer.toJSON()).toBeNull();
    mockDir = "ltr";
  });
});
