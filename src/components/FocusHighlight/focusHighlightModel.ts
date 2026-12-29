import type { ComponentRef, MutableRefObject, RefObject } from "react";
import { Platform, View, type ScrollViewInstance } from "react-native";

export const USE_NATIVE_DRIVER = Platform.OS !== "web";
export const MAX_MEASURE_ATTEMPTS = 14;
export const MEASURE_RETRY_MS = 55;
export const SCROLL_TOP_PADDING = 16;
export const POST_SCROLL_FLASH_DELAY_MS = 240;
export const NO_SCROLL_FLASH_DELAY_MS = 160;

export interface ActiveFlashTarget {
  id: string;
  nonce: string;
}

export type HostViewRef = ComponentRef<typeof View>;

export const getDomRectTop = (node: unknown): number | null => {
  if (!node || typeof node !== "object") return null;
  const candidate = node as { getBoundingClientRect?: () => { top: number } };
  if (typeof candidate.getBoundingClientRect !== "function") return null;
  const rect = candidate.getBoundingClientRect();
  return Number.isFinite(rect?.top) ? rect.top : null;
};

export const tryMeasureOffsetY = (
  targetNode: HostViewRef,
  contentNode: HostViewRef,
  onSuccess: (y: number) => void,
  onFail: () => void,
): void => {
  if (resolveWebOffsetY(targetNode, contentNode, onSuccess)) return;
  const nativeTarget = targetNode as unknown as {
    measureLayout?: (
      relativeToNativeNode: unknown,
      onOk: (x: number, y: number, w: number, h: number) => void,
      onErr: () => void,
    ) => void;
  };
  if (typeof nativeTarget.measureLayout !== "function") {
    onFail();
    return;
  }
  try {
    nativeTarget.measureLayout(
      contentNode,
      (_x, y) => {
        if (Number.isFinite(y)) {
          onSuccess(Math.max(0, y));
          return;
        }
        onFail();
      },
      onFail,
    );
  } catch {
    onFail();
  }
};

const resolveWebOffsetY = (
  targetNode: HostViewRef,
  contentNode: HostViewRef,
  onSuccess: (y: number) => void,
): boolean => {
  if (Platform.OS !== "web") return false;
  const targetTop = getDomRectTop(targetNode);
  const contentTop = getDomRectTop(contentNode);
  if (targetTop === null) return false;
  if (contentTop === null) return false;
  onSuccess(Math.max(0, targetTop - contentTop));
  return true;
};

export interface HighlightRunState {
  cancelled: boolean;
  attempts: number;
}

export interface HighlightRunContext {
  state: HighlightRunState;
  targetId: string;
  targetNonce: string;
  signature: string;
  scrollViewRef?: RefObject<ScrollViewInstance | null>;
  contentRef?: RefObject<HostViewRef | null>;
  topOffset: number;
  sectionsRef: MutableRefObject<Map<string, HostViewRef>>;
  retryTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  flashDelayTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  lastConsumedRef: MutableRefObject<string | null>;
  setActiveTarget: (target: ActiveFlashTarget | null) => void;
}

export const resolveTargetSignature = (
  targetId?: string | null,
  targetNonce?: string | null,
): string | null => {
  if (!targetId) return null;
  if (!targetNonce) return null;
  return `${targetId}::${targetNonce}`;
};

export const clearHighlightTimers = (ctx: HighlightRunContext): void => {
  if (ctx.retryTimerRef.current) {
    clearTimeout(ctx.retryTimerRef.current);
    ctx.retryTimerRef.current = null;
  }
  if (ctx.flashDelayTimerRef.current) {
    clearTimeout(ctx.flashDelayTimerRef.current);
    ctx.flashDelayTimerRef.current = null;
  }
};

export const scheduleHighlightFlash = (
  ctx: HighlightRunContext,
  delayMs: number,
): void => {
  if (ctx.state.cancelled) return;
  ctx.lastConsumedRef.current = ctx.signature;
  if (ctx.flashDelayTimerRef.current) clearTimeout(ctx.flashDelayTimerRef.current);
  ctx.flashDelayTimerRef.current = setTimeout(() => {
    if (ctx.state.cancelled) return;
    ctx.setActiveTarget({ id: ctx.targetId, nonce: ctx.targetNonce });
  }, delayMs);
};

export function attemptScrollAndFlash(ctx: HighlightRunContext): void {
  if (ctx.state.cancelled) return;
  ctx.state.attempts += 1;
  const targetNode = ctx.sectionsRef.current.get(ctx.targetId);
  if (!targetNode) {
    scheduleRetryIfAllowed(ctx);
    return;
  }
  const scrollNode = ctx.scrollViewRef?.current;
  const contentNode = ctx.contentRef?.current;
  if (!scrollNode) {
    scheduleHighlightFlash(ctx, NO_SCROLL_FLASH_DELAY_MS);
    return;
  }
  if (!contentNode) {
    scheduleHighlightFlash(ctx, NO_SCROLL_FLASH_DELAY_MS);
    return;
  }
  tryMeasureOffsetY(
    targetNode,
    contentNode,
    (y) => handleMeasureSuccess(ctx, scrollNode, y),
    () => handleMeasureFailure(ctx),
  );
}

const scheduleRetryIfAllowed = (ctx: HighlightRunContext): void => {
  if (ctx.state.attempts >= MAX_MEASURE_ATTEMPTS) return;
  ctx.retryTimerRef.current = setTimeout(
    () => attemptScrollAndFlash(ctx),
    MEASURE_RETRY_MS,
  );
};

const handleMeasureSuccess = (
  ctx: HighlightRunContext,
  scrollNode: ScrollViewInstance,
  y: number,
): void => {
  if (ctx.state.cancelled) return;
  const destinationY = Math.max(0, y - ctx.topOffset);
  scrollNode.scrollTo({ y: destinationY, animated: true });
  scheduleHighlightFlash(ctx, POST_SCROLL_FLASH_DELAY_MS);
};

const handleMeasureFailure = (ctx: HighlightRunContext): void => {
  if (ctx.state.cancelled) return;
  if (ctx.state.attempts < MAX_MEASURE_ATTEMPTS) {
    scheduleRetryIfAllowed(ctx);
    return;
  }
  scheduleHighlightFlash(ctx, NO_SCROLL_FLASH_DELAY_MS);
};

export const beginHighlightRun = (ctx: HighlightRunContext): void => {
  clearHighlightTimers(ctx);
  ctx.retryTimerRef.current = setTimeout(
    () => attemptScrollAndFlash(ctx),
    MEASURE_RETRY_MS,
  );
};

export const cleanupHighlightRun = (ctx: HighlightRunContext): void => {
  ctx.state.cancelled = true;
  clearHighlightTimers(ctx);
};

export const resolveClearedTarget = (
  current: ActiveFlashTarget | null,
  id: string,
  nonce: string,
): ActiveFlashTarget | null => {
  if (!current) return current;
  if (current.id !== id) return current;
  if (current.nonce !== nonce) return current;
  return null;
};

export const resolveActiveNonce = (
  activeTarget: ActiveFlashTarget | null,
  id: string,
): string | null => {
  if (!activeTarget) return null;
  if (activeTarget.id !== id) return null;
  return activeTarget.nonce;
};
