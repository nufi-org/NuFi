import type { MutableRefObject, RefObject } from "react";
import { useEffect } from "react";
import type { Animated, ScrollViewInstance } from "react-native";
import { createFocusPulseSequence } from "./focusHighlightAnimation";
import {
  beginHighlightRun,
  cleanupHighlightRun,
  resolveTargetSignature,
  type ActiveFlashTarget,
  type HighlightRunContext,
  type HostViewRef,
} from "./focusHighlightModel";

export const useFocusHighlightTargetEffect = ({
  targetId,
  targetNonce,
  scrollViewRef,
  contentRef,
  topOffset,
  sectionsRef,
  retryTimerRef,
  flashDelayTimerRef,
  lastConsumedRef,
  setActiveTarget,
}: {
  targetId?: string | null;
  targetNonce?: string | null;
  scrollViewRef?: RefObject<ScrollViewInstance | null>;
  contentRef?: RefObject<HostViewRef | null>;
  topOffset: number;
  sectionsRef: MutableRefObject<Map<string, HostViewRef>>;
  retryTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  flashDelayTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  lastConsumedRef: MutableRefObject<string | null>;
  setActiveTarget: (target: ActiveFlashTarget | null) => void;
}): void => {
  useEffect(() => {
    const signature = resolveTargetSignature(targetId, targetNonce);
    if (!signature) return;
    if (lastConsumedRef.current === signature) return;
    if (!targetId || !targetNonce) return;
    const ctx: HighlightRunContext = {
      state: { cancelled: false, attempts: 0 },
      targetId,
      targetNonce,
      signature,
      scrollViewRef,
      contentRef,
      topOffset,
      sectionsRef,
      retryTimerRef,
      flashDelayTimerRef,
      lastConsumedRef,
      setActiveTarget,
    };
    beginHighlightRun(ctx);
    return () => cleanupHighlightRun(ctx);
  }, [
    targetId,
    targetNonce,
    scrollViewRef,
    contentRef,
    topOffset,
    sectionsRef,
    retryTimerRef,
    flashDelayTimerRef,
    lastConsumedRef,
    setActiveTarget,
  ]);
};

export const useFocusPulseAnimation = ({
  activeNonce,
  clearActiveTarget,
  id,
  pulseOpacity,
}: {
  activeNonce: string | null;
  clearActiveTarget?: (id: string, nonce: string) => void;
  id: string;
  pulseOpacity: Animated.Value;
}): void => {
  useEffect(() => {
    if (!activeNonce) return;
    let cancelled = false;
    pulseOpacity.stopAnimation();
    pulseOpacity.setValue(0);
    const sequence = createFocusPulseSequence(pulseOpacity);
    sequence.start(({ finished }) => {
      if (cancelled) return;
      if (finished) clearActiveTarget?.(id, activeNonce);
    });
    return () => {
      cancelled = true;
      pulseOpacity.stopAnimation();
      pulseOpacity.setValue(0);
    };
  }, [activeNonce, clearActiveTarget, id, pulseOpacity]);
};
