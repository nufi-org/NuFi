import React from "react";
import {
  Animated,
  PanResponder,
  Text,
  View,
  type GestureResponderEvent,
  type PanResponderCallbacks,
  type PanResponderGestureState,
} from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import CustomizableGridItem, {
  ShapeOutlineSvg,
} from "@/src/components/CustomizableGridItem";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  canAttachDirectOnLayout,
  shapesEqual,
} from "@/src/components/customizableGridItem/gridItemMotionAndShapes";
import { GRID_RESOLUTIONS } from "@/src/utils/layoutGrid";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "ltr" },
  }),
}));

jest.mock("@/src/components/ScreenView", () => ({
  useScreenScrollBy: () => null,
}));

const makeItem = (overrides: Partial<LayoutItem> = {}): LayoutItem => ({
  instanceId: "item-1",
  widgetId: "widget.sample",
  capabilityPrefix: "widget.sample",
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

const gesture = (
  dx = 0,
  dy = 0,
  moveY = 200,
): PanResponderGestureState =>
  ({ dx, dy, moveX: 100, moveY, vx: 0, vy: 0 }) as PanResponderGestureState;

const fakeEvent = {} as GestureResponderEvent;
const SAMPLE_LABEL = "hello";
const FN_LABEL = "fn";
const CLASS_LABEL = "cls";

describe("CustomizableGridItem characterization", () => {
  let latestCallbacks: PanResponderCallbacks | null = null;
  let springSpy: jest.SpyInstance;
  let panSpy: jest.SpyInstance;
  let activeRenderer: TestRenderer.ReactTestRenderer | null = null;

  beforeEach(() => {
    latestCallbacks = null;
    springSpy = jest.spyOn(Animated, "spring").mockReturnValue({
      start: jest.fn((cb?: (r: { finished: boolean }) => void) =>
        cb?.({ finished: true }),
      ),
      stop: jest.fn(),
      reset: jest.fn(),
    });
    panSpy = jest
      .spyOn(PanResponder, "create")
      .mockImplementation((config: PanResponderCallbacks) => {
        latestCallbacks = config;
        return {
          panHandlers: {
            onResponderGrant: (
              e: GestureResponderEvent,
              g?: PanResponderGestureState,
            ) => config.onPanResponderGrant?.(e, g ?? gesture()),
            onResponderMove: (
              e: GestureResponderEvent,
              g?: PanResponderGestureState,
            ) => config.onPanResponderMove?.(e, g ?? gesture()),
            onResponderRelease: (
              e: GestureResponderEvent,
              g?: PanResponderGestureState,
            ) => config.onPanResponderRelease?.(e, g ?? gesture()),
            onResponderTerminate: (
              e: GestureResponderEvent,
              g?: PanResponderGestureState,
            ) => config.onPanResponderTerminate?.(e, g ?? gesture()),
          },
          getInteractionHandle: () => undefined,
        } as unknown as ReturnType<typeof PanResponder.create>;
      });
  });

  afterEach(async () => {
    springSpy.mockRestore();
    panSpy.mockRestore();
    if (activeRenderer) {
      const target = activeRenderer;
      activeRenderer = null;
      await act(async () => {
        target.unmount();
      });
    }
  });

  it("renders plain wrapper in normal mode without selection outline", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CustomizableGridItem
          item={makeItem()}
          grid={GRID_RESOLUTIONS.standard}
          editMode={false}
          selected={false}
          onSelect={jest.fn()}
          isRTL={false}
          cellWidth={20}
          rowHeight={24}
          canMove
          style={{ width: 80 }}
        >
          <Text>{SAMPLE_LABEL}</Text>
        </CustomizableGridItem>,
      );
      activeRenderer = renderer;
    });

    expect(
      renderer.root.findAllByProps({ testID: "grid-item-item-1" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "customization-select-item-item-1" }),
    ).toHaveLength(0);
  });

  it("enforces drag activation threshold, springs back on cancel/same-slot release, and handles terminate", async () => {
    const onDragPreview = jest.fn();
    const onDragEnd = jest.fn();
    const onMove = jest.fn(() => false);
    const item = makeItem();

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CustomizableGridItem
          item={item}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selected
          onSelect={jest.fn()}
          isRTL={false}
          cellWidth={20}
          rowHeight={24}
          canMove
          style={{ width: 80 }}
          onDragPreview={onDragPreview}
          onDragEnd={onDragEnd}
          onMove={onMove}
        >
          <View style={{ width: 80, height: 48, borderRadius: 12 }} />
        </CustomizableGridItem>,
      );
      activeRenderer = renderer;
    });

    expect(latestCallbacks).not.toBeNull();
    // Below threshold should NOT start drag
    expect(
      latestCallbacks!.onMoveShouldSetPanResponder?.(fakeEvent, gesture(2, 2)),
    ).toBe(false);
    // Above threshold SHOULD start drag when selected + editMode + canMove
    expect(
      latestCallbacks!.onMoveShouldSetPanResponder?.(fakeEvent, gesture(10, 0)),
    ).toBe(true);

    act(() => {
      latestCallbacks!.onPanResponderGrant?.(fakeEvent, gesture(0, 0));
      latestCallbacks!.onPanResponderMove?.(fakeEvent, gesture(45, 0));
    });
    expect(onDragPreview).toHaveBeenCalled();

    // Release when onMove returns false triggers animateToOrigin spring
    springSpy.mockClear();
    act(() => {
      latestCallbacks!.onPanResponderRelease?.(fakeEvent, gesture(45, 0));
    });
    expect(onDragEnd).toHaveBeenCalledWith(item);
    expect(onMove).toHaveBeenCalled();
    expect(springSpy).toHaveBeenCalled();

    // Terminate calls resetDrag -> onDragEnd + animateToOrigin
    springSpy.mockClear();
    onDragEnd.mockClear();
    act(() => {
      latestCallbacks!.onPanResponderGrant?.(fakeEvent, gesture(0, 0));
      latestCallbacks!.onPanResponderTerminate?.(fakeEvent, gesture(20, 10));
    });
    expect(onDragEnd).toHaveBeenCalledWith(item);
    expect(springSpy).toHaveBeenCalled();
  });

  it("renders ShapeOutlineSvg for ellipse, polygon, and path shapes", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <>
          <ShapeOutlineSvg
            width={60}
            height={40}
            shape={{ kind: "ellipse" }}
            strokeColor="#10b981"
            fillColor="rgba(16,185,129,0.1)"
          />
          <ShapeOutlineSvg
            width={60}
            height={40}
            shape={{
              kind: "polygon",
              points: [
                { x: 0, y: 0 },
                { x: 60, y: 0 },
                { x: 30, y: 40 },
              ],
            }}
            strokeColor="#10b981"
            fillColor="rgba(16,185,129,0.1)"
          />
          <ShapeOutlineSvg
            width={60}
            height={40}
            shape={{ kind: "path", svgPath: "M0 0 L60 40 Z" }}
            strokeColor="#10b981"
            fillColor="rgba(16,185,129,0.1)"
          />
        </>,
      );
      activeRenderer = renderer;
    });

    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain("RNSVGEllipse");
    expect(json).toContain("M1.00 1.00 59.00 1.00 30.00 39.00z");
    expect(json).toContain("M0 0 L60 40 Z");
  });

  it("measures direct View child layout and safely skips attaching onLayout to functional child", async () => {
    const onItemBoundsChange = jest.fn();
    const FunctionalChild = () => <Text>{FN_LABEL}</Text>;

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CustomizableGridItem
          item={makeItem({ instanceId: "fn-item" })}
          grid={GRID_RESOLUTIONS.standard}
          editMode
          selected={false}
          onSelect={jest.fn()}
          isRTL={false}
          cellWidth={20}
          rowHeight={24}
          canMove
          style={{ width: 80 }}
          onItemBoundsChange={onItemBoundsChange}
        >
          <FunctionalChild />
        </CustomizableGridItem>,
      );
      activeRenderer = renderer;
    });

    const content = renderer.root.findByProps({
      testID: "grid-item-content-fn-item",
    });
    act(() => {
      content.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 50 } },
      });
    });
    expect(onItemBoundsChange).toHaveBeenCalledWith(
      "fn-item",
      expect.objectContaining({
        bounds: { x: 0, y: 0, width: 100, height: 50 },
      }),
    );

    // Toggling editMode off mid-drag does not throw
    await act(async () => {
      latestCallbacks!.onPanResponderGrant?.(fakeEvent, gesture(0, 0));
      renderer.update(
        <CustomizableGridItem
          item={makeItem({ instanceId: "fn-item" })}
          grid={GRID_RESOLUTIONS.standard}
          editMode={false}
          selected={false}
          onSelect={jest.fn()}
          isRTL={false}
          cellWidth={20}
          rowHeight={24}
          canMove
          style={{ width: 80 }}
          onItemBoundsChange={onItemBoundsChange}
        >
          <FunctionalChild />
        </CustomizableGridItem>,
      );
    });
    expect(
      renderer.root.findAllByProps({ testID: "grid-item-fn-item" }),
    ).toHaveLength(0);
  });

  it("compares shapes structurally without JSON.stringify and detects host vs functional elements", () => {
    const base = {
      kind: "polygon" as const,
      borderRadius: 8,
      rotationDeg: 15,
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 10, y: 20 },
      ],
      viewBox: { x: 0, y: 0, width: 20, height: 20 },
    };

    expect(shapesEqual(base, base)).toBe(true);
    expect(shapesEqual(null, null)).toBe(true);
    expect(shapesEqual(base, null)).toBe(false);
    expect(
      shapesEqual(base, {
        ...base,
        points: base.points.map((pt) => ({ ...pt })),
        viewBox: { ...base.viewBox },
      }),
    ).toBe(true);
    expect(
      shapesEqual(base, {
        ...base,
        points: [
          { x: 0, y: 0 },
          { x: 21, y: 0 },
          { x: 10, y: 20 },
        ],
      }),
    ).toBe(false);
    expect(
      shapesEqual(base, {
        ...base,
        points: base.points.slice(0, 2),
      }),
    ).toBe(false);
    expect(
      shapesEqual(base, {
        ...base,
        viewBox: { x: 0, y: 0, width: 24, height: 20 },
      }),
    ).toBe(false);
    expect(shapesEqual(base, { ...base, rotationDeg: 30 })).toBe(false);
    expect(
      shapesEqual(
        { kind: "path", svgPath: "M0 0 L1 1" },
        { kind: "path", svgPath: "M0 0 L2 2" },
      ),
    ).toBe(false);

    const FnComp = () => <Text>{FN_LABEL}</Text>;
    class ClassComp extends React.Component {
      render() {
        return <Text>{CLASS_LABEL}</Text>;
      }
    }
    expect(canAttachDirectOnLayout(<View />)).toBe(true);
    expect(canAttachDirectOnLayout(<ClassComp />)).toBe(true);
    expect(canAttachDirectOnLayout(<FnComp />)).toBe(false);
  });
});
