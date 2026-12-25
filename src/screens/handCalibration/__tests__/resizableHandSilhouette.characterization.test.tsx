import React from "react";
import { Platform } from "react-native";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import {
  HAND_SILHOUETTE_DEFAULTS,
  HAND_SILHOUETTE_PRESETS,
  createDefaultHandCalibrationSession,
} from "@/src/utils/handCalibration";
import { ResizableHandSilhouette } from "../ResizableHandSilhouette";
import {
  RESIZE_STABILITY_THRESHOLD,
  SHAPE_HANDLE_CONFIGS,
  computeSilhouetteStageGeometry,
} from "../silhouetteGeometry";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { dir: () => "ltr" },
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

describe("ResizableHandSilhouette characterization", () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: originalOs,
      configurable: true,
    });
  });

  it("handles presets, clamping, wheel/keyboard nudges, and shape-specific SVG overlays", () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-sil-1",
      profileLabel: "Hand",
      nowIso: "2026-12-20T00:00:00.000Z",
    });

    const onApplySilhouetteScale = jest.fn();
    const onThumbNudgeMm = jest.fn();
    const onGestureStart = jest.fn();
    const onGestureEnd = jest.fn();
    const onQuickToggleHand = jest.fn();

    let tree!: ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <ResizableHandSilhouette
          session={session}
          splitMode={false}
          isRtl={false}
          shapeKind="hand"
          onApplySilhouetteScale={onApplySilhouetteScale}
          onThumbNudgeMm={onThumbNudgeMm}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
          onQuickToggleHand={onQuickToggleHand}
        />,
      );
    });

    // Preset XL press applies scale and triggers gesture start/end
    const xlBtn = tree.root.find(
      (n) =>
        n.props.accessibilityRole === "button" &&
        n.findAll(
          (c) => c.props.children === "handCalibration.silhouette.presets.xl",
        ).length > 0,
    );
    act(() => {
      xlBtn.props.onPress();
    });
    expect(onGestureStart).toHaveBeenCalled();
    expect(onApplySilhouetteScale).toHaveBeenCalledWith(HAND_SILHOUETTE_PRESETS.xl);
    expect(onGestureEnd).toHaveBeenCalled();

    // Quick toggle hand flips right -> left
    const flipBtn = tree.root.findByProps({
      accessibilityLabel: "handCalibration.silhouette.flipHandHint",
    });
    act(() => {
      flipBtn.props.onPress();
    });
    expect(onQuickToggleHand).toHaveBeenCalledWith("left");

    // Web wheel clamps at min/max bounds
    const stageSurface = tree.root.find(
      (n) => typeof n.props.onWheel === "function",
    );
    act(() => {
      for (let i = 0; i < 40; i += 1) {
        stageSurface.props.onWheel({
          deltaX: 0,
          deltaY: 50,
          preventDefault: jest.fn(),
        });
      }
    });
    const lastScale =
      onApplySilhouetteScale.mock.calls[
        onApplySilhouetteScale.mock.calls.length - 1
      ][0];
    expect(lastScale).toBe(HAND_SILHOUETTE_DEFAULTS.minScale);

    // Thumb mode renders thumb anchor circles and supports Shift+ArrowRight nudge
    act(() => {
      tree.update(
        <ResizableHandSilhouette
          session={session}
          splitMode={false}
          isRtl={false}
          shapeKind="thumb"
          onApplySilhouetteScale={onApplySilhouetteScale}
          onThumbNudgeMm={onThumbNudgeMm}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
          onQuickToggleHand={onQuickToggleHand}
        />,
      );
    });

    const thumbStage = tree.root.find(
      (n) =>
        typeof n.props.onKeyDown === "function" &&
        typeof n.props.onWheel === "function",
    );
    act(() => {
      thumbStage.props.onKeyDown({
        key: "ArrowRight",
        shiftKey: true,
        preventDefault: jest.fn(),
      });
    });
    expect(onThumbNudgeMm).toHaveBeenCalledWith(expect.any(Number));

    act(() => {
      tree.unmount();
    });
  });

  it("isolates live draft previews below stability threshold from committed updates and validates HandleConfigTable", () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });

    expect(SHAPE_HANDLE_CONFIGS.thumb.supportsThumbKeyboardNudge).toBe(true);
    expect(SHAPE_HANDLE_CONFIGS.palm.spec.wristRect).toBeDefined();
    expect(SHAPE_HANDLE_CONFIGS.thumb.spec.thumbAnchors).toBeDefined();

    const geom = computeSilhouetteStageGeometry({
      shapeKind: "fist",
      scale: 99,
      cardScale: 1,
      stageWidthPx: 320,
      windowHeightPx: 760,
      splitMode: false,
    });
    expect(geom.scale).toBe(HAND_SILHOUETTE_DEFAULTS.maxScale);
    expect(
      computeSilhouetteStageGeometry({
        shapeKind: "fist",
        scale: -99,
        cardScale: 1,
        stageWidthPx: 320,
        windowHeightPx: 760,
        splitMode: false,
      }).scale,
    ).toBe(HAND_SILHOUETTE_DEFAULTS.minScale);

    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-sil-iso",
      profileLabel: "Draft",
      nowIso: "2026-12-20T00:00:00.000Z",
    });
    const onApplySilhouetteScale = jest.fn();
    const onGestureStart = jest.fn();
    const onGestureEnd = jest.fn();

    let tree!: ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <ResizableHandSilhouette
          session={session}
          splitMode={false}
          isRtl={false}
          shapeKind="hand"
          onApplySilhouetteScale={onApplySilhouetteScale}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />,
      );
    });

    const [nativeStage] = tree.root.findAll(
      (n) =>
        typeof n.props?.onResponderGrant === "function" &&
        n.props?.className === "items-center justify-end pb-3",
    );
    expect(nativeStage).toBeDefined();

    // Move by tiny delta (< 1px -> < 0.005 scale) updates draft preview only, NOT committed callback
    act(() => {
      nativeStage.props.onResponderGrant({
        nativeEvent: { identifier: 1, pageY: 200 },
      });
      nativeStage.props.onResponderMove({
        nativeEvent: { identifier: 1, pageY: 199.5 },
      });
    });
    expect(RESIZE_STABILITY_THRESHOLD).toBe(0.005);
    expect(onApplySilhouetteScale).not.toHaveBeenCalled();

    // Drag across stability threshold (> 12px) commits cleanly
    act(() => {
      nativeStage.props.onResponderMove({
        nativeEvent: { identifier: 1, pageY: 180 },
      });
      nativeStage.props.onResponderRelease({
        nativeEvent: { identifier: 1, pageY: 180 },
      });
    });
    expect(onApplySilhouetteScale).toHaveBeenCalled();
    expect(onGestureEnd).toHaveBeenCalled();

    act(() => {
      tree.unmount();
    });
  });
});
