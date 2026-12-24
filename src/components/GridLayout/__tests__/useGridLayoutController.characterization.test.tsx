import React from "react";
import type { LayoutChangeEvent } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import {
  useGridLayoutController,
  type GridLayoutProps,
} from "../useGridLayoutController";
import type { LayoutItem } from "@/src/store/customizationStore";
import { GRID_RESOLUTIONS } from "@/src/utils/layoutGrid";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      dir: () => "ltr",
    },
  }),
}));

const makeItem = (
  instanceId: string,
  overrides: Partial<LayoutItem> = {},
): LayoutItem => ({
  instanceId,
  widgetId: `widget.${instanceId}`,
  capabilityPrefix: `widget.${instanceId}`,
  source: "addon",
  size: "compact",
  visible: true,
  order: 0,
  row: 0,
  col: 0,
  colSpan: 4,
  rowSpan: 2,
  ...overrides,
});

const makeLayoutEvent = (width: number, height: number): LayoutChangeEvent =>
  ({
    nativeEvent: { layout: { x: 0, y: 0, width, height } },
  }) as LayoutChangeEvent;

type ControllerApi = ReturnType<typeof useGridLayoutController>;
type ControllerProps = Omit<GridLayoutProps, "renderItem" | "onSelectItem">;

const renderController = (initialProps: ControllerProps) => {
  let latest!: ControllerApi;
  const Harness = (props: ControllerProps) => {
    latest = useGridLayoutController(props);
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<Harness {...initialProps} />);
  });
  return {
    get current() {
      return latest;
    },
    update: (nextProps: ControllerProps) => {
      act(() => {
        renderer.update(<Harness {...nextProps} />);
      });
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

describe("useGridLayoutController characterization", () => {
  it("computes normal row offsets from measured item heights and hides empty normal mode", () => {
    const emptyHook = renderController({
      items: [],
      grid: GRID_RESOLUTIONS.standard,
      editMode: false,
    });
    expect(emptyHook.current.shouldRender).toBe(false);
    expect(emptyHook.current.containerHeight).toBe(0);
    emptyHook.unmount();

    const itemA = makeItem("a", { order: 0, row: 0, col: 0, colSpan: 18, rowSpan: 2 });
    const itemB = makeItem("b", { order: 1, row: 2, col: 0, colSpan: 18, rowSpan: 2 });
    const hook = renderController({
      items: [itemA, itemB],
      grid: GRID_RESOLUTIONS.standard,
      editMode: false,
    });

    expect(hook.current.shouldRender).toBe(true);
    act(() => {
      hook.current.handleNormalItemLayout("a", makeLayoutEvent(900, 110));
    });

    const descB = hook.current.cellDescriptors.find(
      (d) => d.item.instanceId === "b",
    )!;
    expect(descB.style.top).toBe(120);
    hook.unmount();
  });

  it("deduplicates identical drag previews and builds collision + drop overlays", () => {
    const itemA = makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 });
    const itemB = makeItem("b", { order: 1, row: 0, col: 4, colSpan: 4, rowSpan: 2 });
    const hook = renderController({
      items: [itemA, itemB],
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
    });

    act(() => {
      hook.current.handleContainerLayout(makeLayoutEvent(900, 800));
    });

    act(() => {
      hook.current.handleDragPreview(itemB, 0, 0);
    });
    const firstOverlays = hook.current.overlays;
    expect(firstOverlays.map((o) => o.testID)).toEqual([
      "grid-collision-preview",
      "grid-drop-preview",
    ]);

    // Repeating exact same preview preserves referential equality
    act(() => {
      hook.current.handleDragPreview(itemB, 0, 0);
    });
    expect(hook.current.overlays).toBe(firstOverlays);

    // Dragging to a non-colliding cell keeps only drop preview
    act(() => {
      hook.current.handleDragPreview(itemB, 4, 8);
    });
    expect(hook.current.overlays.map((o) => o.testID)).toEqual([
      "grid-drop-preview",
    ]);
    hook.unmount();
  });

  it("defers bounds measurement for actively dragged item and flushes pending container width on drag end", () => {
    const itemA = makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 });
    const onMeasuredSpanChange = jest.fn();
    const hook = renderController({
      items: [itemA],
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      onMeasuredSpanChange,
    });

    act(() => {
      hook.current.handleContainerLayout(makeLayoutEvent(900, 800));
    });
    expect(hook.current.gridContext.cellWidth).toBe(50);

    // Begin dragging itemA
    act(() => {
      hook.current.handleDragPreview(itemA, 0, 2);
    });

    // Measurement during active drag for itemA is ignored
    act(() => {
      hook.current.handleItemBoundsChange("a", {
        bounds: { x: 0, y: 0, width: 320, height: 140 },
        shape: { kind: "rect" },
        isIntrinsicWidth: false,
      });
    });
    expect(onMeasuredSpanChange).not.toHaveBeenCalled();

    // Container width change during drag is deferred
    act(() => {
      hook.current.handleContainerLayout(makeLayoutEvent(540, 800));
    });
    expect(hook.current.gridContext.cellWidth).toBe(50);

    // Ending drag flushes pending container width and clears overlays
    act(() => {
      hook.current.handleDragEnd();
    });
    expect(hook.current.overlays).toHaveLength(0);
    expect(hook.current.gridContext.cellWidth).toBe(30);

    // Subsequent measurement outside drag is applied and reported
    act(() => {
      hook.current.handleItemBoundsChange("a", {
        bounds: { x: 0, y: 0, width: 240, height: 120 },
        shape: { kind: "rect" },
        isIntrinsicWidth: false,
      });
    });
    expect(onMeasuredSpanChange).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("commits push-back placements through onCommitGridMove", () => {
    const itemA = makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 });
    const itemB = makeItem("b", { order: 1, row: 0, col: 4, colSpan: 4, rowSpan: 2 });
    const onCommitGridMove = jest.fn(() => true);
    const hook = renderController({
      items: [itemA, itemB],
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      onCommitGridMove,
    });

    act(() => {
      hook.current.handleContainerLayout(makeLayoutEvent(900, 800));
    });

    let committed = false;
    act(() => {
      committed = hook.current.handleCommitItemMove(itemB, 0, 0);
    });
    expect(committed).toBe(true);
    expect(onCommitGridMove).toHaveBeenCalledWith(
      expect.objectContaining({ instanceId: "b" }),
      0,
      0,
      [{ instanceId: "a", row: 2, col: 0 }],
      { colSpan: 4, rowSpan: 2 },
    );
    hook.unmount();
  });
});
