import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
} from "react-native";

function useReduceMotionPreference(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {
        // Ignore on platforms where query is unsupported
      });
    const sub = AccessibilityInfo.addEventListener?.(
      "reduceMotionChanged",
      (enabled) => {
        setReduceMotion(Boolean(enabled));
      },
    );
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);
  return reduceMotion;
}

function useWaterOverflowProgress(
  visible: boolean,
  reduceMotion: boolean,
): Animated.Value {
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  useEffect(() => {
    const target = visible ? 1 : 0;
    if (reduceMotion) {
      progress.setValue(target);
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: target,
      duration: visible ? 550 : 280,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [progress, reduceMotion, visible]);
  return progress;
}

export function useWaterOverflowAnimation(visible: boolean) {
  const reduceMotion = useReduceMotionPreference();
  const progress = useWaterOverflowProgress(visible, reduceMotion);
  return progress;
}
