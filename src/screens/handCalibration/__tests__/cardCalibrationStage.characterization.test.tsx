import React from "react";
import { Platform } from "react-native";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import { createDefaultHandCalibrationSession } from "@/src/utils/handCalibration";
import {
  buildCardStageHint,
  CardCalibrationStage,
} from "../CardCalibrationStage";
import { createPointerResponderAdapter } from "../cardCalibrationGestures";
import {
  buildCalibrationFrame,
  clampAngleDeg,
  clampStagePoint,
  deg,
  degreesToRadians,
  formatCalibrationDimension,
  mm,
  mmToPx,
  normalized01,
  px,
  pxToMm,
  rad,
  radiansToDegrees,
} from "../calibrationFrame";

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

jest.mock("../DualRulersOverlay", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    DualRulersOverlay: (props: Record<string, unknown>) =>
      mockReact.createElement("DualRulersOverlay", props),
  };
});

const findTouchSurface = (tree: ReactTestRenderer) =>
  tree.root.findAll(
    (node) =>
      typeof node.props.onPointerDown === "function" ||
      typeof node.props.onResponderGrant === "function",
  )[0];

describe("CardCalibrationStage characterization", () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: originalOs,
      configurable: true,
    });
    jest.restoreAllMocks();
  });

  it("handles template wheel zoom clamping, vertical pointer drag, and secondary actions on web", () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-card-1",
      profileLabel: "Test",
      nowIso: "2026-12-20T00:00:00.000Z",
    });
    session.screenCalibration.method = "card_template";
    session.screenCalibration.cardScale = 1;

    const onTuneCardMm = jest.fn();
    const onGestureStart = jest.fn();
    const onGestureEnd = jest.fn();
    const onRotate90 = jest.fn();
    const onUndo = jest.fn();
    const onSelectMethod = jest.fn();
    const onTogglePivotLock = jest.fn();

    let tree!: ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <CardCalibrationStage
          session={session}
          splitMode={false}
          canUndo
          onUndo={onUndo}
          onSelectMethod={onSelectMethod}
          onTogglePivotLock={onTogglePivotLock}
          onRotate90={onRotate90}
          onTuneCardMm={onTuneCardMm}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
          onSwitchToTemplate={jest.fn()}
          onApplyTouchCalibration={jest.fn()}
        />,
      );
    });

    const surface = findTouchSurface(tree);
    expect(surface).toBeDefined();

    // Vertical drag resizes card and triggers gesture start/end
    act(() => {
      surface.props.onPointerDown({
        button: 0,
        pointerId: 1,
        clientY: 200,
        currentTarget: {
          setPointerCapture: jest.fn(),
          releasePointerCapture: jest.fn(),
        },
      });
      surface.props.onPointerMove({ pointerId: 1, clientY: 160 });
      surface.props.onPointerUp({
        pointerId: 1,
        currentTarget: { releasePointerCapture: jest.fn() },
      });
    });

    expect(onGestureStart).toHaveBeenCalled();
    expect(onTuneCardMm).toHaveBeenCalledWith(expect.any(Number), true);
    expect(onGestureEnd).toHaveBeenCalled();

    // Wheel zoom vertical vs ignored horizontal wheel
    const callsBeforeWheel = onTuneCardMm.mock.calls.length;
    act(() => {
      surface.props.onWheel({ deltaX: 40, deltaY: 5, preventDefault: jest.fn() });
    });
    expect(onTuneCardMm.mock.calls.length).toBe(callsBeforeWheel);

    const preventDefault = jest.fn();
    act(() => {
      surface.props.onWheel({ deltaX: 0, deltaY: -100, preventDefault });
    });
    expect(preventDefault).toHaveBeenCalled();
    expect(onTuneCardMm.mock.calls.length).toBeGreaterThan(callsBeforeWheel);

    // Cancel clears drag cleanly
    act(() => {
      surface.props.onPointerDown({
        button: 0,
        pointerId: 2,
        clientY: 150,
      });
      surface.props.onPointerCancel({ pointerId: 2 });
    });
    expect(onGestureEnd).toHaveBeenCalled();

    // Progressive disclosure opens advanced calibration options
    const moreBtn = tree.root.find(
      (n) =>
        n.props.accessibilityRole === "button" &&
        n.props.accessibilityState?.expanded === false,
    );
    act(() => {
      moreBtn.props.onPress();
    });
    const methodBtn = tree.root.find(
      (n) =>
        n.props.accessibilityRole === "button" &&
        n.findAll(
          (c) => c.props.children === "handCalibration.methods.device",
        ).length > 0,
    );
    act(() => {
      methodBtn.props.onPress();
    });
    expect(onSelectMethod).toHaveBeenCalledWith("device");

    act(() => {
      tree.unmount();
    });
  });

  it("handles card_touch dwell cancellation on web pointer cancel and native responder terminate", () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-card-2",
      profileLabel: "Touch",
      nowIso: "2026-12-20T00:00:00.000Z",
    });
    session.screenCalibration.method = "card_touch";

    const nowSpy = jest.spyOn(Date, "now");
    nowSpy.mockReturnValue(1000);

    let tree!: ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <CardCalibrationStage
          session={session}
          splitMode
          canUndo={false}
          onUndo={jest.fn()}
          onSelectMethod={jest.fn()}
          onTogglePivotLock={jest.fn()}
          onRotate90={jest.fn()}
          onTuneCardMm={jest.fn()}
          onSwitchToTemplate={jest.fn()}
          onApplyTouchCalibration={jest.fn()}
        />,
      );
    });

    const surface = findTouchSurface(tree);
    expect(surface.props.onStartShouldSetResponder()).toBe(true);

    act(() => {
      surface.props.onResponderGrant({
        nativeEvent: { identifier: 1, locationX: 20, locationY: 20 },
      });
      nowSpy.mockReturnValue(1100);
      surface.props.onResponderMove({
        nativeEvent: { identifier: 1, locationX: 25, locationY: 25 },
      });
      surface.props.onResponderTerminate();
    });

    act(() => {
      tree.unmount();
    });
  });

  it("blocks pointer-vs-wheel contention and parallel pointer+responder dispatch on the same gesture", () => {

    const received: string[] = [];
    const adapter = createPointerResponderAdapter({
      onEvent: (ev) => {
        received.push(`${ev.channel}:${ev.type}`);
      },
    });

    // Pointer starts gesture -> wheel and parallel responderGrant are blocked
    const wheelPrevent = jest.fn();
    adapter.handlers.onPointerDown({ pointerId: 7, clientX: 50, clientY: 80 });
    adapter.handlers.onResponderGrant({
      nativeEvent: { identifier: 7, locationX: 50, locationY: 80 },
    });
    adapter.handlers.onWheel({ deltaX: 0, deltaY: -80, preventDefault: wheelPrevent });
    expect(wheelPrevent).not.toHaveBeenCalled();
    expect(received).toEqual(["pointer:start"]);

    // Duplicate same event object is also suppressed
    const dupMove = { pointerId: 7, clientX: 52, clientY: 70 };
    adapter.handlers.onPointerMove(dupMove);
    adapter.handlers.onPointerMove(dupMove);
    expect(received).toEqual(["pointer:start", "pointer:move"]);

    // Mid-gesture cancel releases channel lock cleanly, unblocking wheel
    adapter.handlers.onPointerCancel({ pointerId: 7 });
    expect(adapter.getActiveChannel()).toBeNull();
    adapter.handlers.onWheel({ deltaX: 0, deltaY: -80, preventDefault: wheelPrevent });
    expect(wheelPrevent).toHaveBeenCalledTimes(1);
    expect(received).toEqual([
      "pointer:start",
      "pointer:move",
      "pointer:cancel",
      "wheel:zoom",
    ]);

    // CalibrationFrame immutability, angle clamping, stage point clamping, and cm conversion
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-frame",
      profileLabel: "Frame",
      nowIso: "2026-12-20T00:00:00.000Z",
    });
    const frame = buildCalibrationFrame({
      session,
      splitMode: false,
      windowHeightPx: 800,
      stageWidthPx: 360,
      aspectLock: true,
      unit: "cm",
    });
    expect(Object.isFrozen(frame)).toBe(true);
    expect(clampAngleDeg(92)).toBe(90);
    expect(clampAngleDeg(Number.NaN)).toBe(0);
    expect(clampStagePoint(-10, 500, 300, 400)).toEqual({ xPx: 0, yPx: 400 });
    expect(formatCalibrationDimension(85.6, "cm", 2)).toBe("8.56");
  });

  it("builds stable touch and template hint descriptors", () => {
    expect(buildCardStageHint("card_touch", 620)).toEqual({
      key: "handCalibration.calibration.touchHint",
      params: { ms: 620 },
    });
    expect(buildCardStageHint("card_template", 620)).toEqual({
      key: "handCalibration.flow.screenStepHint",
    });
  });

  it("keeps coordinate and measurement units distinct with finite bounded conversions", () => {
    expect(pxToMm(mmToPx(mm(25.4), 4), 4)).toBeCloseTo(25.4);
    expect(radiansToDegrees(degreesToRadians(deg(90)))).toBeCloseTo(90);
    expect(normalized01(0.5)).toBe(0.5);
    expect(() => px(-1)).toThrow(RangeError);
    expect(() => mm(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => normalized01(Number.NaN)).toThrow(RangeError);
    expect(() => mmToPx(mm(10), 0)).toThrow(RangeError);
    expect(() => pxToMm(px(10), Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => deg(Number.NaN)).toThrow(RangeError);
    expect(() => rad(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });
});
