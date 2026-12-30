import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Platform } from "react-native";
import {
  useSliderDragState,
  useSliderPlatformHandlers,
  type SliderPointerEvent,
} from "./useSmoothRangeSlider";

const originalOS = Platform.OS;

const setPlatformOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
};

type DragParams = Parameters<typeof useSliderDragState>[0];
type DragState = ReturnType<typeof useSliderDragState>;
type PlatformState = ReturnType<typeof useSliderPlatformHandlers>;
type PlatformParams = Parameters<typeof useSliderPlatformHandlers>[0];
type KeyEvent = { key?: string; preventDefault?: jest.Mock };
type NativeTouchEvent = { nativeEvent: { pageX?: number } };
type PointerTarget = NonNullable<SliderPointerEvent["currentTarget"]>;
type PointerHandler = (event: SliderPointerEvent) => void;
type KeyHandler = (event: KeyEvent) => void;
type NativeHandler = (event: NativeTouchEvent) => void;
type VoidHandler = () => unknown;

type WebHandlers = {
  onPointerDown: PointerHandler;
  onPointerMove: PointerHandler;
  onPointerUp: PointerHandler;
  onPointerCancel: VoidHandler;
  onKeyDown: KeyHandler;
  tabIndex: number;
};

type NativeHandlers = {
  onStartShouldSetResponder: VoidHandler;
  onMoveShouldSetResponder: VoidHandler;
  onResponderGrant: NativeHandler;
  onResponderMove: NativeHandler;
  onResponderRelease: VoidHandler;
  onResponderTerminate: VoidHandler;
};

type SliderHarnessState = {
  drag: DragState;
  platform: PlatformState;
};

type SliderCallbacks = {
  onChange: jest.Mock;
  onDragStart: jest.Mock;
  onDragEnd: jest.Mock;
};

const baseParams = (overrides: Partial<DragParams> = {}): DragParams => ({
  value: 50,
  min: 0,
  max: 100,
  step: 10,
  onChange: jest.fn(),
  isRtl: false,
  ...overrides,
});

const createCallbacks = (): SliderCallbacks => ({
  onChange: jest.fn(),
  onDragStart: jest.fn(),
  onDragEnd: jest.fn(),
});

const paramsWithCallbacks = (
  callbacks: SliderCallbacks,
  overrides: Partial<DragParams> = {},
): DragParams => baseParams({ ...callbacks, ...overrides });

const pointerTarget = (
  left: number,
  capture: Partial<PointerTarget> = {},
): PointerTarget => ({
  getBoundingClientRect: () => ({ left }),
  ...capture,
});

const pointerEvent = (
  pointerId: number,
  clientX: number,
  target?: PointerTarget,
): SliderPointerEvent => ({
  pointerId,
  clientX,
  ...(target ? { currentTarget: target } : {}),
});

const toPlatformParams = (
  params: DragParams,
  drag: DragState,
): PlatformParams => ({
  draggingRef: drag.draggingRef,
  setIsDragging: drag.setIsDragging,
  onDragStart: params.onDragStart,
  finishDrag: drag.finishDrag,
  updateFromX: drag.updateFromX,
  handleStep: drag.handleStep,
  safeSpan: drag.safeSpan,
  isRtl: params.isRtl,
  min: params.min,
  max: params.max,
  step: params.step,
  onChange: params.onChange,
  value: params.value,
  trackWidth: drag.trackWidth,
  dragStartPageXRef: drag.dragStartPageXRef,
  dragStartValRef: drag.dragStartValRef,
});

const useSliderHarness = (params: DragParams): SliderHarnessState => {
  const drag = useSliderDragState(params);
  const platform = useSliderPlatformHandlers(toPlatformParams(params, drag));
  return { drag, platform };
};

const createSliderHarness = (
  onState: (state: SliderHarnessState) => void,
) => {
  const Harness = ({ params }: { params: DragParams }) => {
    const state = useSliderHarness(params);
    onState(state);
    return null;
  };
  return Harness;
};

const renderSlider = (initialParams: DragParams) => {
  const latest: { state?: SliderHarnessState } = {};
  const Harness = createSliderHarness((state) => {
    latest.state = state;
  });
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      React.createElement(Harness, { params: initialParams }),
    );
  });
  const getLatest = () => latest.state as SliderHarnessState;
  return {
    get drag() {
      return getLatest().drag;
    },
    get platform() {
      return getLatest().platform;
    },
    update: (params: DragParams) => {
      act(() => {
        renderer.update(React.createElement(Harness, { params }));
      });
    },
    unmount: () => act(() => renderer.unmount()),
  };
};

const renderPlatformSlider = (
  os: typeof Platform.OS,
  overrides: Partial<DragParams> = {},
) => {
  setPlatformOS(os);
  const callbacks = createCallbacks();
  const harness = renderSlider(paramsWithCallbacks(callbacks, overrides));
  return {
    harness,
    ...callbacks,
    getWeb: () =>
      harness.platform.webPointerHandlers as unknown as WebHandlers,
    getNative: () =>
      harness.platform.nativeHandlers as unknown as NativeHandlers,
  };
};

const firePointerDown = (
  getWeb: () => WebHandlers,
  event: SliderPointerEvent,
) => {
  act(() => getWeb().onPointerDown(event));
};

const firePointerUp = (
  getWeb: () => WebHandlers,
  event: SliderPointerEvent,
) => {
  act(() => getWeb().onPointerUp(event));
};

const firePointerCancel = (getWeb: () => WebHandlers) => {
  act(() => getWeb().onPointerCancel());
};

const fireNativeGrant = (
  getNative: () => NativeHandlers,
  event: NativeTouchEvent,
) => {
  act(() => getNative().onResponderGrant(event));
};

const fireNativeRelease = (getNative: () => NativeHandlers) => {
  act(() => getNative().onResponderRelease());
};

const fireNativeTerminate = (getNative: () => NativeHandlers) => {
  act(() => getNative().onResponderTerminate());
};

describe("useSmoothRangeSlider", () => {
  afterEach(() => {
    setPlatformOS(originalOS);
  });

  it("derives span and ratio and snaps or clamps horizontal updates", () => {
    const onChange = jest.fn();
    const harness = renderSlider(baseParams({ onChange }));
    try {
      expect(harness.drag.trackWidth).toBe(240);
      expect(harness.drag.isDragging).toBe(false);
      expect(harness.drag.safeSpan).toBe(100);
      expect(harness.drag.ratio).toBe(0.5);
      expect(harness.drag.dragStartValRef.current).toBe(50);

      harness.drag.updateFromX(120);
      expect(onChange).toHaveBeenLastCalledWith(50);

      harness.drag.updateFromX(-100);
      expect(onChange).toHaveBeenLastCalledWith(0);

      harness.drag.updateFromX(999);
      expect(onChange).toHaveBeenLastCalledWith(100);

      harness.drag.updateFromX(125);
      expect(onChange).toHaveBeenLastCalledWith(50);

      act(() => harness.drag.setTrackWidth(300));
      expect(harness.drag.trackWidth).toBe(300);

      act(() => harness.drag.setTrackWidth(0));
      onChange.mockClear();
      harness.drag.updateFromX(100);
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("clamps edge ratios and protects degenerate spans", () => {
    const clampedLow = renderSlider(baseParams({ value: -20 }));
    try {
      expect(clampedLow.drag.ratio).toBe(0);
    } finally {
      clampedLow.unmount();
    }

    const clampedHigh = renderSlider(baseParams({ value: 240 }));
    try {
      expect(clampedHigh.drag.ratio).toBe(1);
    } finally {
      clampedHigh.unmount();
    }

    const onChange = jest.fn();
    const degenerate = renderSlider(
      baseParams({ min: 5, max: 5, value: 5, step: 0, onChange }),
    );
    try {
      expect(degenerate.drag.safeSpan).toBe(0.0001);
      degenerate.drag.updateFromX(120);
      expect(onChange).toHaveBeenLastCalledWith(5);
    } finally {
      degenerate.unmount();
    }
  });

  it("supports RTL horizontal updates", () => {
    const onChange = jest.fn();
    const harness = renderSlider(
      baseParams({ isRtl: true, value: 50, onChange }),
    );
    try {
      harness.drag.updateFromX(0);
      expect(onChange).toHaveBeenLastCalledWith(100);
      harness.drag.updateFromX(240);
      expect(onChange).toHaveBeenLastCalledWith(0);
      harness.drag.updateFromX(72);
      expect(onChange).toHaveBeenLastCalledWith(70);
    } finally {
      harness.unmount();
    }
  });

  it("steps and clamps values while reporting drag start and end", () => {
    const callbacks = createCallbacks();
    const harness = renderSlider(paramsWithCallbacks(callbacks));
    try {
      harness.drag.handleStep(1);
      expect(callbacks.onDragStart).toHaveBeenCalledTimes(1);
      expect(callbacks.onChange).toHaveBeenLastCalledWith(60);
      expect(callbacks.onDragEnd).toHaveBeenCalledTimes(1);

      harness.drag.handleStep(-1);
      expect(callbacks.onChange).toHaveBeenLastCalledWith(40);
      expect(callbacks.onDragStart).toHaveBeenCalledTimes(2);
      expect(callbacks.onDragEnd).toHaveBeenCalledTimes(2);

      harness.update(paramsWithCallbacks(callbacks, { value: 95 }));
      harness.drag.handleStep(1);
      expect(callbacks.onChange).toHaveBeenLastCalledWith(100);

      harness.update(paramsWithCallbacks(callbacks, { value: 5 }));
      harness.drag.handleStep(-1);
      expect(callbacks.onChange).toHaveBeenLastCalledWith(0);
    } finally {
      harness.unmount();
    }
  });

  it("only finishes a drag once and reports drag end", () => {
    const onDragEnd = jest.fn();
    const harness = renderSlider(baseParams({ onDragEnd }));
    try {
      harness.drag.finishDrag();
      expect(onDragEnd).not.toHaveBeenCalled();

      act(() => {
        harness.drag.draggingRef.current = true;
        harness.drag.setIsDragging(true);
      });
      expect(harness.drag.isDragging).toBe(true);

      act(() => harness.drag.finishDrag());
      expect(harness.drag.draggingRef.current).toBe(false);
      expect(harness.drag.isDragging).toBe(false);
      expect(onDragEnd).toHaveBeenCalledTimes(1);

      harness.drag.finishDrag();
      expect(onDragEnd).toHaveBeenCalledTimes(1);
    } finally {
      harness.unmount();
    }
  });

  it("exposes web track styles and handler surface", () => {
    const { harness, getWeb } = renderPlatformSlider("web");
    try {
      expect(harness.platform.nativeHandlers).toEqual({});
      expect(harness.platform.webTrackStyle).toMatchObject({
        touchAction: "none",
        userSelect: "none",
        outlineStyle: "none",
        cursor: "pointer",
      });
      expect(getWeb().tabIndex).toBe(0);
    } finally {
      harness.unmount();
    }
  });

  it("handles web pointer capture, movement, and release", () => {
    const { harness, getWeb, onChange, onDragStart, onDragEnd } =
      renderPlatformSlider("web");
    try {
      getWeb().onPointerDown(pointerEvent(1, 50));
      expect(onDragStart).not.toHaveBeenCalled();

      const setPointerCapture = jest.fn();
      const releasePointerCapture = jest.fn();
      firePointerDown(
        getWeb,
        pointerEvent(
          7,
          82,
          pointerTarget(10, { setPointerCapture, releasePointerCapture }),
        ),
      );
      expect(onDragStart).toHaveBeenCalledTimes(1);
      expect(setPointerCapture).toHaveBeenCalledWith(7);
      expect(onChange).toHaveBeenLastCalledWith(30);
      expect(harness.drag.isDragging).toBe(true);

      getWeb().onPointerMove(pointerEvent(7, 130, pointerTarget(10)));
      expect(onChange).toHaveBeenLastCalledWith(50);

      onChange.mockClear();
      getWeb().onPointerMove(pointerEvent(7, 130));
      expect(onChange).not.toHaveBeenCalled();

      getWeb().onPointerMove(pointerEvent(7, 130, pointerTarget(10)));
      firePointerUp(
        getWeb,
        pointerEvent(7, 130, pointerTarget(10, { releasePointerCapture })),
      );
      expect(releasePointerCapture).toHaveBeenCalledWith(7);
      expect(onDragEnd).toHaveBeenCalledTimes(1);
      expect(harness.drag.isDragging).toBe(false);

      onChange.mockClear();
      getWeb().onPointerMove(pointerEvent(7, 130, pointerTarget(10)));
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("handles web pointer cancellation when dragging and idle", () => {
    const { harness, getWeb, onDragEnd } = renderPlatformSlider("web");
    try {
      firePointerDown(getWeb, pointerEvent(8, 10, pointerTarget(0)));
      expect(harness.drag.isDragging).toBe(true);
      firePointerUp(getWeb, pointerEvent(8, 10));
      expect(onDragEnd).toHaveBeenCalledTimes(1);

      firePointerDown(getWeb, pointerEvent(9, 240, pointerTarget(0)));
      firePointerCancel(getWeb);
      expect(onDragEnd).toHaveBeenCalledTimes(2);

      getWeb().onPointerCancel();
      expect(onDragEnd).toHaveBeenCalledTimes(2);
    } finally {
      harness.unmount();
    }
  });

  it("maps web keyboard arrows and ignores unrelated keys", () => {
    const { harness, getWeb, onChange, onDragStart, onDragEnd } =
      renderPlatformSlider("web");
    try {
      const preventDefault = jest.fn();
      getWeb().onKeyDown({ key: "ArrowRight", preventDefault });
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(60);
      expect(onDragStart).toHaveBeenCalledTimes(1);
      expect(onDragEnd).toHaveBeenCalledTimes(1);

      getWeb().onKeyDown({ key: "ArrowLeft" });
      expect(onChange).toHaveBeenLastCalledWith(40);
      getWeb().onKeyDown({ key: "ArrowDown" });
      expect(onChange).toHaveBeenLastCalledWith(40);
      getWeb().onKeyDown({ key: "ArrowUp" });
      expect(onChange).toHaveBeenLastCalledWith(60);

      onChange.mockClear();
      preventDefault.mockClear();
      getWeb().onKeyDown({ key: "Enter", preventDefault });
      expect(preventDefault).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("maps RTL keyboard arrows to the expected step direction", () => {
    const { harness, getWeb, onChange } = renderPlatformSlider("web", {
      isRtl: true,
      value: 50,
    });
    try {
      getWeb().onKeyDown({ key: "ArrowLeft" });
      expect(onChange).toHaveBeenLastCalledWith(60);
      getWeb().onKeyDown({ key: "ArrowRight" });
      expect(onChange).toHaveBeenLastCalledWith(40);
    } finally {
      harness.unmount();
    }
  });

  it("exposes native responder surface and ignores moves before grant", () => {
    const { harness, getNative, onChange } = renderPlatformSlider("ios");
    try {
      expect(harness.platform.webPointerHandlers).toEqual({});
      expect(harness.platform.webTrackStyle).toBeUndefined();
      expect(getNative().onStartShouldSetResponder()).toBe(true);
      expect(getNative().onMoveShouldSetResponder()).toBe(true);

      getNative().onResponderMove({ nativeEvent: { pageX: 80 } });
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("computes native drag deltas and handles release and termination", () => {
    const { harness, getNative, onChange, onDragStart, onDragEnd } =
      renderPlatformSlider("ios");
    try {
      fireNativeGrant(getNative, { nativeEvent: { pageX: 20 } });
      expect(onDragStart).toHaveBeenCalledTimes(1);
      expect(harness.drag.dragStartPageXRef.current).toBe(20);
      expect(harness.drag.dragStartValRef.current).toBe(50);
      expect(harness.drag.isDragging).toBe(true);

      getNative().onResponderMove({ nativeEvent: { pageX: 68 } });
      expect(onChange).toHaveBeenLastCalledWith(70);
      getNative().onResponderMove({ nativeEvent: { pageX: 20 } });
      expect(onChange).toHaveBeenLastCalledWith(50);
      getNative().onResponderMove({ nativeEvent: {} });
      expect(onChange).toHaveBeenLastCalledWith(40);

      fireNativeRelease(getNative);
      expect(onDragEnd).toHaveBeenCalledTimes(1);
      expect(harness.drag.isDragging).toBe(false);
      getNative().onResponderRelease();
      expect(onDragEnd).toHaveBeenCalledTimes(1);

      fireNativeGrant(getNative, { nativeEvent: {} });
      expect(harness.drag.dragStartPageXRef.current).toBe(0);
      fireNativeTerminate(getNative);
      expect(onDragEnd).toHaveBeenCalledTimes(2);
    } finally {
      harness.unmount();
    }
  });

  it("ignores native drag updates when track width is zero", () => {
    const { harness, getNative, onChange } = renderPlatformSlider("ios");
    try {
      fireNativeGrant(getNative, { nativeEvent: { pageX: 20 } });
      act(() => harness.drag.setTrackWidth(0));
      onChange.mockClear();
      getNative().onResponderMove({ nativeEvent: { pageX: 40 } });
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("reverses native drag deltas in RTL", () => {
    const { harness, getNative, onChange } = renderPlatformSlider("android", {
      isRtl: true,
      value: 50,
    });
    try {
      fireNativeGrant(getNative, { nativeEvent: { pageX: 20 } });
      getNative().onResponderMove({ nativeEvent: { pageX: 68 } });
      expect(onChange).toHaveBeenLastCalledWith(30);
      fireNativeTerminate(getNative);
    } finally {
      harness.unmount();
    }
  });
});
