import React from "react";
import {
  Animated,
  PanResponder,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import { Circle, Polygon, Svg } from "react-native-svg";
import TestRenderer, { act } from "react-test-renderer";
import GridLayout from "@/src/components/GridLayout";
import { ScreenScrollContext } from "@/src/components/ScreenView";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  GRID_COLUMNS,
  GRID_RESOLUTIONS,
  GRID_ROWS,
} from "@/src/utils/layoutGrid";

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
  row: number,
  col: number,
  colSpan: number,
  rowSpan: number,
): LayoutItem => ({
  instanceId,
  widgetId: `widget.${instanceId}`,
  capabilityPrefix: `widget.${instanceId}`,
  source: "addon",
  size: colSpan === 18 ? "full" : colSpan === 10 ? "half" : "compact",
  visible: true,
  order: 0,
  row,
  col,
  colSpan,
  rowSpan,
});

describe("GridLayout 18x32 coordinate grid & drag behavior", () => {
  let activeRenderer: TestRenderer.ReactTestRenderer | null = null;
  let springSpy: jest.SpyInstance;
  let panResponderSpy: jest.SpyInstance;
  let animationFrameSpies: jest.SpyInstance[] = [];

  beforeEach(() => {
    springSpy = jest.spyOn(Animated, "spring").mockReturnValue({
      start: jest.fn((callback?: (result: { finished: boolean }) => void) =>
        callback?.({ finished: true }),
      ),
      stop: jest.fn(),
      reset: jest.fn(),
    });
    panResponderSpy = jest
      .spyOn(PanResponder, "create")
      .mockImplementation((config: any) => ({
        panHandlers: {
          onResponderGrant: (e: any, gesture?: any) =>
            config.onPanResponderGrant?.(e, gesture ?? { dx: 0, dy: 0 }),
          onResponderMove: (e: any, gesture?: any) =>
            config.onPanResponderMove?.(e, gesture ?? { dx: 0, dy: 0 }),
          onResponderRelease: (e: any, gesture?: any) =>
            config.onPanResponderRelease?.(e, gesture ?? { dx: 0, dy: 0 }),
          onResponderTerminate: (e: any, gesture?: any) =>
            config.onPanResponderTerminate?.(e, gesture ?? { dx: 0, dy: 0 }),
        },
        getInteractionHandle: () => undefined,
      } as any));
  });

  afterEach(async () => {
    springSpy.mockRestore();
    panResponderSpy.mockRestore();
    animationFrameSpies.forEach((spy) => spy.mockRestore());
    animationFrameSpies = [];
    if (activeRenderer) {
      const target = activeRenderer;
      activeRenderer = null;
      await act(async () => {
        target.unmount();
      });
    }
  });

  it("renders a real 18-vertical-lines by 32-horizontal-lines coordinate grid in edit mode and hides it in normal mode", async () => {
    const items = [makeItem("a", 0, 0, 4, 4), makeItem("b", 0, 4, 4, 4)];

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    // Trigger onLayout width = 900 -> exact cellWidth = 50 (900 / 18)
    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 800 } } });
    });

    for (let col = 0; col < GRID_COLUMNS; col += 1) {
      const vLine = renderer.root.findAllByProps({
        testID: `grid-vertical-line-${col}`,
      })[0];
      expect(vLine.props.style.left).toBe(col * 50);
    }
    expect(
      renderer.root.findAllByProps({ testID: `grid-vertical-line-${GRID_COLUMNS}` }),
    ).toHaveLength(0);

    for (let row = 0; row < GRID_ROWS; row += 1) {
      expect(
        renderer.root.findAllByProps({ testID: `grid-horizontal-line-${row}` })
          .length,
      ).toBeGreaterThan(0);
    }

    // Border-touching items align flush at x = 0..200 and x = 200..400
    const itemA = renderer.root.findAllByProps({ testID: "grid-item-a" })[0];
    const itemB = renderer.root.findAllByProps({ testID: "grid-item-b" })[0];
    const styleA = Object.assign({}, ...(Array.isArray(itemA.props.style) ? itemA.props.style : [itemA.props.style]));
    const styleB = Object.assign({}, ...(Array.isArray(itemB.props.style) ? itemB.props.style : [itemB.props.style]));
    expect(styleA.left).toBe(0);
    expect(styleA.width).toBe(200);
    expect(styleB.left).toBe(200);
    expect(styleB.width).toBe(200);

    // Non-edit mode renders without edit grid overlay or drag handles
    await act(async () => {
      renderer.update(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode={false}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "coordinate-grid-lines" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "customization-drag-handle-a" }),
    ).toHaveLength(0);
  });

  it("renders the high-precision grid with proportional item bounds", async () => {
    const items = [makeItem("precision", 2, 10, 8, 2)];
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.highPrecision}
          editMode
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 800 } },
      });
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-vertical-line-35" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findAllByProps({ testID: "grid-vertical-line-36" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "grid-horizontal-line-64" }).length,
    ).toBeGreaterThan(0);
    const item = renderer.root.findByProps({ testID: "grid-item-precision" });
    const style = Object.assign(
      {},
      ...(Array.isArray(item.props.style) ? item.props.style : [item.props.style]),
    );
    expect(style.left).toBe(250);
    expect(style.width).toBe(200);
  });

  it("wires drag gestures to grid coordinate steps, collision preview, and drop callbacks", async () => {
    const items = [makeItem("a", 0, 0, 4, 4), makeItem("b", 0, 8, 4, 4)];
    const onMoveItem = jest.fn(() => true);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="b"
          onMoveItem={onMoveItem}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 800 } } });
    });

    const itemB = renderer.root.findAllByProps({ testID: "grid-item-b" })[0];

    const fakeEvent = {} as GestureResponderEvent;

    await act(async () => {
      itemB.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
      // Drag 1 cell right (+50px = +1 col -> col = 9)
      itemB.props.onResponderMove(fakeEvent, { dx: 50, dy: 0 });
    });

    const preview = renderer.root.findAllByProps({
      testID: "grid-drop-preview",
    })[0];
    expect(preview.props.style.left).toBe(450);
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }),
    ).toHaveLength(0);

    // Drag left onto occupied item A: the dragged item stays at col 0 while A is previewed below it.
    await act(async () => {
      itemB.props.onResponderMove(fakeEvent, { dx: -400, dy: 0 });
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }).length,
    ).toBeGreaterThan(0);
    const resolvedPreview = renderer.root.findAllByProps({
      testID: "grid-drop-preview",
    })[0];
    expect(resolvedPreview.props.style.left).toBe(0);
    const pushedItem = renderer.root.findByProps({ testID: "grid-item-a" });
    const pushedItemStyle = Object.assign(
      {},
      ...(Array.isArray(pushedItem.props.style)
        ? pushedItem.props.style
        : [pushedItem.props.style]),
    );
    expect(pushedItemStyle.top).toBeGreaterThan(0);

    await act(async () => {
      itemB.props.onResponderRelease(fakeEvent, { dx: -400, dy: 0 });
    });
    expect(onMoveItem).toHaveBeenCalledWith(items[1], 0, 0);
  });

  it("uses the measured item bounds for the drag preview instead of its stored span", async () => {
    const item = makeItem("measured", 0, 0, 2, 2);
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={[item]}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId={item.instanceId}
          renderItem={() => <View testID="measured-content" />}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 800 } },
      });
    });

    const content = renderer.root.findByProps({
      testID: `grid-item-content-${item.instanceId}`,
    });
    const itemContainer = renderer.root.findByProps({
      testID: `grid-item-${item.instanceId}`,
    });
    const itemStyle = Object.assign(
      {},
      ...(Array.isArray(itemContainer.props.style)
        ? itemContainer.props.style
        : [itemContainer.props.style]),
    );
    const rowHeight = itemStyle.height / 2;
    const cellWidth = 900 / GRID_COLUMNS;
    const renderedContent = renderer.root.findByProps({
      testID: "measured-content",
    });

    await act(async () => {
      content.props.onLayout({
        nativeEvent: {
          layout: {
            x: 0,
            y: 0,
            width: cellWidth * 2,
            height: rowHeight * 2,
          },
        },
      });
      renderedContent.props.onLayout({
        nativeEvent: {
          layout: {
            x: 0,
            y: 0,
            width: cellWidth * 4,
            height: rowHeight * 4 + 1,
          },
        },
      });
    });

    const measuredItem = renderer.root.findByProps({
      testID: `grid-item-${item.instanceId}`,
    });
    const fakeEvent = {} as GestureResponderEvent;
    await act(async () => {
      measuredItem.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
    });

    const outline = renderer.root.findByProps({
      testID: `grid-item-selection-outline-${item.instanceId}`,
    });
    const outlineRect = outline.props.style[1];
    const preview = renderer.root.findByProps({ testID: "grid-drop-preview" });
    // Engine slot, selection outline, and drag overlay all share the exact measured bounds (no Math.ceil cell inflation)
    expect(preview.props.style.width).toBe(outlineRect.width);
    expect(preview.props.style.height).toBe(outlineRect.height);
    expect(preview.props.style.width).toBe(cellWidth * 4);
    expect(preview.props.style.height).toBe(rowHeight * 4 + 1);
    const updatedSlotStyle = Object.assign(
      {},
      ...(Array.isArray(measuredItem.props.style)
        ? measuredItem.props.style
        : [measuredItem.props.style]),
    );
    expect(updatedSlotStyle.width).toBe(cellWidth * 4);
    expect(updatedSlotStyle.height).toBe(rowHeight * 4 + 1);
  });

  it("keeps drag preview and collision preview locked 1:1 to selection bounds and shape for intrinsic circular widgets", async () => {
    const items = [
      makeItem("mic", 0, 2, 4, 4),
      makeItem("target", 4, 2, 4, 4),
    ];
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="mic"
          renderItem={(item) =>
            item.instanceId === "mic" ? (
              <View style={{ width: 64, height: 64, borderRadius: 32 }} />
            ) : (
              <Text>{item.instanceId}</Text>
            )
          }
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 800 } },
      });
    });

    const micItem = renderer.root.findByProps({ testID: "grid-item-mic" });
    const micStyle = Object.assign(
      {},
      ...(Array.isArray(micItem.props.style)
        ? micItem.props.style
        : [micItem.props.style]),
    );
    const cellWidth = 900 / GRID_COLUMNS;
    const rowHeight = micStyle.height / 4;

    const micContent = renderer.root.findByProps({
      testID: "grid-item-content-mic",
    });
    await act(async () => {
      micContent.props.onLayout({
        nativeEvent: {
          layout: { x: 6, y: 4, width: 64, height: 64 },
        },
      });
    });

    const updatedMicStyle = Object.assign(
      {},
      ...(Array.isArray(micItem.props.style)
        ? micItem.props.style
        : [micItem.props.style]),
    );
    // Engine slot itself matches exact measured bounds in grid coordinates
    expect(updatedMicStyle.left).toBe(2 * cellWidth + 6);
    expect(updatedMicStyle.top).toBe(4);
    expect(updatedMicStyle.width).toBe(64);
    expect(updatedMicStyle.height).toBe(64);

    const outlineBefore = renderer.root.findByProps({
      testID: "grid-item-selection-outline-mic",
    });
    expect(outlineBefore.props.style[1]).toEqual({
      left: 0,
      top: 0,
      width: 64,
      height: 64,
    });

    const fakeEvent = {} as GestureResponderEvent;
    await act(async () => {
      micItem.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
    });

    const dropAtStart = renderer.root.findByProps({
      testID: "grid-drop-preview",
    });
    expect(dropAtStart.props.style.left).toBe(2 * cellWidth + 6);
    expect(dropAtStart.props.style.top).toBe(4);
    expect(dropAtStart.props.style.width).toBe(64);
    expect(dropAtStart.props.style.height).toBe(64);
    expect(dropAtStart.props.style.borderRadius).toBe(32);

    // Drag down onto occupied item "target" and simulate mid-drag layout mutation
    await act(async () => {
      micItem.props.onResponderMove(fakeEvent, { dx: 0, dy: 4 * rowHeight });
      micContent.props.onLayout({
        nativeEvent: {
          layout: { x: 0, y: 0, width: 220, height: 140 },
        },
      });
    });

    const collisionPreview = renderer.root.findByProps({
      testID: "grid-collision-preview",
    });
    expect(collisionPreview.props.style.left).toBe(2 * cellWidth + 6);
    expect(collisionPreview.props.style.top).toBe(4 * rowHeight + 4);
    expect(collisionPreview.props.style.width).toBe(64);
    expect(collisionPreview.props.style.height).toBe(64);
    expect(collisionPreview.props.style.borderRadius).toBe(32);

    const dropDuringDrag = renderer.root.findByProps({
      testID: "grid-drop-preview",
    });
    expect(dropDuringDrag.props.style.width).toBe(64);
    expect(dropDuringDrag.props.style.height).toBe(64);
    expect(dropDuringDrag.props.style.borderRadius).toBe(32);

    const outlineDuringDrag = renderer.root.findByProps({
      testID: "grid-item-selection-outline-mic",
    });
    expect(outlineDuringDrag.props.style[1]).toEqual({
      left: 0,
      top: 0,
      width: 64,
      height: 64,
    });

    await act(async () => {
      micItem.props.onResponderRelease(fakeEvent, { dx: 0, dy: 0 });
    });

    // Exit editMode (cancel/reset simulation) and re-enter editMode: zero stale previews or bounds persist
    await act(async () => {
      renderer.update(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode={false}
          selectedItemId={null}
          renderItem={(item) =>
            item.instanceId === "mic" ? (
              <View style={{ width: 64, height: 64, borderRadius: 32 }} />
            ) : (
              <Text>{item.instanceId}</Text>
            )
          }
        />,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-drop-preview" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({
        testID: "grid-item-selection-outline-mic",
      }),
    ).toHaveLength(0);

    await act(async () => {
      renderer.update(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="mic"
          renderItem={(item) =>
            item.instanceId === "mic" ? (
              <View style={{ width: 64, height: 64, borderRadius: 32 }} />
            ) : (
              <Text>{item.instanceId}</Text>
            )
          }
        />,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-drop-preview" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({
        testID: "grid-item-selection-outline-mic",
      }),
    ).toHaveLength(0);
  });

  it("keeps the drag preview stable in open vertical space and pushes only on cell overlap", async () => {
    const items = [
      makeItem("moving", 8, 0, 4, 4),
      makeItem("stationary", 0, 0, 4, 4),
    ];
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="moving"
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 800 } },
      });
    });

    const movingItem = renderer.root.findByProps({ testID: "grid-item-moving" });
    const itemStyle = Object.assign(
      {},
      ...(Array.isArray(movingItem.props.style)
        ? movingItem.props.style
        : [movingItem.props.style]),
    );
    const rowHeight = itemStyle.height / 4;
    const fakeEvent = {} as GestureResponderEvent;

    await act(async () => {
      movingItem.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
      movingItem.props.onResponderMove(fakeEvent, { dx: 0, dy: -4 * rowHeight });
    });

    let dropPreview = renderer.root.findByProps({ testID: "grid-drop-preview" });
    expect(dropPreview.props.style.top).toBe(4 * rowHeight);
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }),
    ).toHaveLength(0);
    const stationaryItem = renderer.root.findByProps({
      testID: "grid-item-stationary",
    });
    const stationaryStyle = Object.assign(
      {},
      ...(Array.isArray(stationaryItem.props.style)
        ? stationaryItem.props.style
        : [stationaryItem.props.style]),
    );
    expect(stationaryStyle.top).toBe(0);

    await act(async () => {
      movingItem.props.onResponderMove(fakeEvent, { dx: 0, dy: -5 * rowHeight });
    });
    dropPreview = renderer.root.findByProps({ testID: "grid-drop-preview" });
    expect(dropPreview.props.style.top).toBe(3 * rowHeight);
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }).length,
    ).toBeGreaterThan(0);

    await act(async () => {
      movingItem.props.onResponderRelease(fakeEvent, { dx: 0, dy: -5 * rowHeight });
    });
  });

  it.each([
    { edge: "lower", moveY: 10_000, startRow: 0, expectedRow: 1, direction: 1 },
    { edge: "upper", moveY: 0, startRow: 4, expectedRow: 3, direction: -1 },
  ])(
    "auto-scrolls at the $edge screen edge, updates the drop row, and stops when leaving the edge",
    async ({ moveY, startRow, expectedRow, direction }) => {
      const items = [
        makeItem("a", startRow, 0, 4, 4),
        makeItem("stationary", 12, 0, 4, 4),
      ];
      const onMoveItem = jest.fn(() => true);
      const scrollBy = jest.fn((delta: number) => delta);
      const callbacks = new Map<number, FrameRequestCallback>();
      let nextFrameId = 0;
      animationFrameSpies = [
        jest
          .spyOn(globalThis, "requestAnimationFrame")
          .mockImplementation((callback) => {
            const id = nextFrameId++;
            callbacks.set(id, callback);
            return id;
          }),
        jest
          .spyOn(globalThis, "cancelAnimationFrame")
          .mockImplementation((id) => {
            if (typeof id === "number") callbacks.delete(id);
          }),
      ];

      let renderer!: TestRenderer.ReactTestRenderer;
      await act(async () => {
        renderer = TestRenderer.create(
          <ScreenScrollContext.Provider value={scrollBy}>
            <GridLayout
              items={items}
              grid={GRID_RESOLUTIONS.standard}
              editMode
              selectedItemId="a"
              onMoveItem={onMoveItem}
              renderItem={(item) => <Text>{item.instanceId}</Text>}
            />
          </ScreenScrollContext.Provider>,
        );
        activeRenderer = renderer;
      });

      const item = renderer.root.findByProps({ testID: "grid-item-a" });
      const fakeEvent = {} as GestureResponderEvent;
      const gesture = { dx: 0, dy: 0, moveY };
      await act(async () => {
        item.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
        item.props.onResponderMove(fakeEvent, gesture);
      });
      expect(callbacks.size).toBe(1);

      const firstScheduledFrame = callbacks.entries().next().value;
      expect(firstScheduledFrame).toBeDefined();
      if (!firstScheduledFrame) return;
      let frameId = firstScheduledFrame[0];
      for (let frame = 0; frame < 2; frame += 1) {
        const scheduledFrame = callbacks.entries().next().value;
        expect(scheduledFrame).toBeDefined();
        if (!scheduledFrame) return;
        frameId = scheduledFrame[0];
        callbacks.delete(frameId);
        await act(async () => scheduledFrame[1](frame * 16));
      }
      expect(scrollBy).toHaveBeenCalledWith(expect.any(Number));
      expect(Math.sign(scrollBy.mock.calls[0][0])).toBe(direction);
      const preview = renderer.root.findByProps({ testID: "grid-drop-preview" });
      const itemStyle = Object.assign(
        {},
        ...(Array.isArray(item.props.style)
          ? item.props.style
          : [item.props.style]),
      );
      expect(preview.props.style.top).toBe(
        expectedRow * (itemStyle.height / 4),
      );
      expect(
        renderer.root.findAllByProps({ testID: "grid-collision-preview" }),
      ).toHaveLength(0);

      await act(async () => {
        item.props.onResponderMove(fakeEvent, { dx: 0, dy: 0, moveY: 150 });
      });
      expect(callbacks.has(frameId + 1)).toBe(false);
      expect(globalThis.cancelAnimationFrame).toHaveBeenCalledWith(frameId + 1);

      await act(async () => item.props.onResponderRelease(fakeEvent, gesture));
      expect(onMoveItem).toHaveBeenCalledWith(items[0], expectedRow, 0);
    },
  );

  it("selects an item on tap, shows selection styling, and omits persistent inline controls", async () => {
    const items = [makeItem("a", 0, 0, 4, 4)];
    const onSelectItem = jest.fn();

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="a"
          onSelectItem={onSelectItem}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const selectButton = renderer.root.findByProps({
      testID: "customization-select-item-a",
    });
    await act(async () => selectButton.props.onPress());

    expect(onSelectItem).toHaveBeenCalledWith(items[0]);
    const content = renderer.root.findByProps({
      testID: "grid-item-content-a",
    });
    await act(async () => {
      content.props.onLayout({
        nativeEvent: {
          layout: { x: 3, y: 5, width: 137, height: 53 },
        },
      });
    });
    const renderedA = renderer.root.findByProps({ testID: "grid-item-a" });
    const styleA = Object.assign(
      {},
      ...(Array.isArray(renderedA.props.style)
        ? renderedA.props.style
        : [renderedA.props.style]),
    );
    expect(styleA.left).toBe(3);
    expect(styleA.top).toBe(5);
    expect(styleA.width).toBe(137);
    expect(styleA.height).toBe(53);

    const outline = renderer.root.findByProps({
      testID: "grid-item-selection-outline-a",
    });
    expect(outline.props.style[1]).toEqual({
      left: 0,
      top: 0,
      width: 137,
      height: 53,
    });
    const renderedItem = renderer.root.findByProps({ testID: "grid-item-a" });
    expect(
      renderedItem.findAll((node) => {
        if (node.props.testID !== "grid-item-selection-outline-a") return false;
        const flatStyle = Object.assign(
          {},
          ...(Array.isArray(node.props.style)
            ? node.props.style
            : [node.props.style]),
        );
        return (
          flatStyle.borderColor === "#10b981" &&
          flatStyle.backgroundColor === "rgba(16, 185, 129, 0.15)"
        );
      }).length,
    ).toBeGreaterThan(0);
    await act(async () => {
      content.props.onLayout({
        nativeEvent: {
          layout: { x: 0, y: 0, width: 137, height: 0 },
        },
      });
    });
    expect(
      renderer.root.findAllByProps({
        testID: "grid-item-selection-outline-a",
      }),
    ).toHaveLength(0);
    const background = renderer.root.findByProps({
      testID: "grid-background-deselect",
    });
    expect(background).toBeTruthy();
    await act(async () => background.props.onPress());
    expect(onSelectItem).toHaveBeenLastCalledWith(null);
    expect(
      renderer.root.findAllByProps({
        testID: "customization-drag-handle-a",
      }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({
        testID: "customization-resize-button-a",
      }),
    ).toHaveLength(0);
  });

  it("keeps PanResponder stable and prevents preview/layout oscillation on small drags", async () => {
    const items = [makeItem("a", 0, 0, 4, 4), makeItem("b", 0, 6, 4, 4)];
    const onMoveItem = jest.fn(() => true);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="a"
          onMoveItem={onMoveItem}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 800 } } });
    });

    const panCreateCallsAfterInit = panResponderSpy.mock.calls.length;
    const itemA = renderer.root.findByProps({ testID: "grid-item-a" });
    const contentA = renderer.root.findByProps({ testID: "grid-item-content-a" });
    const fakeEvent = {} as GestureResponderEvent;

    await act(async () => {
      contentA.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 200, height: 96 } },
      });
    });

    // Small boundary jitter around 0.5 * cellWidth (25px) should not flip preview or recreate PanResponder
    await act(async () => {
      itemA.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
      itemA.props.onResponderMove(fakeEvent, { dx: 24, dy: 0 });
      itemA.props.onResponderMove(fakeEvent, { dx: 26, dy: 0 });
      itemA.props.onResponderMove(fakeEvent, { dx: 24, dy: 0 });
      // Re-entrant onLayout during active drag is ignored
      contentA.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 201, height: 97 } },
      });
      container.props.onLayout({
        nativeEvent: { layout: { width: 902, height: 800 } },
      });
    });

    expect(panResponderSpy.mock.calls.length).toBe(panCreateCallsAfterInit);
    const preview = renderer.root.findByProps({ testID: "grid-drop-preview" });
    expect(preview.props.style.left).toBe(0);

    await act(async () => {
      itemA.props.onResponderRelease(fakeEvent, { dx: 24, dy: 0 });
    });
    expect(onMoveItem).not.toHaveBeenCalled();
  });

  it("derives automatic spans from rendered elements so open space does not shift other items", async () => {
    const items = [
      makeItem("slim", 0, 0, 18, 5),
      makeItem("mover", 5, 0, 4, 2),
    ];
    const onMoveItem = jest.fn(() => true);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="mover"
          onMoveItem={onMoveItem}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 800 } } });
    });

    const slimItem = renderer.root.findByProps({ testID: "grid-item-slim" });
    const slimStyle = Object.assign(
      {},
      ...(Array.isArray(slimItem.props.style)
        ? slimItem.props.style
        : [slimItem.props.style]),
    );
    const rowHeight = slimStyle.height / 5;

    // Slim banner renders at only 1.5 * rowHeight -> automatic rowSpan = 2 (instead of 5)
    const slimContent = renderer.root.findByProps({
      testID: "grid-item-content-slim",
    });
    await act(async () => {
      slimContent.props.onLayout({
        nativeEvent: {
          layout: { x: 0, y: 0, width: 900, height: Math.round(rowHeight * 1.5) },
        },
      });
    });

    // Drag mover up by 3 rows (from row 5 to row 2, directly touching slim's 2-row bottom border)
    const mover = renderer.root.findByProps({ testID: "grid-item-mover" });
    const fakeEvent = {} as GestureResponderEvent;
    await act(async () => {
      mover.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
      mover.props.onResponderMove(fakeEvent, { dx: 0, dy: -3 * rowHeight });
    });

    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }),
    ).toHaveLength(0);
    const slimAfterDragStyle = Object.assign(
      {},
      ...(Array.isArray(slimItem.props.style)
        ? slimItem.props.style
        : [slimItem.props.style]),
    );
    expect(slimAfterDragStyle.top).toBe(0);

    await act(async () => {
      mover.props.onResponderRelease(fakeEvent, { dx: 0, dy: -3 * rowHeight });
    });
    expect(onMoveItem).toHaveBeenCalledWith(items[1], 2, 0);
  });

  it("adapts selection outlines to rounded corners, full circles, and geometric polygon shapes", async () => {
    const items = [
      makeItem("rounded", 0, 0, 4, 4),
      makeItem("circle", 0, 4, 4, 4),
      makeItem("polygon", 0, 8, 4, 4),
    ];

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="circle"
          renderItem={(item) => {
            if (item.instanceId === "rounded") {
              return (
                <View style={{ width: 120, height: 60, borderRadius: 16 }} />
              );
            }
            if (item.instanceId === "circle") {
              return (
                <View style={{ width: 64, height: 64, borderRadius: 32 }} />
              );
            }
            return (
              <Svg width={80} height={80} viewBox="0 0 80 80">
                <Polygon points="40,0 80,80 0,80" />
              </Svg>
            );
          }}
        />,
      );
      activeRenderer = renderer;
    });

    await act(async () => {
      renderer.root
        .findByProps({ testID: "grid-item-content-rounded" })
        .props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 120, height: 60 } },
        });
      renderer.root
        .findByProps({ testID: "grid-item-content-circle" })
        .props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 64, height: 64 } },
        });
      renderer.root
        .findByProps({ testID: "grid-item-content-polygon" })
        .props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 80, height: 80 } },
        });
    });

    const roundedOutline = renderer.root.findByProps({
      testID: "grid-item-selection-outline-rounded",
    });
    const roundedStyle = Object.assign({}, ...roundedOutline.props.style);
    expect(roundedStyle.borderRadius).toBe(16);

    const circleOutline = renderer.root.findByProps({
      testID: "grid-item-selection-outline-circle",
    });
    const circleStyle = Object.assign({}, ...circleOutline.props.style);
    expect(circleStyle.borderRadius).toBe(32);
    expect(circleStyle.width).toBe(64);
    expect(circleStyle.height).toBe(64);

    const polygonOutline = renderer.root.findByProps({
      testID: "grid-item-selection-outline-polygon",
    });
    expect(polygonOutline.findAllByType(Polygon)).toHaveLength(1);
    expect(Circle).toBeDefined();
  });

  it("invalidates stale layout measurements on container resize and commits pixel-resolved neighbor pushes", async () => {
    const items = [
      makeItem("small", 0, 0, 4, 2),
      makeItem("neighbor", 0, 1, 4, 2),
    ];
    const onCommitGridMove = jest.fn(() => true);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="small"
          onCommitGridMove={onCommitGridMove}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 800 } },
      });
    });

    // small renders at only 40px wide (< 50px cellWidth); neighbor renders at 40px wide at col 1 (x = 50)
    await act(async () => {
      renderer.root
        .findByProps({ testID: "grid-item-content-small" })
        .props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 40, height: 40 } },
        });
      renderer.root
        .findByProps({ testID: "grid-item-content-neighbor" })
        .props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 40, height: 40 } },
        });
    });

    // Because real widths are 40px (not bloated 200px 4-col slots), neighbor stays on row 0 without being pushed down!
    const neighborSlot = renderer.root.findByProps({
      testID: "grid-item-neighbor",
    });
    const neighborStyle = Object.assign(
      {},
      ...(Array.isArray(neighborSlot.props.style)
        ? neighborSlot.props.style
        : [neighborSlot.props.style]),
    );
    expect(neighborStyle.top).toBe(0);
    expect(neighborStyle.width).toBe(40);

    // Drag small 1 col right (onto neighbor at col 1): pushes neighbor and commits exact resolved move
    const smallSlot = renderer.root.findByProps({ testID: "grid-item-small" });
    const fakeEvent = {} as GestureResponderEvent;
    await act(async () => {
      smallSlot.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
      smallSlot.props.onResponderMove(fakeEvent, { dx: 50, dy: 0 });
      smallSlot.props.onResponderRelease(fakeEvent, { dx: 50, dy: 0 });
    });
    expect(onCommitGridMove).toHaveBeenCalledWith(
      expect.objectContaining({ instanceId: "small" }),
      0,
      1,
      [expect.objectContaining({ instanceId: "neighbor", row: 2, col: 1 })],
      expect.objectContaining({ colSpan: 1, rowSpan: 2 }),
    );

    // Container resize clears stale measured selection outline until re-measured
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 360, height: 800 } },
      });
    });
    expect(
      renderer.root.findAllByProps({
        testID: "grid-item-selection-outline-small",
      }),
    ).toHaveLength(0);
  });
});
