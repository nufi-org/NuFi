import React from "react";
import { Text, View } from "react-native";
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
import {
  buildLayoutItem,
  createRafQueue,
  emitLayout,
  expectPreviewAbsent,
  fakeGestureEvent,
  flattenStyle,
  getNodeStyle,
  mockAnimatedSpring,
  mockPanResponderCreate,
  performDrag,
} from "./gridLayoutTestFixtures";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      dir: () => "ltr",
    },
  }),
}));

describe("GridLayout 18x32 coordinate grid & drag behavior", () => {
  let activeRenderer: TestRenderer.ReactTestRenderer | null = null;
  let springSpy: jest.SpyInstance;
  let panResponderSpy: jest.SpyInstance;
  let animationFrameSpies: jest.SpyInstance[] = [];

  const mountGrid = async (
    props: Omit<React.ComponentProps<typeof GridLayout>, "renderItem"> & {
      renderItem?: React.ComponentProps<typeof GridLayout>["renderItem"];
      scrollBy?: (delta: number) => number;
      layoutWidth?: number;
      layoutHeight?: number;
    },
  ): Promise<TestRenderer.ReactTestRenderer> => {
    const {
      renderItem = (item: LayoutItem) => <Text>{item.instanceId}</Text>,
      scrollBy,
      layoutWidth,
      layoutHeight = 800,
      ...gridProps
    } = props;
    const element = <GridLayout {...gridProps} renderItem={renderItem} />;
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        scrollBy ? (
          <ScreenScrollContext.Provider value={scrollBy}>
            {element}
          </ScreenScrollContext.Provider>
        ) : (
          element
        ),
      );
      activeRenderer = renderer;
    });
    if (layoutWidth !== undefined) {
      await emitLayout(
        renderer.root.findByProps({ testID: "grid-layout-edit" }),
        { width: layoutWidth, height: layoutHeight },
      );
    }
    return renderer;
  };

  beforeEach(() => {
    springSpy = mockAnimatedSpring();
    panResponderSpy = mockPanResponderCreate();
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
    const items = [
      buildLayoutItem({ instanceId: "a", row: 0, col: 0, colSpan: 4, rowSpan: 4 }),
      buildLayoutItem({ instanceId: "b", row: 0, col: 4, colSpan: 4, rowSpan: 4 }),
    ];
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      layoutWidth: 900,
    });

    for (let col = 0; col < GRID_COLUMNS; col += 1) {
      const vLine = renderer.root.findAllByProps({
        testID: `grid-vertical-line-${col}`,
      })[0];
      expect(vLine.props.style.left).toBe(col * 50);
    }
    expectPreviewAbsent(renderer, `grid-vertical-line-${GRID_COLUMNS}`);
    for (let row = 0; row < GRID_ROWS; row += 1) {
      expect(
        renderer.root.findAllByProps({ testID: `grid-horizontal-line-${row}` })
          .length,
      ).toBeGreaterThan(0);
    }

    expect(getNodeStyle(renderer, "grid-item-a")).toMatchObject({ left: 0, width: 200 });
    expect(getNodeStyle(renderer, "grid-item-b")).toMatchObject({ left: 200, width: 200 });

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
    expectPreviewAbsent(renderer, "coordinate-grid-lines");
    expectPreviewAbsent(renderer, "customization-drag-handle-a");
  });

  it("renders the high-precision grid with proportional item bounds", async () => {
    const renderer = await mountGrid({
      items: [
        buildLayoutItem({ instanceId: "precision", row: 2, col: 10, colSpan: 8, rowSpan: 2 }),
      ],
      grid: GRID_RESOLUTIONS.highPrecision,
      editMode: true,
      layoutWidth: 900,
    });

    expect(
      renderer.root.findAllByProps({ testID: "grid-vertical-line-35" }).length,
    ).toBeGreaterThan(0);
    expectPreviewAbsent(renderer, "grid-vertical-line-36");
    expect(
      renderer.root.findAllByProps({ testID: "grid-horizontal-line-64" }).length,
    ).toBeGreaterThan(0);
    expect(getNodeStyle(renderer, "grid-item-precision")).toMatchObject({
      left: 250,
      width: 200,
    });
  });

  it("wires drag gestures to grid coordinate steps, collision preview, and drop callbacks", async () => {
    const items = [
      buildLayoutItem({ instanceId: "a", row: 0, col: 0, colSpan: 4, rowSpan: 4 }),
      buildLayoutItem({ instanceId: "b", row: 0, col: 8, colSpan: 4, rowSpan: 4 }),
    ];
    const onMoveItem = jest.fn(() => true);
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "b",
      onMoveItem,
      layoutWidth: 900,
    });

    const itemB = renderer.root.findAllByProps({ testID: "grid-item-b" })[0];
    await performDrag(itemB, [{ dx: 50, dy: 0 }]);
    expect(getNodeStyle(renderer, "grid-drop-preview").left).toBe(450);
    expectPreviewAbsent(renderer, "grid-collision-preview");

    await act(async () => {
      itemB.props.onResponderMove(fakeGestureEvent, { dx: -400, dy: 0 });
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }).length,
    ).toBeGreaterThan(0);
    expect(getNodeStyle(renderer, "grid-drop-preview").left).toBe(0);
    expect(Number(getNodeStyle(renderer, "grid-item-a").top)).toBeGreaterThan(0);

    await act(async () => {
      itemB.props.onResponderRelease(fakeGestureEvent, { dx: -400, dy: 0 });
    });
    expect(onMoveItem).toHaveBeenCalledWith(items[1], 0, 0);
  });

  it("uses measured item bounds for the drag preview instead of stored span", async () => {
    const item = buildLayoutItem({
      instanceId: "measured",
      row: 0,
      col: 0,
      colSpan: 2,
      rowSpan: 2,
    });
    const renderer = await mountGrid({
      items: [item],
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: item.instanceId,
      renderItem: () => <View testID="measured-content" />,
      layoutWidth: 900,
    });

    const rowHeight = Number(getNodeStyle(renderer, "grid-item-measured").height) / 2;
    const cellWidth = 900 / GRID_COLUMNS;
    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-measured" }),
      { width: cellWidth * 2, height: rowHeight * 2 },
    );
    await emitLayout(renderer.root.findByProps({ testID: "measured-content" }), {
      width: cellWidth * 4,
      height: rowHeight * 4 + 1,
    });

    const measuredItem = renderer.root.findByProps({ testID: "grid-item-measured" });
    await act(async () => {
      measuredItem.props.onResponderGrant(fakeGestureEvent, { dx: 0, dy: 0 });
    });

    const outlineRect = renderer.root.findByProps({
      testID: "grid-item-selection-outline-measured",
    }).props.style[1];
    const preview = getNodeStyle(renderer, "grid-drop-preview");
    expect(preview.width).toBe(outlineRect.width);
    expect(preview.height).toBe(outlineRect.height);
    expect(preview.width).toBe(cellWidth * 4);
    expect(preview.height).toBe(rowHeight * 4 + 1);
    expect(getNodeStyle(renderer, "grid-item-measured")).toMatchObject({
      width: cellWidth * 4,
      height: rowHeight * 4 + 1,
    });
  });

  it("locks drag and collision previews 1:1 to intrinsic circular widgets and resets on editMode toggle", async () => {
    const items = [
      buildLayoutItem({ instanceId: "mic", row: 0, col: 2, colSpan: 4, rowSpan: 4 }),
      buildLayoutItem({ instanceId: "target", row: 4, col: 2, colSpan: 4, rowSpan: 4 }),
    ];
    const renderCircleOrText = (item: LayoutItem) =>
      item.instanceId === "mic" ? (
        <View style={{ width: 64, height: 64, borderRadius: 32 }} />
      ) : (
        <Text>{item.instanceId}</Text>
      );
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "mic",
      renderItem: renderCircleOrText,
      layoutWidth: 900,
    });

    const cellWidth = 900 / GRID_COLUMNS;
    const rowHeight = Number(getNodeStyle(renderer, "grid-item-mic").height) / 4;
    const micContent = renderer.root.findByProps({ testID: "grid-item-content-mic" });
    await emitLayout(micContent, { x: 6, y: 4, width: 64, height: 64 });

    expect(getNodeStyle(renderer, "grid-item-mic")).toMatchObject({
      left: 2 * cellWidth + 6,
      top: 4,
      width: 64,
      height: 64,
    });
    expect(
      renderer.root.findByProps({ testID: "grid-item-selection-outline-mic" }).props.style[1],
    ).toEqual({ left: 0, top: 0, width: 64, height: 64 });

    const micItem = renderer.root.findByProps({ testID: "grid-item-mic" });
    await act(async () => {
      micItem.props.onResponderGrant(fakeGestureEvent, { dx: 0, dy: 0 });
    });
    expect(getNodeStyle(renderer, "grid-drop-preview")).toMatchObject({
      left: 2 * cellWidth + 6,
      top: 4,
      width: 64,
      height: 64,
      borderRadius: 32,
    });

    await act(async () => {
      micItem.props.onResponderMove(fakeGestureEvent, { dx: 0, dy: 4 * rowHeight });
      micContent.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 220, height: 140 } },
      });
    });
    expect(getNodeStyle(renderer, "grid-collision-preview")).toMatchObject({
      left: 2 * cellWidth + 6,
      top: 4 * rowHeight + 4,
      width: 64,
      height: 64,
      borderRadius: 32,
    });
    expect(getNodeStyle(renderer, "grid-drop-preview")).toMatchObject({
      width: 64,
      height: 64,
      borderRadius: 32,
    });
    expect(
      renderer.root.findByProps({ testID: "grid-item-selection-outline-mic" }).props.style[1],
    ).toEqual({ left: 0, top: 0, width: 64, height: 64 });

    await act(async () => {
      micItem.props.onResponderRelease(fakeGestureEvent, { dx: 0, dy: 0 });
    });

    for (const [editMode, selectedItemId] of [
      [false, null],
      [true, "mic"],
    ] as const) {
      await act(async () => {
        renderer.update(
          <GridLayout
            items={items}
            grid={GRID_RESOLUTIONS.standard}
            editMode={editMode}
            selectedItemId={selectedItemId}
            renderItem={renderCircleOrText}
          />,
        );
      });
      expectPreviewAbsent(renderer, "grid-drop-preview");
      expectPreviewAbsent(renderer, "grid-item-selection-outline-mic");
    }
  });

  it("keeps drag preview stable in open vertical space and pushes only on cell overlap", async () => {
    const renderer = await mountGrid({
      items: [
        buildLayoutItem({ instanceId: "moving", row: 8, col: 0, colSpan: 4, rowSpan: 4 }),
        buildLayoutItem({ instanceId: "stationary", row: 0, col: 0, colSpan: 4, rowSpan: 4 }),
      ],
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "moving",
      layoutWidth: 900,
    });

    const rowHeight = Number(getNodeStyle(renderer, "grid-item-moving").height) / 4;
    const movingItem = renderer.root.findByProps({ testID: "grid-item-moving" });
    await performDrag(movingItem, [{ dx: 0, dy: -4 * rowHeight }]);
    expect(getNodeStyle(renderer, "grid-drop-preview").top).toBe(4 * rowHeight);
    expectPreviewAbsent(renderer, "grid-collision-preview");
    expect(getNodeStyle(renderer, "grid-item-stationary").top).toBe(0);

    await act(async () => {
      movingItem.props.onResponderMove(fakeGestureEvent, { dx: 0, dy: -5 * rowHeight });
    });
    expect(getNodeStyle(renderer, "grid-drop-preview").top).toBe(3 * rowHeight);
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }).length,
    ).toBeGreaterThan(0);

    await act(async () => {
      movingItem.props.onResponderRelease(fakeGestureEvent, { dx: 0, dy: -5 * rowHeight });
    });
  });

  it.each([
    { edge: "lower", moveY: 10_000, startRow: 0, expectedRow: 1, direction: 1 },
    { edge: "upper", moveY: 0, startRow: 4, expectedRow: 3, direction: -1 },
  ])(
    "auto-scrolls at the $edge screen edge, updates the drop row, and stops when leaving the edge",
    async ({ moveY, startRow, expectedRow, direction }) => {
      const items = [
        buildLayoutItem({ instanceId: "a", row: startRow, col: 0, colSpan: 4, rowSpan: 4 }),
        buildLayoutItem({ instanceId: "stationary", row: 12, col: 0, colSpan: 4, rowSpan: 4 }),
      ];
      const onMoveItem = jest.fn(() => true);
      const scrollBy = jest.fn((delta: number) => delta);
      const raf = createRafQueue();
      animationFrameSpies = raf.spies;

      const renderer = await mountGrid({
        items,
        grid: GRID_RESOLUTIONS.standard,
        editMode: true,
        selectedItemId: "a",
        onMoveItem,
        scrollBy,
      });

      const item = renderer.root.findByProps({ testID: "grid-item-a" });
      await performDrag(item, [{ dx: 0, dy: 0, moveY }]);
      expect(raf.callbacks.size).toBe(1);

      const lastFrameId = await raf.stepFrames(2);
      expect(scrollBy).toHaveBeenCalledWith(expect.any(Number));
      expect(Math.sign(scrollBy.mock.calls[0][0])).toBe(direction);

      const rowHeight = Number(getNodeStyle(renderer, "grid-item-a").height) / 4;
      expect(getNodeStyle(renderer, "grid-drop-preview").top).toBe(
        expectedRow * rowHeight,
      );
      expectPreviewAbsent(renderer, "grid-collision-preview");

      await act(async () => {
        item.props.onResponderMove(fakeGestureEvent, { dx: 0, dy: 0, moveY: 150 });
      });
      expect(raf.callbacks.has(lastFrameId + 1)).toBe(false);
      expect(globalThis.cancelAnimationFrame).toHaveBeenCalledWith(lastFrameId + 1);

      await act(async () =>
        item.props.onResponderRelease(fakeGestureEvent, { dx: 0, dy: 0, moveY }),
      );
      expect(onMoveItem).toHaveBeenCalledWith(items[0], expectedRow, 0);
    },
  );

  it("selects an item on tap, shows selection styling, and omits persistent inline controls", async () => {
    const items = [
      buildLayoutItem({ instanceId: "a", row: 0, col: 0, colSpan: 4, rowSpan: 4 }),
    ];
    const onSelectItem = jest.fn();
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "a",
      onSelectItem,
    });

    await act(async () =>
      renderer.root.findByProps({ testID: "customization-select-item-a" }).props.onPress(),
    );
    expect(onSelectItem).toHaveBeenCalledWith(items[0]);

    const content = renderer.root.findByProps({ testID: "grid-item-content-a" });
    await emitLayout(content, { x: 3, y: 5, width: 137, height: 53 });
    expect(getNodeStyle(renderer, "grid-item-a")).toMatchObject({
      left: 3,
      top: 5,
      width: 137,
      height: 53,
    });

    const outline = renderer.root.findByProps({
      testID: "grid-item-selection-outline-a",
    });
    expect(outline.props.style[1]).toEqual({ left: 0, top: 0, width: 137, height: 53 });
    expect(flattenStyle(outline.props.style)).toMatchObject({
      borderColor: "#10b981",
      backgroundColor: "rgba(16, 185, 129, 0.15)",
    });

    await emitLayout(content, { width: 137, height: 0 });
    expectPreviewAbsent(renderer, "grid-item-selection-outline-a");

    await act(async () =>
      renderer.root.findByProps({ testID: "grid-background-deselect" }).props.onPress(),
    );
    expect(onSelectItem).toHaveBeenLastCalledWith(null);
    expectPreviewAbsent(renderer, "customization-drag-handle-a");
    expectPreviewAbsent(renderer, "customization-resize-button-a");
  });

  it("keeps PanResponder stable and prevents preview/layout oscillation on small drags", async () => {
    const items = [
      buildLayoutItem({ instanceId: "a", row: 0, col: 0, colSpan: 4, rowSpan: 4 }),
      buildLayoutItem({ instanceId: "b", row: 0, col: 6, colSpan: 4, rowSpan: 4 }),
    ];
    const onMoveItem = jest.fn(() => true);
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "a",
      onMoveItem,
      layoutWidth: 900,
    });

    const panCreateCallsAfterInit = panResponderSpy.mock.calls.length;
    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    const itemA = renderer.root.findByProps({ testID: "grid-item-a" });
    const contentA = renderer.root.findByProps({ testID: "grid-item-content-a" });

    await emitLayout(contentA, { width: 200, height: 96 });
    await act(async () => {
      itemA.props.onResponderGrant(fakeGestureEvent, { dx: 0, dy: 0 });
      itemA.props.onResponderMove(fakeGestureEvent, { dx: 24, dy: 0 });
      itemA.props.onResponderMove(fakeGestureEvent, { dx: 26, dy: 0 });
      itemA.props.onResponderMove(fakeGestureEvent, { dx: 24, dy: 0 });
      contentA.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 201, height: 97 } },
      });
      container.props.onLayout({
        nativeEvent: { layout: { width: 902, height: 800 } },
      });
    });

    expect(panResponderSpy.mock.calls.length).toBe(panCreateCallsAfterInit);
    expect(getNodeStyle(renderer, "grid-drop-preview").left).toBe(0);

    await act(async () => {
      itemA.props.onResponderRelease(fakeGestureEvent, { dx: 24, dy: 0 });
    });
    expect(onMoveItem).not.toHaveBeenCalled();
  });

  it("derives automatic spans from rendered elements so open space does not shift other items", async () => {
    const items = [
      buildLayoutItem({ instanceId: "slim", row: 0, col: 0, colSpan: 18, rowSpan: 5 }),
      buildLayoutItem({ instanceId: "mover", row: 5, col: 0, colSpan: 4, rowSpan: 2 }),
    ];
    const onMoveItem = jest.fn(() => true);
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "mover",
      onMoveItem,
      layoutWidth: 900,
    });

    const rowHeight = Number(getNodeStyle(renderer, "grid-item-slim").height) / 5;
    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-slim" }),
      { width: 900, height: Math.round(rowHeight * 1.5) },
    );

    const mover = renderer.root.findByProps({ testID: "grid-item-mover" });
    await performDrag(mover, [{ dx: 0, dy: -3 * rowHeight }]);
    expectPreviewAbsent(renderer, "grid-collision-preview");
    expect(getNodeStyle(renderer, "grid-item-slim").top).toBe(0);

    await act(async () => {
      mover.props.onResponderRelease(fakeGestureEvent, { dx: 0, dy: -3 * rowHeight });
    });
    expect(onMoveItem).toHaveBeenCalledWith(items[1], 2, 0);
  });

  it("adapts selection outlines to rounded corners, full circles, and geometric polygon shapes", async () => {
    const items = [
      buildLayoutItem({ instanceId: "rounded", row: 0, col: 0, colSpan: 4, rowSpan: 4 }),
      buildLayoutItem({ instanceId: "circle", row: 0, col: 4, colSpan: 4, rowSpan: 4 }),
      buildLayoutItem({ instanceId: "polygon", row: 0, col: 8, colSpan: 4, rowSpan: 4 }),
    ];
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "circle",
      renderItem: (item) => {
        if (item.instanceId === "rounded") {
          return <View style={{ width: 120, height: 60, borderRadius: 16 }} />;
        }
        if (item.instanceId === "circle") {
          return <View style={{ width: 64, height: 64, borderRadius: 32 }} />;
        }
        return (
          <Svg width={80} height={80} viewBox="0 0 80 80">
            <Polygon points="40,0 80,80 0,80" />
          </Svg>
        );
      },
    });

    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-rounded" }),
      { width: 120, height: 60 },
    );
    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-circle" }),
      { width: 64, height: 64 },
    );
    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-polygon" }),
      { width: 80, height: 80 },
    );

    expect(getNodeStyle(renderer, "grid-item-selection-outline-rounded").borderRadius).toBe(16);
    expect(getNodeStyle(renderer, "grid-item-selection-outline-circle")).toMatchObject({
      borderRadius: 32,
      width: 64,
      height: 64,
    });
    expect(
      renderer.root
        .findByProps({ testID: "grid-item-selection-outline-polygon" })
        .findAllByType(Polygon),
    ).toHaveLength(1);
    expect(Circle).toBeDefined();
  });

  it("invalidates stale layout measurements on container resize and commits pixel-resolved neighbor pushes", async () => {
    const items = [
      buildLayoutItem({ instanceId: "small", row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
      buildLayoutItem({ instanceId: "neighbor", row: 0, col: 1, colSpan: 4, rowSpan: 2 }),
    ];
    const onCommitGridMove = jest.fn(() => true);
    const renderer = await mountGrid({
      items,
      grid: GRID_RESOLUTIONS.standard,
      editMode: true,
      selectedItemId: "small",
      onCommitGridMove,
      layoutWidth: 900,
    });

    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-small" }),
      { width: 40, height: 40 },
    );
    await emitLayout(
      renderer.root.findByProps({ testID: "grid-item-content-neighbor" }),
      { width: 40, height: 40 },
    );
    expect(getNodeStyle(renderer, "grid-item-neighbor")).toMatchObject({
      top: 0,
      width: 40,
    });

    await performDrag(
      renderer.root.findByProps({ testID: "grid-item-small" }),
      [{ dx: 50, dy: 0 }],
      { release: { dx: 50, dy: 0 } },
    );
    expect(onCommitGridMove).toHaveBeenCalledWith(
      expect.objectContaining({ instanceId: "small" }),
      0,
      1,
      [expect.objectContaining({ instanceId: "neighbor", row: 2, col: 1 })],
      expect.objectContaining({ colSpan: 1, rowSpan: 2 }),
    );

    await emitLayout(renderer.root.findByProps({ testID: "grid-layout-edit" }), {
      width: 360,
      height: 800,
    });
    expectPreviewAbsent(renderer, "grid-item-selection-outline-small");
  });
});
