import React from "react";
import {
  Animated,
  PanResponder,
  Text,
  type GestureResponderEvent,
} from "react-native";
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
    const outline = renderer.root.findByProps({
      testID: "grid-item-selection-outline-a",
    });
    expect(outline.props.style[1]).toEqual({
      left: 3,
      top: 5,
      width: 137,
      height: 53,
    });
    const renderedItem = renderer.root.findByProps({ testID: "grid-item-a" });
    expect(
      renderedItem.findAll(
        (node) =>
          node.props.testID === "grid-item-selection-outline-a" &&
          node.props.className.includes(
            "border-emerald-500 bg-emerald-500/15",
          ),
      ).length,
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
});
