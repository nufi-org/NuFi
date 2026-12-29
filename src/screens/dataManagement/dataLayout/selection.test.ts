import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import {
  buildCleanupSelection,
  useDateRangeSelection,
  type LogSelectionMode,
} from "./selection";

type HookResult = ReturnType<typeof useDateRangeSelection>;

const renderSelectionHook = (initialProps: {
  defaultMode: LogSelectionMode;
  initialStartOffset: number;
}) => {
  let latest!: HookResult;
  const Harness = (props: {
    defaultMode: LogSelectionMode;
    initialStartOffset: number;
  }) => {
    latest = useDateRangeSelection(props);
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
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

describe("dataLayout selection", () => {
  it("builds cleanup selections for every mode", () => {
    const base = {
      today: "2026-03-15",
      day: "2026-03-10",
      startDay: "2026-03-01",
      endDay: "2026-03-07",
    };
    expect(buildCleanupSelection({ ...base, mode: "all" })).toEqual({
      mode: "all",
    });
    expect(buildCleanupSelection({ ...base, mode: "day" })).toEqual({
      mode: "day",
      day: "2026-03-10",
    });
    expect(buildCleanupSelection({ ...base, mode: "last7" })).toEqual({
      mode: "range",
      startDay: "2026-03-09",
      endDay: "2026-03-15",
    });
    expect(buildCleanupSelection({ ...base, mode: "last30" })).toEqual({
      mode: "range",
      startDay: "2026-02-14",
      endDay: "2026-03-15",
    });
    expect(buildCleanupSelection({ ...base, mode: "custom" })).toEqual({
      mode: "range",
      startDay: "2026-03-01",
      endDay: "2026-03-07",
    });
  });

  it("manages date range hook state and derived selections", () => {
    const today = formatLocalDayKey(new Date());
    const hook = renderSelectionHook({
      defaultMode: "last7",
      initialStartOffset: -6,
    });
    expect(hook.current.mode).toBe("last7");
    expect(hook.current.day).toBe(today);
    expect(hook.current.selection.mode).toBe("range");
    if (hook.current.selection.mode === "range") {
      expect(hook.current.startDay).toBe(hook.current.selection.startDay);
    }
    expect(hook.current.endDay).toBe(today);
    expect(hook.current.selection).toEqual({
      mode: "range",
      startDay: hook.current.startDay,
      endDay: today,
    });

    act(() => {
      hook.current.setMode("custom");
      hook.current.setDay("2026-03-01");
      hook.current.setStartDay("2026-03-02");
      hook.current.setEndDay("2026-03-03");
    });
    expect(hook.current.mode).toBe("custom");
    expect(hook.current.day).toBe("2026-03-01");
    expect(hook.current.selection).toEqual({
      mode: "range",
      startDay: "2026-03-02",
      endDay: "2026-03-03",
    });

    act(() => {
      hook.current.setMode("day");
    });
    expect(hook.current.selection).toEqual({
      mode: "day",
      day: "2026-03-01",
    });
    hook.unmount();
  });
});
