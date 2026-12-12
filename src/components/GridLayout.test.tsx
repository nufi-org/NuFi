import React from "react";
import {
  Animated,
  PanResponder,
  Text,
  type GestureResponderEvent,
} from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import GridLayout from "@/src/components/GridLayout";
import type { LayoutItem } from "@/src/store/customizationStore";
import { GRID_COLUMNS, GRID_ROWS } from "@/src/utils/layoutGrid";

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

  it("wires drag gestures to grid coordinate steps, collision preview, and drop callbacks", async () => {
    const items = [makeItem("a", 0, 0, 4, 4), makeItem("b", 0, 8, 4, 4)];
    const onMoveItem = jest.fn(() => true);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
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

    // Drag left onto occupied item A (col 0: -400px -> col 0 overlaps col 0..3) -> collision preview appears and resolved drop snaps adjacent at col = 4
    await act(async () => {
      itemB.props.onResponderMove(fakeEvent, { dx: -400, dy: 0 });
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-collision-preview" }).length,
    ).toBeGreaterThan(0);
    const resolvedPreview = renderer.root.findAllByProps({
      testID: "grid-drop-preview",
    })[0];
    expect(resolvedPreview.props.style.left).toBe(200);

    await act(async () => {
      itemB.props.onResponderRelease(fakeEvent, { dx: -400, dy: 0 });
    });
    expect(onMoveItem).toHaveBeenCalledWith(items[1], 0, 4);
  });

  it("selects an item on tap, shows selection styling, and omits persistent inline controls", async () => {
    const items = [makeItem("a", 0, 0, 4, 4)];
    const onSelectItem = jest.fn();

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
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
    const renderedItem = renderer.root.findByProps({ testID: "grid-item-a" });
    expect(
      renderedItem.findAll(
        (node) =>
          typeof node.props.className === "string" &&
          node.props.className.includes(
            "border-emerald-500 bg-emerald-500/15",
          ),
      ).length,
    ).toBeGreaterThan(0);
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
