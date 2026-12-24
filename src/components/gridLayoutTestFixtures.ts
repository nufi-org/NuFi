import {
  Animated,
  PanResponder,
  type GestureResponderEvent,
  type PanResponderCallbacks,
  type PanResponderGestureState,
  type PanResponderInstance,
} from "react-native";
import type TestRenderer from "react-test-renderer";
import { act } from "react-test-renderer";
import type { LayoutItem } from "@/src/store/customizationStore";

export interface BuildLayoutItemOptions {
  instanceId: string;
  row: number;
  col: number;
  colSpan: number;
  rowSpan: number;
  order?: number;
  visible?: boolean;
  size?: LayoutItem["size"];
  source?: LayoutItem["source"];
  widgetId?: string;
  capabilityPrefix?: string;
}

const inferDefaultSize = (colSpan: number): LayoutItem["size"] => {
  if (colSpan === 18) return "full";
  if (colSpan === 10) return "half";
  return "compact";
};

export const buildLayoutItem = (options: BuildLayoutItemOptions): LayoutItem => ({
  instanceId: options.instanceId,
  widgetId: options.widgetId ?? `widget.${options.instanceId}`,
  capabilityPrefix: options.capabilityPrefix ?? `widget.${options.instanceId}`,
  source: options.source ?? "addon",
  size: options.size ?? inferDefaultSize(options.colSpan),
  visible: options.visible ?? true,
  order: options.order ?? 0,
  row: options.row,
  col: options.col,
  colSpan: options.colSpan,
  rowSpan: options.rowSpan,
});

export type StyleRecord = Record<string, unknown>;

export const flattenStyle = (style: unknown): StyleRecord => {
  if (!style) return {};
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.filter(Boolean));
  }
  return Object.assign({}, style as StyleRecord);
};

export const getNodeStyle = (
  renderer: TestRenderer.ReactTestRenderer,
  testID: string,
): StyleRecord => flattenStyle(renderer.root.findByProps({ testID }).props.style);

export const emitLayout = async (
  node: TestRenderer.ReactTestInstance,
  layout: { x?: number; y?: number; width: number; height: number },
): Promise<void> => {
  await act(async () => {
    node.props.onLayout({
      nativeEvent: {
        layout: {
          x: layout.x ?? 0,
          y: layout.y ?? 0,
          width: layout.width,
          height: layout.height,
        },
      },
    });
  });
};

export const fakeGestureEvent = {} as GestureResponderEvent;

export interface DragGesturePayload {
  dx: number;
  dy: number;
  moveY?: number;
}

export const performDrag = async (
  node: TestRenderer.ReactTestInstance,
  moves: DragGesturePayload[],
  options?: { release?: DragGesturePayload | false },
): Promise<void> => {
  await act(async () => {
    node.props.onResponderGrant(fakeGestureEvent, { dx: 0, dy: 0 });
    for (const move of moves) {
      node.props.onResponderMove(fakeGestureEvent, move);
    }
    if (options?.release) {
      node.props.onResponderRelease(fakeGestureEvent, options.release);
    }
  });
};

export const expectPreviewAbsent = (
  renderer: TestRenderer.ReactTestRenderer,
  testID: string,
): void => {
  expect(renderer.root.findAllByProps({ testID })).toHaveLength(0);
};

export const mockAnimatedSpring = (): jest.SpyInstance =>
  jest.spyOn(Animated, "spring").mockReturnValue({
    start: jest.fn((callback?: (result: { finished: boolean }) => void) =>
      callback?.({ finished: true }),
    ),
    stop: jest.fn(),
    reset: jest.fn(),
  });

export const mockPanResponderCreate = (): jest.SpyInstance =>
  jest.spyOn(PanResponder, "create").mockImplementation(
    (config: PanResponderCallbacks): PanResponderInstance => {
      const toGesture = (gesture?: Partial<PanResponderGestureState>) =>
        ({ dx: 0, dy: 0, ...gesture }) as PanResponderGestureState;
      const panHandlers = {
        onResponderGrant: (e: GestureResponderEvent, gesture?: Partial<PanResponderGestureState>) =>
          config.onPanResponderGrant?.(e, toGesture(gesture)),
        onResponderMove: (e: GestureResponderEvent, gesture?: Partial<PanResponderGestureState>) =>
          config.onPanResponderMove?.(e, toGesture(gesture)),
        onResponderRelease: (e: GestureResponderEvent, gesture?: Partial<PanResponderGestureState>) =>
          config.onPanResponderRelease?.(e, toGesture(gesture)),
        onResponderTerminate: (e: GestureResponderEvent, gesture?: Partial<PanResponderGestureState>) =>
          config.onPanResponderTerminate?.(e, toGesture(gesture)),
      };
      return {
        panHandlers: panHandlers as unknown as PanResponderInstance["panHandlers"],
        getInteractionHandle: () => undefined,
      };
    },
  );

export interface RafQueueHarness {
  callbacks: Map<number, FrameRequestCallback>;
  spies: jest.SpyInstance[];
  stepFrames: (count: number) => Promise<number>;
}

export const createRafQueue = (): RafQueueHarness => {
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextFrameId = 0;
  const spies = [
    jest
      .spyOn(globalThis, "requestAnimationFrame")
      .mockImplementation((callback) => {
        const id = nextFrameId++;
        callbacks.set(id, callback);
        return id;
      }),
    jest.spyOn(globalThis, "cancelAnimationFrame").mockImplementation((id) => {
      if (typeof id === "number") callbacks.delete(id);
    }),
  ];

  const stepFrames = async (count: number): Promise<number> => {
    let lastFrameId = 0;
    for (let frame = 0; frame < count; frame += 1) {
      const entry = callbacks.entries().next().value;
      expect(entry).toBeDefined();
      if (!entry) break;
      lastFrameId = entry[0];
      callbacks.delete(lastFrameId);
      await act(async () => entry[1](frame * 16));
    }
    return lastFrameId;
  };

  return { callbacks, spies, stepFrames };
};
