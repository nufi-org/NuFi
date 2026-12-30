import { AppState } from "react-native";

export interface ResumeGuardOptions {
  minIntervalMs?: number;
  now?: () => number;
}

export interface ResumeGuard {
  markBackground: () => boolean;
  markActive: () => boolean;
  isBackground: () => boolean;
  reset: () => void;
}

export const createResumeGuard = (
  options: ResumeGuardOptions = {},
): ResumeGuard => {
  const minIntervalMs = options.minIntervalMs ?? 750;
  const now = options.now ?? (() => Date.now());
  let background = false;
  let lastResumeAt = Number.NEGATIVE_INFINITY;

  return {
    markBackground: () => {
      if (background) return false;
      background = true;
      return true;
    },
    markActive: () => {
      if (!background) return false;
      background = false;
      const timestamp = now();
      if (timestamp - lastResumeAt < minIntervalMs) return false;
      lastResumeAt = timestamp;
      return true;
    },
    isBackground: () => background,
    reset: () => {
      background = false;
      lastResumeAt = Number.NEGATIVE_INFINITY;
    },
  };
};

export interface AppLifecycleHandlers {
  onResume?: () => void;
  onBackground?: () => void;
}

type WebDocumentLike = Pick<
  Document,
  "visibilityState" | "addEventListener" | "removeEventListener"
>;

const resolveWebDocument = (): WebDocumentLike | null =>
  typeof document === "undefined"
    ? null
    : (document as unknown as WebDocumentLike);

const subscribeVisibilityChange = (
  doc: WebDocumentLike | null,
  listener: () => void,
): (() => void) => {
  if (!doc || typeof doc.addEventListener !== "function") {
    return () => undefined;
  }
  doc.addEventListener("visibilitychange", listener, { passive: true });
  return () => {
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", listener);
    }
  };
};

export const subscribeAppLifecycle = (
  handlers: AppLifecycleHandlers,
  options: ResumeGuardOptions = {},
): (() => void) => {
  const guard = createResumeGuard(options);
  const handleActiveChange = (isActive: boolean) => {
    if (!isActive) {
      if (guard.markBackground()) handlers.onBackground?.();
      return;
    }
    if (guard.markActive()) handlers.onResume?.();
  };
  const subscription = AppState.addEventListener("change", (state) => {
    handleActiveChange(state === "active");
  });
  const doc = resolveWebDocument();
  const detachVisibility = subscribeVisibilityChange(doc, () => {
    handleActiveChange(doc?.visibilityState === "visible");
  });
  return () => {
    subscription.remove();
    detachVisibility();
  };
};

export const subscribeAppResume = (
  handler: () => void,
  options?: ResumeGuardOptions,
): (() => void) =>
  subscribeAppLifecycle({ onResume: handler }, options);
