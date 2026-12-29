import { useCallback, useState } from "react";
import { Animated, Platform } from "react-native";

export function useHeroBounce() {
  const [bounceAnim] = useState(() => new Animated.Value(1));
  const triggerBounce = useCallback(() => {
    const nativeDriver = Platform.OS !== "web";
    Animated.sequence([
      Animated.spring(bounceAnim, {
        toValue: 1.06,
        useNativeDriver: nativeDriver,
        speed: 24,
        bounciness: 10,
      }),
      Animated.spring(bounceAnim, {
        toValue: 1,
        useNativeDriver: nativeDriver,
        speed: 20,
        bounciness: 6,
      }),
    ]).start();
  }, [bounceAnim]);
  return { bounceAnim, triggerBounce };
}
