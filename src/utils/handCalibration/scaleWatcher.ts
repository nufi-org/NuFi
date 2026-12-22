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

const readBrowserZoom = (): number => {
  if (typeof window === "undefined") return 1;
  const vvScale = window.visualViewport?.scale;
  if (typeof vvScale === "number" && Number.isFinite(vvScale) && vvScale > 0) {
    return round4(vvScale);
  }
  if (
    typeof window.outerWidth === "number" &&
    typeof window.innerWidth === "number" &&
    window.innerWidth > 0 &&
    window.outerWidth > 0
  ) {
    const ratio = window.outerWidth / window.innerWidth;
    if (ratio >= 0.25 && ratio <= 5) return round4(ratio);
  }
  return 1;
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
  let mediaQueryList: MediaQueryList | null = null;
  let mediaListener: (() => void) | null = null;

  const scheduleEmit = (source: ViewportScaleSnapshot["source"]) => {
    if (disposed) return;
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      if (disposed) return;
      const next = readViewportDimensions();
      const dimChanged =
        Math.abs(next.width - snapshot.width) >= 1 ||
        Math.abs(next.height - snapshot.height) >= 1 ||
        Math.abs(next.pixelRatio - snapshot.pixelRatio) > 0.005;
      const zoomChanged =
        Math.abs(next.browserZoom - snapshot.browserZoom) >
        BROWSER_ZOOM_TOLERANCE;

      if (!dimChanged && !zoomChanged) return;

      snapshot = {
        ...next,
        // Increment generationId ONLY when physical viewport/DPR changes,
        // isolating pure browserZoom deltas from calibration identity.
        generationId: dimChanged
          ? snapshot.generationId + 1
          : snapshot.generationId,
        source,
        zoomChanged,
      };
      onChange(snapshot);
    }, debounceMs);
  };

  const cleanupFunctions: (() => void)[] = [];

  if (Platform.OS === "web" && typeof window !== "undefined") {
    const onResize = () => scheduleEmit("window_resize");
    window.addEventListener("resize", onResize, { passive: true });
    cleanupFunctions.push(() => window.removeEventListener("resize", onResize));

    if (window.visualViewport) {
      const vv = window.visualViewport;
      const onVvChange = () => scheduleEmit("visual_viewport");
      vv.addEventListener("resize", onVvChange);
      vv.addEventListener("scroll", onVvChange);
      cleanupFunctions.push(() => {
        vv.removeEventListener("resize", onVvChange);
        vv.removeEventListener("scroll", onVvChange);
      });
    }

    const bindMediaQuery = () => {
      if (typeof window.matchMedia !== "function") return;
      if (mediaQueryList && mediaListener) {
        mediaQueryList.removeEventListener?.("change", mediaListener);
      }
      const dpr = window.devicePixelRatio || 1;
      const mql = window.matchMedia(`(resolution: ${dpr}dppx)`);
      const listener = () => {
        scheduleEmit("match_media");
        bindMediaQuery();
      };
      mql.addEventListener?.("change", listener);
      mediaQueryList = mql;
      mediaListener = listener;
    };
    bindMediaQuery();
    cleanupFunctions.push(() => {
      if (mediaQueryList && mediaListener) {
        mediaQueryList.removeEventListener?.("change", mediaListener);
      }
      mediaQueryList = null;
      mediaListener = null;
    });
  } else {
    const sub = Dimensions.addEventListener("change", () => {
      scheduleEmit("native_dimensions");
    });
    cleanupFunctions.push(() => {
      sub?.remove?.();
    });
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
