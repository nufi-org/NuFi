import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useColorScheme } from "nativewind";
import { buildFocusOverlayStyle } from "./focusHighlightAnimation";
import {
  SCROLL_TOP_PADDING,
  resolveActiveNonce,
  resolveClearedTarget,
  type ActiveFlashTarget,
  type HostViewRef,
} from "./focusHighlightModel";
import {
  useFocusHighlightTargetEffect,
  useFocusPulseAnimation,
} from "./useFocusHighlightEffects";

interface FocusHighlightContextValue {
  registerSection: (id: string, node: HostViewRef | null) => void;
  activeTarget: ActiveFlashTarget | null;
  clearActiveTarget: (id: string, nonce: string) => void;
}

const FocusHighlightContext = createContext<FocusHighlightContextValue | null>(null);

interface FocusHighlightProviderProps {
  scrollViewRef?: React.RefObject<ScrollViewInstance | null>;
  contentRef?: React.RefObject<HostViewRef | null>;
  targetId?: string | null;
  targetNonce?: string | null;
  topOffset?: number;
  children: React.ReactNode;
}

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
  const [activeTarget, setActiveTarget] = useState<ActiveFlashTarget | null>(null);

  const registerSection = useCallback((id: string, node: HostViewRef | null) => {
    if (node) {
      sectionsRef.current.set(id, node);
    } else {
      sectionsRef.current.delete(id);
    }
  }, []);

  const clearActiveTarget = useCallback((id: string, nonce: string) => {
    setActiveTarget((current) => resolveClearedTarget(current, id, nonce));
  }, []);

  useFocusHighlightTargetEffect({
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
  });

  const contextValue = useMemo<FocusHighlightContextValue>(
    () => ({ registerSection, activeTarget, clearActiveTarget }),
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
  const activeNonce = resolveActiveNonce(activeTarget ?? null, id);

  useEffect(() => {
    if (!registerSection) return;
    registerSection(id, viewRef.current);
    return () => {
      registerSection(id, null);
    };
  }, [id, registerSection]);

  useFocusPulseAnimation({ activeNonce, clearActiveTarget, id, pulseOpacity });

  const overlayStyle = useMemo(
    () => buildFocusOverlayStyle({ borderRadius, isDark, pulseOpacity }),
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
  container: { position: "relative" },
});
