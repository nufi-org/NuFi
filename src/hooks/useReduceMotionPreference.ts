import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

export function useReduceMotionPreference(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {
        // Query is not supported on every platform.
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
