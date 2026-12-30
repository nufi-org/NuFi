import React, { useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import GridLayout from "@/src/components/GridLayout";
import { useGridLayoutController } from "../useGridLayoutController";
import Storage from "@/src/storage";
import {
  createCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import { GRID_RESOLUTIONS } from "@/src/utils/layoutGrid";

const mockDirection: { current: "ltr" | "rtl" } = { current: "ltr" };

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      dir: () => mockDirection.current,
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
  colSpan: 6,
  rowSpan: 2,
  ...overrides,
});

const isObjectValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const deepFreeze = <T,>(value: T): T => {
  if (!isObjectValue(value)) return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const entry of Object.values(value)) deepFreeze(entry);
  return value;
};

const flattenStyle = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...(Array.isArray(style) ? style : [style]));

const makeLayoutEvent = (width: number, height: number): LayoutChangeEvent =>
  ({
    nativeEvent: { layout: { x: 0, y: 0, width, height } },
  }) as LayoutChangeEvent;

const collidingItems = () =>
  deepFreeze([
    makeItem("top", { order: 0 }),
    makeItem("runner", { order: 1 }),
  ]);

const styleFor = (
  renderer: TestRenderer.ReactTestRenderer,
  instanceId: string,
): Record<string, unknown> =>
  flattenStyle(
    renderer.root.findByProps({
      testID: `grid-item-normal-${instanceId}`,
    }).props.style,
  );

describe("GridLayout normal-mode overlap guard", () => {
  let warnSpy: jest.SpyInstance;
  let activeRenderer: TestRenderer.ReactTestRenderer | null = null;

  beforeEach(() => {
    mockDirection.current = "ltr";
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    warnSpy.mockRestore();
    if (activeRenderer) {
      const target = activeRenderer;
      activeRenderer = null;
      await act(async () => {
        target.unmount();
      });
    }
  });

  it("renders frozen collision layouts deterministically and warns once in dev", async () => {
    const items = collidingItems();
    const snapshot = JSON.stringify(items);
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          screenId="home"
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          renderItem={(item) => <>{item.instanceId}</>}
        />,
      );
      activeRenderer = renderer;
    });
    const container = renderer.root.findByProps({ testID: "grid-layout-normal" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 600 } },
      });
    });
    const ltrRunner = styleFor(renderer, "runner");
    const ltrTop = styleFor(renderer, "top");
    expect(ltrTop.top).toBe(0);
    expect(ltrRunner.top).toBeGreaterThan(0);
    expect(ltrRunner.left).toBe(0);
    expect(Number.isFinite(ltrRunner.top)).toBe(true);
    expect(JSON.stringify(items)).toBe(snapshot);

    await act(async () => {
      renderer.update(
        <GridLayout
          screenId="home"
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          renderItem={(item) => <>{item.instanceId}</>}
        />,
      );
    });
    expect(styleFor(renderer, "runner")).toEqual(ltrRunner);
    const guardWarnings = warnSpy.mock.calls.filter((call) =>
      String(call[0]).includes("[layout-guard]"),
    );
    expect(guardWarnings).toHaveLength(1);
    expect(String(guardWarnings[0]?.[0])).toContain("screen=home");
    expect(String(guardWarnings[0]?.[0])).toContain("resolved-overlap=runner");

    mockDirection.current = "rtl";
    await act(async () => {
      renderer.update(
        <GridLayout
          screenId="home"
          items={items}
          grid={GRID_RESOLUTIONS.standard}
          renderItem={(item) => <>{item.instanceId}</>}
        />,
      );
    });
    const rtlRunner = styleFor(renderer, "runner");
    expect(rtlRunner.right).toBe(0);
    expect(rtlRunner.left).toBeUndefined();
    expect(rtlRunner.top).toBe(ltrRunner.top);
  });

  it("does not write layout storage or flip dirty state while rendering", async () => {
    const setItemSpy = jest
      .spyOn(Storage, "setItem")
      .mockImplementation(() => undefined);
    const removeItemSpy = jest
      .spyOn(Storage, "removeItem")
      .mockImplementation(() => undefined);
    const store = createCustomizationStore();
    const items = collidingItems();
    store.setState({ layouts: { home: items } });
    const stateBeforeRender = JSON.stringify(store.getState().layouts);
    expect(setItemSpy).not.toHaveBeenCalled();

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <GridLayout
          screenId="home"
          items={store.getState().layouts.home}
          grid={GRID_RESOLUTIONS.standard}
          renderItem={(item) => <>{item.instanceId}</>}
        />,
      );
      activeRenderer = renderer;
    });
    const container = renderer.root.findByProps({ testID: "grid-layout-normal" });
    await act(async () => {
      container.props.onLayout({
        nativeEvent: { layout: { width: 900, height: 600 } },
      });
    });
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
    expect(JSON.stringify(store.getState().layouts)).toBe(stateBeforeRender);
    expect(store.getState().isEditing).toBe(false);
    expect(store.getState().draftLayouts).toBeNull();
    setItemSpy.mockRestore();
    removeItemSpy.mockRestore();
  });

  it("keeps derived render models stable across unrelated updates and recomputes on size change", async () => {
    type Controller = ReturnType<typeof useGridLayoutController>;
    let latest!: Controller;
    let bump!: () => void;
    const items = collidingItems();
    const grid = { columns: 18, rows: 32 };
    const Harness = () => {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      latest = useGridLayoutController({
        screenId: "home",
        items,
        grid,
        editMode: false,
      });
      return null;
    };
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<Harness />);
      activeRenderer = renderer;
    });
    const firstDescriptors = latest.cellDescriptors;
    await act(async () => {
      bump();
    });
    expect(latest.cellDescriptors).toBe(firstDescriptors);

    await act(async () => {
      latest.handleContainerLayout(makeLayoutEvent(900, 600));
    });
    expect(latest.cellDescriptors).not.toBe(firstDescriptors);
    const topDescriptor = latest.cellDescriptors.find(
      (descriptor) => descriptor.item.instanceId === "top",
    );
    expect(flattenStyle(topDescriptor?.style).width).toBe(292);
  });
});
