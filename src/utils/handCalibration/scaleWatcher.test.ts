import { Dimensions, PixelRatio, Platform } from "react-native";
import { createScaleWatcher } from "./scaleWatcher";

const originalOS = Platform.OS;

const setPlatformOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
};

const makeEventTarget = () => {
  const listeners = new Map<string, Set<() => void>>();
  const addEventListener = jest.fn((type: string, listener: () => void) => {
    const set = listeners.get(type) ?? new Set();
    set.add(listener);
    listeners.set(type, set);
  });
  const removeEventListener = jest.fn((type: string, listener: () => void) => {
    listeners.get(type)?.delete(listener);
  });
  const emit = (type: string) => {
    for (const listener of Array.from(listeners.get(type) ?? [])) listener();
  };
  return { addEventListener, removeEventListener, emit };
};

const makeWindow = (
  overrides: Record<string, unknown> = {},
): {
  windowObj: Record<string, unknown>;
  resize: ReturnType<typeof makeEventTarget>;
  vv: ReturnType<typeof makeEventTarget> & { width: number; height: number; scale: number };
} => {
  const resize = makeEventTarget();
  const vv = Object.assign(makeEventTarget(), {
    width: 390,
    height: 844,
    scale: 1,
  });
  const windowObj: Record<string, unknown> = {
    innerWidth: 390,
    innerHeight: 844,
    outerWidth: 390,
    devicePixelRatio: 2,
    visualViewport: vv,
    addEventListener: resize.addEventListener,
    removeEventListener: resize.removeEventListener,
    matchMedia: jest.fn(() => makeEventTarget()),
    ...overrides,
  };
  return { windowObj, resize, vv };
};

describe("createScaleWatcher", () => {
  const originalWindow = global.window;
  const originalDimensionsGet = Dimensions.get;
  const originalPixelRatioGet = PixelRatio.get;

  beforeEach(() => {
    jest.useFakeTimers();
    setPlatformOS("ios");
    Dimensions.get = jest.fn(() => ({ width: 400, height: 800 })) as never;
    PixelRatio.get = jest.fn(() => 2) as never;
  });

  afterEach(() => {
    jest.useRealTimers();
    setPlatformOS(originalOS);
    Dimensions.get = originalDimensionsGet;
    PixelRatio.get = originalPixelRatioGet;
    if (originalWindow === undefined) {
      delete (global as { window?: unknown }).window;
    } else {
      global.window = originalWindow;
    }
  });

  it("tracks native dimension changes and debounces emissions", () => {
    let dimensionsListener: (() => void) | undefined;
    const remove = jest.fn();
    const addEventListener = jest.fn((_event: string, listener: () => void) => {
      dimensionsListener = listener;
      return { remove };
    });
    Dimensions.addEventListener = addEventListener as never;

    const onChange = jest.fn();
    const watcher = createScaleWatcher(onChange, {
      initialGenerationId: 5,
      debounceMs: 100,
    });

    expect(watcher.getSnapshot()).toMatchObject({
      width: 400,
      height: 800,
      pixelRatio: 2,
      browserZoom: 1,
      generationId: 5,
      source: "native_dimensions",
      zoomChanged: false,
    });

    dimensionsListener?.();
    dimensionsListener?.();
    jest.advanceTimersByTime(99);
    expect(onChange).not.toHaveBeenCalled();

    (Dimensions.get as jest.Mock).mockReturnValue({ width: 500, height: 800 });
    jest.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 500,
        generationId: 6,
        source: "native_dimensions",
      }),
    );

    dimensionsListener?.();
    jest.advanceTimersByTime(100);
    expect(onChange).toHaveBeenCalledTimes(1);

    watcher.dispose();
    expect(remove).toHaveBeenCalled();
  });

  it("detects web viewport and browser zoom changes", () => {
    setPlatformOS("web");
    const { windowObj, resize, vv } = makeWindow();
    global.window = windowObj as never;

    const onChange = jest.fn();
    const watcher = createScaleWatcher(onChange, { debounceMs: 50 });

    expect(watcher.getSnapshot()).toMatchObject({
      width: 390,
      height: 844,
      pixelRatio: 2,
      browserZoom: 1,
      generationId: 1,
      source: "visual_viewport",
    });

    resize.emit("resize");
    jest.advanceTimersByTime(50);
    expect(onChange).not.toHaveBeenCalled();

    vv.width = 500;
    resize.emit("resize");
    jest.advanceTimersByTime(50);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 500,
        generationId: 2,
        source: "window_resize",
        zoomChanged: false,
      }),
    );

    vv.scale = 2;
    resize.emit("resize");
    jest.advanceTimersByTime(50);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        browserZoom: 2,
        generationId: 2,
        zoomChanged: true,
      }),
    );

    watcher.dispose();
    resize.emit("resize");
    jest.advanceTimersByTime(50);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("ignores resize when only below-tolerance values change", () => {
    setPlatformOS("web");
    const { windowObj, resize } = makeWindow({
      innerWidth: 390,
      outerWidth: 390,
      visualViewport: undefined,
    });
    global.window = windowObj as never;

    const onChange = jest.fn();
    const watcher = createScaleWatcher(onChange, { debounceMs: 10 });
    windowObj.innerWidth = 390.4;
    windowObj.outerWidth = 390.9;
    resize.emit("resize");
    jest.advanceTimersByTime(10);
    expect(onChange).not.toHaveBeenCalled();
    watcher.dispose();
  });

  it("reads visual viewport zoom and window ratio fallback", () => {
    setPlatformOS("web");
    const { windowObj, vv, resize } = makeWindow({
      innerWidth: 400,
      outerWidth: 800,
    });
    vv.scale = 1.25;
    global.window = windowObj as never;

    const onChange = jest.fn();
    const watcher = createScaleWatcher(onChange, { debounceMs: 10 });
    expect(watcher.getSnapshot().browserZoom).toBe(1.25);

    vv.scale = 0;
    vv.emit("resize");
    jest.advanceTimersByTime(10);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ browserZoom: 2, zoomChanged: true }),
    );

    vv.width = 500;
    vv.emit("scroll");
    jest.advanceTimersByTime(10);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ width: 500, source: "visual_viewport" }),
    );
    resize.emit("resize");
    watcher.dispose();
  });

  it("handles out-of-range window zoom ratios and missing matchMedia", () => {
    setPlatformOS("web");
    const { windowObj, resize } = makeWindow({
      innerWidth: 100,
      outerWidth: 1000,
      visualViewport: undefined,
      matchMedia: undefined,
    });
    global.window = windowObj as never;

    const onChange = jest.fn();
    const watcher = createScaleWatcher(onChange, { debounceMs: 10 });
    expect(watcher.getSnapshot().browserZoom).toBe(1);

    windowObj.innerWidth = 0;
    resize.emit("resize");
    jest.advanceTimersByTime(10);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ width: 0, browserZoom: 1 }),
    );

    watcher.dispose();
  });

  it("re-attaches after matchMedia resolution changes", () => {
    setPlatformOS("web");
    const mqlEvents = makeEventTarget();
    const removeEventListener = mqlEvents.removeEventListener;
    const windowObj: Record<string, unknown> = {
      innerWidth: 400,
      innerHeight: 800,
      outerWidth: 400,
      outerHeight: 800,
      devicePixelRatio: 2,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      matchMedia: jest.fn(() => ({
        addEventListener: mqlEvents.addEventListener,
        removeEventListener: mqlEvents.removeEventListener,
      })),
    };
    global.window = windowObj as never;

    const onChange = jest.fn();
    const watcher = createScaleWatcher(onChange, { debounceMs: 10 });
    windowObj.devicePixelRatio = 3;
    mqlEvents.emit("change");
    expect(removeEventListener).toHaveBeenCalled();
    jest.advanceTimersByTime(10);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        pixelRatio: 3,
        source: "match_media",
      }),
    );
    watcher.dispose();
  });

  it("handles missing visualViewport and matchMedia returning no event target", () => {
    setPlatformOS("web");
    const windowObj: Record<string, unknown> = {
      innerWidth: 400,
      innerHeight: 800,
      outerWidth: 400,
      devicePixelRatio: 1,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      matchMedia: jest.fn(() => ({})),
    };
    global.window = windowObj as never;

    const watcher = createScaleWatcher(jest.fn(), { debounceMs: 10 });
    expect(watcher.getSnapshot().width).toBe(400);
    watcher.dispose();
  });

  it("falls back to dimensions when native pixel ratio is unavailable", () => {
    PixelRatio.get = jest.fn(() => 0) as never;
    const watcher = createScaleWatcher(jest.fn());
    expect(watcher.getSnapshot().pixelRatio).toBe(1);
    watcher.dispose();
  });
});
