import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import type { Animated, ScrollViewInstance } from "react-native";
import { createFocusPulseSequence } from "./focusHighlightAnimation";
import {
  MEASURE_RETRY_MS,
  POST_SCROLL_FLASH_DELAY_MS,
  type HostViewRef,
} from "./focusHighlightModel";
import {
  useFocusHighlightTargetEffect,
  useFocusPulseAnimation,
} from "./useFocusHighlightEffects";

jest.mock("./focusHighlightAnimation", () => ({
  createFocusPulseSequence: jest.fn(),
}));

type TargetEffectProps = Parameters<typeof useFocusHighlightTargetEffect>[0];
type PulseEffectProps = Parameters<typeof useFocusPulseAnimation>[0];
type PulseFinishCallback = (result: { finished: boolean }) => void;

type PropHarness<Props> = {
  update: (props: Props) => void;
  unmount: () => void;
};

function renderPropComponent<Props>(
  Component: React.ComponentType<{ props: Props }>,
  initialProps: Props,
): PropHarness<Props> {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      React.createElement(Component, { props: initialProps }),
    );
  });
  return {
    update: (props: Props) => {
      act(() => {
        renderer.update(React.createElement(Component, { props }));
      });
    },
    unmount: () => act(() => renderer.unmount()),
  };
}

const createMeasureNode = (): HostViewRef =>
  ({
    measureLayout: (
      _relativeTo: unknown,
      onOk: (x: number, y: number, width: number, height: number) => void,
    ) => onOk(0, 200, 10, 10),
  }) as unknown as HostViewRef;

const createScrollViewRef = () => ({
  current: { scrollTo: jest.fn() } as unknown as ScrollViewInstance,
});

const createTargetProps = (
  overrides: Partial<TargetEffectProps> = {},
): TargetEffectProps => ({
  targetId: "target-1",
  targetNonce: "nonce-1",
  scrollViewRef: createScrollViewRef(),
  contentRef: { current: {} as HostViewRef },
  topOffset: 20,
  sectionsRef: { current: new Map([["target-1", createMeasureNode()]]) },
  retryTimerRef: { current: null },
  flashDelayTimerRef: { current: null },
  lastConsumedRef: { current: null },
  setActiveTarget: jest.fn(),
  ...overrides,
});

const TargetHarness = ({ props }: { props: TargetEffectProps }) => {
  useFocusHighlightTargetEffect(props);
  return null;
};

const renderTargetEffect = (initialProps: TargetEffectProps) =>
  renderPropComponent(TargetHarness, initialProps);

describe("useFocusHighlightTargetEffect", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("skips missing and already consumed target signatures", () => {
    const missing = createTargetProps({ targetId: null });
    const missingHarness = renderTargetEffect(missing);
    expect(jest.getTimerCount()).toBe(0);
    expect(missing.setActiveTarget).not.toHaveBeenCalled();
    missingHarness.unmount();

    const consumed = createTargetProps({
      lastConsumedRef: { current: "target-1::nonce-1" },
    });
    const consumedHarness = renderTargetEffect(consumed);
    expect(jest.getTimerCount()).toBe(0);
    expect(consumed.setActiveTarget).not.toHaveBeenCalled();
    expect(consumed.retryTimerRef.current).toBeNull();
    consumedHarness.unmount();
  });

  it("schedules scroll and flash, then clears timers on cleanup", () => {
    const props = createTargetProps();
    const harness = renderTargetEffect(props);
    try {
      expect(props.retryTimerRef.current).not.toBeNull();
      act(() => {
        jest.advanceTimersByTime(MEASURE_RETRY_MS);
      });
      expect(props.scrollViewRef?.current?.scrollTo).toHaveBeenCalledWith({
        y: 180,
        animated: true,
      });
      expect(props.flashDelayTimerRef.current).not.toBeNull();
      act(() => {
        jest.advanceTimersByTime(POST_SCROLL_FLASH_DELAY_MS);
      });
      expect(props.setActiveTarget).toHaveBeenCalledWith({
        id: "target-1",
        nonce: "nonce-1",
      });
    } finally {
      harness.unmount();
    }
    expect(props.retryTimerRef.current).toBeNull();
    expect(props.flashDelayTimerRef.current).toBeNull();
  });

  it("cancels a pending run when unmounted before the first attempt", () => {
    const props = createTargetProps();
    const harness = renderTargetEffect(props);
    expect(jest.getTimerCount()).toBe(1);
    harness.unmount();
    expect(jest.getTimerCount()).toBe(0);
    act(() => {
      jest.advanceTimersByTime(MEASURE_RETRY_MS * 4);
    });
    expect(props.scrollViewRef?.current?.scrollTo).not.toHaveBeenCalled();
    expect(props.setActiveTarget).not.toHaveBeenCalled();
  });

  it("starts a fresh run when the target signature changes", () => {
    const props = createTargetProps();
    const harness = renderTargetEffect(props);
    act(() => {
      jest.advanceTimersByTime(MEASURE_RETRY_MS + POST_SCROLL_FLASH_DELAY_MS);
    });
    const nextProps = {
      ...props,
      targetNonce: "nonce-2",
      retryTimerRef: { current: null },
      flashDelayTimerRef: { current: null },
    };
    harness.update(nextProps);
    expect(nextProps.retryTimerRef.current).not.toBeNull();
    act(() => {
      jest.advanceTimersByTime(MEASURE_RETRY_MS + POST_SCROLL_FLASH_DELAY_MS);
    });
    expect(nextProps.setActiveTarget).toHaveBeenCalledWith({
      id: "target-1",
      nonce: "nonce-2",
    });
    harness.unmount();
  });
});

const PulseHarness = ({ props }: { props: PulseEffectProps }) => {
  useFocusPulseAnimation(props);
  return null;
};

const renderPulseEffect = (initialProps: PulseEffectProps) =>
  renderPropComponent(PulseHarness, initialProps);

const createPulseValue = () => ({
  stopAnimation: jest.fn(),
  setValue: jest.fn(),
});

let latestFinishCallback: PulseFinishCallback | undefined;

const pulseStart = jest.fn((callback: PulseFinishCallback) => {
  latestFinishCallback = callback;
});

const setupPulseSequenceMock = () => {
  jest.clearAllMocks();
  latestFinishCallback = undefined;
  pulseStart.mockImplementation((callback: PulseFinishCallback) => {
    latestFinishCallback = callback;
  });
  jest.mocked(createFocusPulseSequence).mockReturnValue({
    start: pulseStart,
  } as unknown as Animated.CompositeAnimation);
};

const createPulseProps = (
  pulse: ReturnType<typeof createPulseValue>,
  overrides: Partial<PulseEffectProps> = {},
): PulseEffectProps => ({
  activeNonce: "nonce-1",
  clearActiveTarget: jest.fn(),
  id: "target-1",
  pulseOpacity: pulse as unknown as Animated.Value,
  ...overrides,
});

describe("useFocusPulseAnimation", () => {
  beforeEach(() => {
    setupPulseSequenceMock();
  });

  it("does nothing when there is no active nonce", () => {
    const pulse = createPulseValue();
    const harness = renderPulseEffect(
      createPulseProps(pulse, { activeNonce: null }),
    );
    expect(createFocusPulseSequence).not.toHaveBeenCalled();
    expect(pulse.stopAnimation).not.toHaveBeenCalled();
    expect(pulse.setValue).not.toHaveBeenCalled();
    expect(pulseStart).not.toHaveBeenCalled();
    harness.unmount();
  });

  it("runs the pulse, clears finished targets, and ignores callbacks after cleanup", () => {
    const pulse = createPulseValue();
    const clearActiveTarget = jest.fn();
    const harness = renderPulseEffect(
      createPulseProps(pulse, { clearActiveTarget }),
    );

    expect(pulse.stopAnimation).toHaveBeenCalledTimes(1);
    expect(pulse.setValue).toHaveBeenCalledWith(0);
    expect(createFocusPulseSequence).toHaveBeenCalledWith(pulse);
    expect(pulseStart).toHaveBeenCalledTimes(1);

    latestFinishCallback?.({ finished: true });
    expect(clearActiveTarget).toHaveBeenCalledWith("target-1", "nonce-1");

    harness.unmount();
    expect(pulse.stopAnimation).toHaveBeenCalledTimes(2);
    expect(pulse.setValue).toHaveBeenCalledTimes(2);
    latestFinishCallback?.({ finished: true });
    expect(clearActiveTarget).toHaveBeenCalledTimes(1);
  });

  it("skips clearing unfinished pulses and supports an omitted callback", () => {
    const pulse = createPulseValue();
    const clearActiveTarget = jest.fn();
    const harness = renderPulseEffect(
      createPulseProps(pulse, { clearActiveTarget }),
    );
    latestFinishCallback?.({ finished: false });
    expect(clearActiveTarget).not.toHaveBeenCalled();
    harness.unmount();

    const optionalPulse = createPulseValue();
    const optionalHarness = renderPulseEffect({
      activeNonce: "nonce-2",
      id: "target-2",
      pulseOpacity: optionalPulse as unknown as Animated.Value,
    });
    expect(() => latestFinishCallback?.({ finished: true })).not.toThrow();
    optionalHarness.unmount();
  });

  it("restarts and stops the previous pulse when the active nonce changes", () => {
    const pulse = createPulseValue();
    const initialProps = createPulseProps(pulse);
    const harness = renderPulseEffect(initialProps);
    harness.update({ ...initialProps, activeNonce: "nonce-2" });
    expect(pulse.stopAnimation).toHaveBeenCalledTimes(3);
    expect(pulseStart).toHaveBeenCalledTimes(2);

    harness.update({ ...initialProps, activeNonce: null });
    expect(pulse.stopAnimation).toHaveBeenCalledTimes(4);
    expect(createFocusPulseSequence).toHaveBeenCalledTimes(2);
    harness.unmount();
  });
});
