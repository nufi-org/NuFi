import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { isSameDay, startOfDay } from "date-fns";
import {
  getDatePickerLayoutMetrics,
  getInitialCenteredOffset,
  getPressedCenteredOffset,
} from "./layoutMetrics";
import {
  EXTEND_CHUNK_DAYS,
  useDatePickerSlider,
} from "./useDatePickerSlider";

type HookResult = ReturnType<typeof useDatePickerSlider>;

const createScrollEvent = (
  x: number,
  contentWidth: number,
  layoutWidth: number,
) => ({
  nativeEvent: {
    contentOffset: { x, y: 0 },
    contentSize: { width: contentWidth, height: 72 },
    layoutMeasurement: { width: layoutWidth, height: 72 },
  },
});

const renderHookHarness = (initialProps: {
  daysAgo: number;
  onDateChange?: (date: Date) => void;
}) => {
  let latest!: HookResult;
  const Harness = (props: {
    daysAgo: number;
    onDateChange?: (date: Date) => void;
  }) => {
    latest = useDatePickerSlider(props);
    return null;
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(Harness, initialProps));
  });
  return {
    get current() {
      return latest;
    },
    update: (nextProps: {
      daysAgo: number;
      onDateChange?: (date: Date) => void;
    }) => {
      act(() => {
        renderer.update(React.createElement(Harness, nextProps));
      });
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

describe("layoutMetrics", () => {
  it("computes responsive dimensions across breakpoints and guards invalid widths", () => {
    const zero = getDatePickerLayoutMetrics(0);
    expect(zero.itemWidth).toBe(56);
    expect(zero.visibleItemCount).toBe(5);
    expect(zero.contentSidePadding).toBe(zero.horizontalPadding);

    const nanMetrics = getDatePickerLayoutMetrics(Number.NaN);
    expect(nanMetrics.viewportWidth).toBe(0);
    expect(nanMetrics.itemWidth).toBe(56);

    const narrow = getDatePickerLayoutMetrics(320);
    expect(narrow.visibleItemCount).toBe(5);
    expect(narrow.gap).toBe(4);
    expect(narrow.itemHeight).toBe(64);

    const tablet = getDatePickerLayoutMetrics(640);
    expect(tablet.visibleItemCount).toBe(7);
    expect(tablet.gap).toBe(8);
    expect(tablet.itemHeight).toBe(72);

    const wide = getDatePickerLayoutMetrics(1000);
    expect(wide.visibleItemCount).toBe(9);
    expect(wide.itemWidth).toBeLessThanOrEqual(76);
  });

  it("aligns getInitialCenteredOffset and getPressedCenteredOffset with FlatList viewPosition 0.5", () => {
    for (const width of [320, 360, 412, 768, 1024]) {
      const metrics = getDatePickerLayoutMetrics(width);
      for (const index of [0, 10, 30]) {
        const initialOffset = getInitialCenteredOffset(index, metrics);
        const pressedOffset = getPressedCenteredOffset(index, metrics);
        const itemLayoutOffset =
          metrics.contentSidePadding + index * metrics.step;
        const rnViewPositionCenterOffset = Math.max(
          0,
          itemLayoutOffset - (metrics.viewportWidth - metrics.itemWidth) / 2,
        );

        expect(initialOffset).toBeCloseTo(pressedOffset, 5);
        expect(pressedOffset).toBeCloseTo(rnViewPositionCenterOffset, 5);
      }
    }
  });
});

describe("useDatePickerSlider", () => {
  let queuedRafCallbacks: FrameRequestCallback[] = [];
  let nextRafId = 1;
  let rafSpy: jest.SpyInstance;
  let cancelRafSpy: jest.SpyInstance;

  beforeEach(() => {
    queuedRafCallbacks = [];
    nextRafId = 1;
    rafSpy = jest
      .spyOn(global, "requestAnimationFrame")
      .mockImplementation((callback: FrameRequestCallback) => {
        const id = nextRafId++;
        queuedRafCallbacks.push(callback);
        return id;
      });
    cancelRafSpy = jest
      .spyOn(global, "cancelAnimationFrame")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    rafSpy.mockRestore();
    cancelRafSpy.mockRestore();
  });

  it("initializes today as selected and returns to today when a selected past date is pressed again", () => {
    const onDateChange = jest.fn();
    const today = startOfDay(new Date());
    const harness = renderHookHarness({ daysAgo: 7, onDateChange });

    expect(isSameDay(harness.current.today, today)).toBe(true);
    expect(isSameDay(harness.current.selectedDate, today)).toBe(true);
    expect(harness.current.dates).toHaveLength(15);

    const pastDate = harness.current.dates[2];
    act(() => {
      harness.current.handleSelectDate(pastDate);
    });
    expect(isSameDay(harness.current.selectedDate, pastDate)).toBe(true);
    expect(onDateChange).toHaveBeenLastCalledWith(pastDate);

    act(() => {
      harness.current.handleSelectDate(pastDate);
    });
    expect(isSameDay(harness.current.selectedDate, today)).toBe(true);
    expect(onDateChange).toHaveBeenLastCalledWith(harness.current.today);

    harness.unmount();
  });

  it("extends past and future dates while preventing overlapping prepend updates before RAF completes", () => {
    const scrollToOffset = jest.fn();
    const harness = renderHookHarness({ daysAgo: 10 });
    Object.defineProperty(harness.current.flatListRef, "current", {
      value: { scrollToOffset, scrollToIndex: jest.fn() },
      writable: true,
    });

    // Two rapid scroll events at x=0 before the first RAF executes
    act(() => {
      harness.current.handleScroll(
        createScrollEvent(0, 2000, 320) as never,
      );
      harness.current.handleScroll(
        createScrollEvent(0, 2000, 320) as never,
      );
    });

    expect(harness.current.dates).toHaveLength(21 + EXTEND_CHUNK_DAYS);
    expect(queuedRafCallbacks).toHaveLength(1);

    // Flush RAF so prepend completes and offset adjusts
    act(() => {
      const cb = queuedRafCallbacks.shift();
      cb?.(0);
    });
    expect(scrollToOffset).toHaveBeenCalledWith({
      offset: harness.current.metrics.step * EXTEND_CHUNK_DAYS,
      animated: false,
    });

    // Extend future edge
    act(() => {
      harness.current.handleScroll(
        createScrollEvent(3600, 3900, 320) as never,
      );
    });
    expect(harness.current.dates).toHaveLength(21 + EXTEND_CHUNK_DAYS * 2);

    harness.unmount();
  });

  it("cancels pending prepend RAF on unmount and avoids post-unmount scrollToOffset", () => {
    const scrollToOffset = jest.fn();
    const harness = renderHookHarness({ daysAgo: 10 });
    Object.defineProperty(harness.current.flatListRef, "current", {
      value: { scrollToOffset, scrollToIndex: jest.fn() },
      writable: true,
    });

    act(() => {
      harness.current.handleScroll(createScrollEvent(0, 2000, 320) as never);
    });
    expect(queuedRafCallbacks).toHaveLength(1);

    harness.unmount();
    expect(cancelRafSpy).toHaveBeenCalled();

    // Even if a canceled RAF callback fired late, mounted guard prevents scrolling
    act(() => {
      queuedRafCallbacks.shift()?.(0);
    });
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it("resets range and re-centers today when daysAgo changes externally", () => {
    const scrollToOffset = jest.fn();
    const harness = renderHookHarness({ daysAgo: 10 });
    Object.defineProperty(harness.current.flatListRef, "current", {
      value: { scrollToOffset, scrollToIndex: jest.fn() },
      writable: true,
    });

    act(() => {
      harness.current.handleLayout({
        nativeEvent: { layout: { width: 360 } },
      } as never);
    });
    expect(scrollToOffset).toHaveBeenCalledTimes(1);

    harness.update({ daysAgo: 20 });
    expect(harness.current.dates).toHaveLength(41);
    expect(scrollToOffset).toHaveBeenCalledTimes(2);
    expect(scrollToOffset).toHaveBeenLastCalledWith({
      offset: getInitialCenteredOffset(20, harness.current.metrics),
      animated: false,
    });

    harness.unmount();
  });
});
