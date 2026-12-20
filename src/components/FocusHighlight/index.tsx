import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from "react-native";
import { useColorScheme } from "nativewind";

const USE_NATIVE_DRIVER = Platform.OS !== "web";
const MAX_MEASURE_ATTEMPTS = 14;
const MEASURE_RETRY_MS = 55;
const SCROLL_TOP_PADDING = 16;
const POST_SCROLL_FLASH_DELAY_MS = 240;
const NO_SCROLL_FLASH_DELAY_MS = 160;

interface ActiveFlashTarget {
  id: string;
  nonce: string;
}

type HostViewRef = ComponentRef<typeof View>;

interface FocusHighlightContextValue {
  registerSection: (id: string, node: HostViewRef | null) => void;
  activeTarget: ActiveFlashTarget | null;
  clearActiveTarget: (id: string, nonce: string) => void;
}

const FocusHighlightContext = createContext<FocusHighlightContextValue | null>(
  null,
);

interface FocusHighlightProviderProps {
  scrollViewRef?: React.RefObject<ScrollViewInstance | null>;
  contentRef?: React.RefObject<HostViewRef | null>;
  targetId?: string | null;
  targetNonce?: string | null;
  topOffset?: number;
  children: React.ReactNode;
}

const getDomRectTop = (node: unknown): number | null => {
  if (!node || typeof node !== "object") return null;
  const candidate = node as { getBoundingClientRect?: () => { top: number } };
  if (typeof candidate.getBoundingClientRect !== "function") return null;
  const rect = candidate.getBoundingClientRect();
  return Number.isFinite(rect?.top) ? rect.top : null;
};

const tryMeasureOffsetY = (
  targetNode: HostViewRef,
  contentNode: HostViewRef,
  onSuccess: (y: number) => void,
  onFail: () => void,
): void => {
  if (Platform.OS === "web") {
    const targetTop = getDomRectTop(targetNode);
    const contentTop = getDomRectTop(contentNode);
    if (targetTop !== null && contentTop !== null) {
      onSuccess(Math.max(0, targetTop - contentTop));
      return;
    }
  }

  const nativeTarget = targetNode as unknown as {
    measureLayout?: (
      relativeToNativeNode: unknown,
      onOk: (x: number, y: number, w: number, h: number) => void,
      onErr: () => void,
    ) => void;
  };

  if (typeof nativeTarget.measureLayout === "function") {
    try {
      nativeTarget.measureLayout(
        contentNode,
        (_x, y) => {
          if (Number.isFinite(y)) {
            onSuccess(Math.max(0, y));
          } else {
            onFail();
          }
        },
        onFail,
      );
      return;
    } catch {
      onFail();
      return;
    }
  }

  onFail();
};

export const FocusHighlightProvider = ({
  scrollViewRef,
  contentRef,
  targetId,
  targetNonce,
  topOffset = SCROLL_TOP_PADDING,
  children,
}: FocusHighlightProviderProps) => {
  const sectionsRef = useRef<Map<string, HostViewRef>>(new Map());
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastConsumedRef = useRef<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<ActiveFlashTarget | null>(
    null,
  );

  const registerSection = useCallback((id: string, node: HostViewRef | null) => {
    if (node) {
      sectionsRef.current.set(id, node);
    } else {
      sectionsRef.current.delete(id);
    }
  }, []);

  const clearActiveTarget = useCallback((id: string, nonce: string) => {
    setActiveTarget((current) =>
      current && current.id === id && current.nonce === nonce ? null : current,
    );
  }, []);

  useEffect(() => {
    if (!targetId || !targetNonce) return;
    const signature = `${targetId}::${targetNonce}`;
    if (lastConsumedRef.current === signature) return;

    let cancelled = false;
    let attempts = 0;

    const cleanupTimers = () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (flashDelayTimerRef.current) {
        clearTimeout(flashDelayTimerRef.current);
        flashDelayTimerRef.current = null;
      }
    };

    const scheduleFlash = (delayMs: number) => {
      if (cancelled) return;
      lastConsumedRef.current = signature;
      if (flashDelayTimerRef.current) clearTimeout(flashDelayTimerRef.current);
      flashDelayTimerRef.current = setTimeout(() => {
        if (cancelled) return;
        setActiveTarget({ id: targetId, nonce: targetNonce });
      }, delayMs);
    };

    const attemptScrollAndFlash = () => {
      if (cancelled) return;
      attempts += 1;

      const targetNode = sectionsRef.current.get(targetId);
      const scrollNode = scrollViewRef?.current;
      const contentNode = contentRef?.current;

      if (!targetNode) {
        if (attempts < MAX_MEASURE_ATTEMPTS) {
          retryTimerRef.current = setTimeout(
            attemptScrollAndFlash,
            MEASURE_RETRY_MS,
          );
        }
        return;
      }

      if (!scrollNode || !contentNode) {
        scheduleFlash(NO_SCROLL_FLASH_DELAY_MS);
        return;
      }

      tryMeasureOffsetY(
        targetNode,
        contentNode,
        (y) => {
          if (cancelled) return;
          const destinationY = Math.max(0, y - topOffset);
          scrollNode.scrollTo({ y: destinationY, animated: true });
          scheduleFlash(POST_SCROLL_FLASH_DELAY_MS);
        },
        () => {
          if (cancelled) return;
          if (attempts < MAX_MEASURE_ATTEMPTS) {
            retryTimerRef.current = setTimeout(
              attemptScrollAndFlash,
              MEASURE_RETRY_MS,
            );
          } else {
            scheduleFlash(NO_SCROLL_FLASH_DELAY_MS);
          }
        },
      );
    };

    cleanupTimers();
    retryTimerRef.current = setTimeout(attemptScrollAndFlash, MEASURE_RETRY_MS);

    return () => {
      cancelled = true;
      cleanupTimers();
    };
  }, [targetId, targetNonce, scrollViewRef, contentRef, topOffset]);

  const contextValue = useMemo<FocusHighlightContextValue>(
    () => ({
      registerSection,
      activeTarget,
      clearActiveTarget,
    }),
    [registerSection, activeTarget, clearActiveTarget],
  );

  return (
    <FocusHighlightContext.Provider value={contextValue}>
      {children}
    </FocusHighlightContext.Provider>
  );
};

interface FocusHighlightProps {
  id: string;
  borderRadius?: number;
  className?: string;
  children: React.ReactNode;
}

export const FocusHighlight = ({
  id,
  borderRadius = 16,
  className,
  children,
}: FocusHighlightProps) => {
  const ctx = useContext(FocusHighlightContext);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const viewRef = useRef<HostViewRef | null>(null);
  const [pulseOpacity] = useState(() => new Animated.Value(0));

  const registerSection = ctx?.registerSection;
  const clearActiveTarget = ctx?.clearActiveTarget;
  const activeTarget = ctx?.activeTarget;

  useEffect(() => {
    if (!registerSection) return;
    registerSection(id, viewRef.current);
    return () => {
      registerSection(id, null);
    };
  }, [id, registerSection]);

  const isTargeted = Boolean(activeTarget && activeTarget.id === id);
  const activeNonce = isTargeted && activeTarget ? activeTarget.nonce : null;

  useEffect(() => {
    if (!activeNonce) return;

    let cancelled = false;
    pulseOpacity.stopAnimation();
    pulseOpacity.setValue(0);

    const sequence = Animated.sequence([
      Animated.timing(pulseOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.delay(150),
      Animated.timing(pulseOpacity, {
        toValue: 0,
        duration: 220,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.delay(130),
      Animated.timing(pulseOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.delay(150),
      Animated.timing(pulseOpacity, {
        toValue: 0,
        duration: 300,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);

    sequence.start(({ finished }) => {
      if (cancelled) return;
      if (finished) {
        clearActiveTarget?.(id, activeNonce);
      }
    });

    return () => {
      cancelled = true;
      pulseOpacity.stopAnimation();
      pulseOpacity.setValue(0);
    };
  }, [activeNonce, clearActiveTarget, id, pulseOpacity]);

  const overlayStyle = useMemo(
    () => [
      StyleSheet.absoluteFill,
      {
        borderRadius,
        borderWidth: 2.5,
        borderColor: isDark ? "#A3E635" : "#10B981",
        backgroundColor: isDark
          ? "rgba(163, 230, 53, 0.16)"
          : "rgba(16, 185, 129, 0.14)",
        opacity: pulseOpacity,
        zIndex: 20,
        ...(Platform.OS === "web"
          ? {
              boxShadow: isDark
                ? "0 0 0 4px rgba(163, 230, 53, 0.28), 0 0 22px rgba(163, 230, 53, 0.24)"
                : "0 0 0 4px rgba(16, 185, 129, 0.28), 0 0 22px rgba(16, 185, 129, 0.22)",
            }
          : {}),
      },
    ],
    [borderRadius, isDark, pulseOpacity],
  );

  return (
    <View
      ref={viewRef}
      collapsable={false}
      testID={`focus-section-${id}`}
      className={className}
      style={styles.container}
    >
      {children}
      {activeNonce ? (
        <Animated.View
          pointerEvents="none"
          testID={`focus-flash-overlay-${id}`}
          style={overlayStyle}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "relative",
  },
});
