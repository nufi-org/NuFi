import React from "react";
import {
  Animated,
  PanResponder,
  Text,
  type GestureResponderEvent,
  type PanResponderCallbacks,
  type PanResponderGestureState,
} from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import GridLayout from "@/src/components/GridLayout";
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

const flattenStyle = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...(Array.isArray(style) ? style : [style]));

const defaultGestureState = (): PanResponderGestureState =>
  ({ dx: 0, dy: 0 }) as PanResponderGestureState;

describe("GridLayout characterization", () => {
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
      .mockImplementation((config: PanResponderCallbacks) => ({
        panHandlers: {
          onResponderGrant: (
            e: GestureResponderEvent,
            gesture?: PanResponderGestureState,
          ) => config.onPanResponderGrant?.(e, gesture ?? defaultGestureState()),
          onResponderMove: (
            e: GestureResponderEvent,
            gesture?: PanResponderGestureState,
          ) => config.onPanResponderMove?.(e, gesture ?? defaultGestureState()),
          onResponderRelease: (
            e: GestureResponderEvent,
            gesture?: PanResponderGestureState,
          ) =>
            config.onPanResponderRelease?.(e, gesture ?? defaultGestureState()),
          onResponderTerminate: (
            e: GestureResponderEvent,
            gesture?: PanResponderGestureState,
          ) =>
            config.onPanResponderTerminate?.(
              e,
              gesture ?? defaultGestureState(),
            ),
        },
        getInteractionHandle: () => undefined,
      }) as unknown as ReturnType<typeof PanResponder.create>);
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

  it("returns null for empty normal mode and renders edit grid lines for empty edit mode", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={[]}
          grid={GRID_RESOLUTIONS.standard}
          editMode={false}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });
    expect(renderer.toJSON()).toBeNull();

    await act(async () => {
      renderer.update(
        <GridLayout
          items={[]}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "coordinate-grid-lines" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findAllByProps({ testID: "grid-background-deselect" }).length,
    ).toBeGreaterThan(0);
  });

  it("clamps oversized spans and applies horizontal gap + measured height offsets in normal mode", async () => {
    const items = [
      makeItem("left", { order: 0, row: 0, col: 0, colSpan: 99, rowSpan: 2, size: "half" }),
      makeItem("below", { order: 1, row: 2, col: 0, colSpan: 18, rowSpan: 2, size: "full" }),
    ];
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode={false}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-normal" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 600 } } });
    });

    const leftText = renderer.root.findByProps({ children: "left" });
    const leftWrapper = leftText.parent!;
    expect(flattenStyle(leftWrapper.props.style).width).toBe(500 - 8);

    await act(async () => {
      leftWrapper.props.onLayout({ nativeEvent: { layout: { width: 492, height: 90 } } });
    });
    const belowText = renderer.root.findByProps({ children: "below" });
    expect(flattenStyle(belowText.parent!.props.style).top).toBe(100);
  });

  it("defers container resize while dragging and commits push-back payloads on drop", async () => {
    const items = [
      makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
      makeItem("b", { order: 1, row: 0, col: 4, colSpan: 4, rowSpan: 2 }),
    ];
    const onCommitGridMove = jest.fn(() => true);
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="b"
          onCommitGridMove={onCommitGridMove}
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 800 } } });
    });

    const itemB = renderer.root.findByProps({ testID: "grid-item-b" });
    const fakeEvent = {} as GestureResponderEvent;

    await act(async () => {
      itemB.props.onResponderGrant(fakeEvent, { dx: 0, dy: 0 });
      itemB.props.onResponderMove(fakeEvent, { dx: -200, dy: 0 });
      container.props.onLayout({ nativeEvent: { layout: { width: 540, height: 800 } } });
    });

    expect(
      renderer.root.findByProps({ testID: "grid-vertical-line-1" }).props.style.left,
    ).toBe(50);

    await act(async () => {
      itemB.props.onResponderRelease(fakeEvent, { dx: -200, dy: 0 });
    });

    expect(onCommitGridMove).toHaveBeenCalledWith(
      expect.objectContaining({ instanceId: "b" }),
      0,
      0,
      [{ instanceId: "a", row: 2, col: 0 }],
      { colSpan: 4, rowSpan: 2 },
    );
    expect(
      renderer.root.findAllByProps({ testID: "grid-drop-preview" }),
    ).toHaveLength(0);

    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 540, height: 800 } } });
    });
    expect(
      renderer.root.findByProps({ testID: "grid-vertical-line-1" }).props.style.left,
    ).toBe(30);
  });

  it("resets drag preview and switches line scale on resolution updates", async () => {
    const items = [makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 })];
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selectedItemId="a"
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
      activeRenderer = renderer;
    });

    const container = renderer.root.findByProps({ testID: "grid-layout-edit" });
    await act(async () => {
      container.props.onLayout({ nativeEvent: { layout: { width: 900, height: 800 } } });
    });
    const itemA = renderer.root.findByProps({ testID: "grid-item-a" });
    await act(async () => {
      itemA.props.onResponderGrant({} as GestureResponderEvent, { dx: 0, dy: 0 });
      itemA.props.onResponderMove({} as GestureResponderEvent, { dx: 100, dy: 0 });
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-drop-preview" }).length,
    ).toBeGreaterThan(0);

    await act(async () => {
      renderer.update(
        <GridLayout
          items={items}
          grid={GRID_RESOLUTIONS.highPrecision}
          editMode
          selectedItemId="a"
          renderItem={(item) => <Text>{item.instanceId}</Text>}
        />,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-drop-preview" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "grid-vertical-line-35" }).length,
    ).toBeGreaterThan(0);
  });
});
