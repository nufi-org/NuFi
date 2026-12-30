import { Dimensions, PixelRatio, Platform } from "react-native";
import { BROWSER_ZOOM_TOLERANCE, INTERACTION_DEFAULTS } from "./constants";

export interface ViewportScaleSnapshot {
  width: number;
  height: number;
  pixelRatio: number;
  browserZoom: number;
  generationId: number;
  source: "visual_viewport" | "match_media" | "window_resize" | "native_dimensions";
  zoomChanged: boolean;
}

export interface ScaleWatcherHandle {
  getSnapshot: () => ViewportScaleSnapshot;
  dispose: () => void;
}

const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;

const isPositiveFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const readVisualViewportZoom = (): number | null => {
  const vvScale = window.visualViewport?.scale;
  if (!isPositiveFiniteNumber(vvScale)) return null;
  return round4(vvScale);
};

const hasUsableWindowDimensions = (): boolean =>
  typeof window.outerWidth === "number" &&
  typeof window.innerWidth === "number" &&
  window.innerWidth > 0 &&
  window.outerWidth > 0;

const isUsableWindowZoomRatio = (ratio: number): boolean =>
  ratio >= 0.25 && ratio <= 5;

const readWindowRatioZoom = (): number | null => {
  if (!hasUsableWindowDimensions()) return null;
  const ratio = window.outerWidth / window.innerWidth;
  return isUsableWindowZoomRatio(ratio) ? round4(ratio) : null;
};

const readBrowserZoom = (): number => {
  if (typeof window === "undefined") return 1;
  return readVisualViewportZoom() ?? readWindowRatioZoom() ?? 1;
};

const readViewportDimensions = (): {
  width: number;
  height: number;
  pixelRatio: number;
  browserZoom: number;
} => {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const vv = window.visualViewport;
    return {
      width: Math.round(vv?.width ?? window.innerWidth ?? Dimensions.get("window").width),
      height: Math.round(vv?.height ?? window.innerHeight ?? Dimensions.get("window").height),
      pixelRatio: round4(window.devicePixelRatio || PixelRatio.get() || 1),
      browserZoom: readBrowserZoom(),
    };
  }
  const win = Dimensions.get("window");
  return {
    width: Math.round(win.width),
    height: Math.round(win.height),
    pixelRatio: round4(PixelRatio.get() || 1),
    browserZoom: 1,
  };
};

const hasViewportDimensionChange = (
  previous: ViewportScaleSnapshot,
  next: {
    width: number;
    height: number;
    pixelRatio: number;
  },
): boolean =>
  Math.abs(next.width - previous.width) >= 1 ||
  Math.abs(next.height - previous.height) >= 1 ||
  Math.abs(next.pixelRatio - previous.pixelRatio) > 0.005;

const hasBrowserZoomChange = (
  previous: ViewportScaleSnapshot,
  next: { browserZoom: number },
): boolean =>
  Math.abs(next.browserZoom - previous.browserZoom) > BROWSER_ZOOM_TOLERANCE;

type ScaleScheduler = (source: ViewportScaleSnapshot["source"]) => void;

const bindMediaQueryListener = (scheduleEmit: ScaleScheduler): (() => void) => {
  if (typeof window.matchMedia !== "function") return () => {};
  let mediaQueryList: MediaQueryList | null = null;
  let mediaListener: (() => void) | null = null;
  const detach = () => {
    if (mediaQueryList && mediaListener) {
      mediaQueryList.removeEventListener?.("change", mediaListener);
    }
  };
  const attach = () => {
    detach();
    const dpr = window.devicePixelRatio || 1;
    const mql = window.matchMedia(`(resolution: ${dpr}dppx)`);
    const listener = () => {
      scheduleEmit("match_media");
      attach();
    };
    mql.addEventListener?.("change", listener);
    mediaQueryList = mql;
    mediaListener = listener;
  };
  attach();
  return () => {
    detach();
    mediaQueryList = null;
    mediaListener = null;
  };
};

const bindWebScaleListeners = (
  scheduleEmit: ScaleScheduler,
): (() => void)[] => {
  const cleanups: (() => void)[] = [];
  const onResize = () => scheduleEmit("window_resize");
  window.addEventListener("resize", onResize, { passive: true });
  cleanups.push(() => window.removeEventListener("resize", onResize));

  if (window.visualViewport) {
    const vv = window.visualViewport;
    const onVvChange = () => scheduleEmit("visual_viewport");
    const passiveOptions: AddEventListenerOptions = { passive: true };
    vv.addEventListener("resize", onVvChange, passiveOptions);
    vv.addEventListener("scroll", onVvChange, passiveOptions);
    cleanups.push(() => {
      vv.removeEventListener("resize", onVvChange, passiveOptions);
      vv.removeEventListener("scroll", onVvChange, passiveOptions);
    });
  }
  cleanups.push(bindMediaQueryListener(scheduleEmit));
  return cleanups;
};

const bindNativeScaleListeners = (
  scheduleEmit: ScaleScheduler,
): (() => void)[] => {
  const sub = Dimensions.addEventListener("change", () => {
    scheduleEmit("native_dimensions");
  });
  return [
    () => {
      sub?.remove?.();
    },
  ];
};

/**
 * Pure debounced unified generationId scale watcher.
 * - Web: listens to `VisualViewport`, `matchMedia(resolution: ...dppx)`, and `window.resize`.
 * - iOS/Android: falls back cleanly to `Dimensions.addEventListener("change")`.
 * - Always separates `browserZoom` from `cardScale` (never mutates cardScale).
 */
export const createScaleWatcher = (
  onChange: (snapshot: ViewportScaleSnapshot) => void,
  options: {
    initialGenerationId?: number;
    debounceMs?: number;
  } = {},
): ScaleWatcherHandle => {
  const debounceMs = options.debounceMs ?? INTERACTION_DEFAULTS.scaleDebounceMs;
  const initial = readViewportDimensions();
  let snapshot: ViewportScaleSnapshot = {
    ...initial,
    generationId: options.initialGenerationId ?? 1,
    source: Platform.OS === "web" ? "visual_viewport" : "native_dimensions",
    zoomChanged: false,
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  const buildNextSnapshot = (
    source: ViewportScaleSnapshot["source"],
  ): ViewportScaleSnapshot | null => {
    const next = readViewportDimensions();
    const dimChanged = hasViewportDimensionChange(snapshot, next);
    const zoomChanged = hasBrowserZoomChange(snapshot, next);
    if (!dimChanged && !zoomChanged) return null;
    return {
      ...next,
      // Increment generationId ONLY when physical viewport/DPR changes,
      // isolating pure browserZoom deltas from calibration identity.
      generationId: dimChanged
        ? snapshot.generationId + 1
        : snapshot.generationId,
      source,
      zoomChanged,
    };
  };

  const scheduleEmit = (source: ViewportScaleSnapshot["source"]) => {
    if (disposed) return;
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      if (disposed) return;
      const nextSnapshot = buildNextSnapshot(source);
      if (!nextSnapshot) return;
      snapshot = nextSnapshot;
      onChange(snapshot);
    }, debounceMs);
  };

  let cleanupFunctions: (() => void)[] = [];
  if (Platform.OS === "web" && typeof window !== "undefined") {
    cleanupFunctions = bindWebScaleListeners(scheduleEmit);
  } else {
    cleanupFunctions = bindNativeScaleListeners(scheduleEmit);
  }

  return {
    getSnapshot: () => snapshot,
    dispose: () => {
      disposed = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      for (const cleanup of cleanupFunctions) {
        cleanup();
      }
    },
  };
};
