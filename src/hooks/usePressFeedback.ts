import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform } from "react-native";
import { useReduceMotionPreference } from "./useReduceMotionPreference";

export function usePressFeedback(pressedScale = 0.98) {
  const reduceMotion = useReduceMotionPreference();
  const [scale] = useState(() => new Animated.Value(1));
  const running = useRef<Animated.CompositeAnimation | null>(null);

  const animateTo = useCallback(
    (toValue: number, duration: number) => {
      running.current?.stop();
      if (reduceMotion) {
        scale.setValue(toValue);
        return;
      }
      const animation = Animated.timing(scale, {
        toValue,
        duration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== "web",
      });
      running.current = animation;
      animation.start(({ finished }) => {
        if (finished && running.current === animation) {
          running.current = null;
        }
      });
    },
    [reduceMotion, scale],
  );

  useEffect(
    () => () => {
      running.current?.stop();
      scale.stopAnimation();
    },
    [scale],
  );

  const onPressIn = useCallback(() => {
    animateTo(pressedScale, 80);
  }, [animateTo, pressedScale]);

  const onPressOut = useCallback(() => {
    animateTo(1, 140);
  }, [animateTo]);

  return { scale, onPressIn, onPressOut };
}
