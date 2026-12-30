import type { Href } from "expo-router";
import { Animated, ActivityIndicator, Pressable, Text } from "react-native";
import { usePressFeedback } from "@/src/hooks/usePressFeedback";
import { prefetchRoute } from "@/src/utils/performance/routePrefetch";
import { useProportionalScale } from "@/src/utils/scaling";

type ButtonProps = {
  label?: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  prefetchHref?: Href;
};

const Button = ({
  label,
  onPress,
  disabled,
  loading,
  prefetchHref,
}: ButtonProps) => {
  const { responsiveSize } = useProportionalScale();
  const { scale, onPressIn, onPressOut } = usePressFeedback();

  const handlePressIn = () => {
    if (disabled) return;
    if (prefetchHref) prefetchRoute(prefetchHref);
    onPressIn();
  };

  const handlePressOut = () => {
    onPressOut();
  };

  return (
    <Animated.View
      className="w-full"
      style={{ transform: [{ scale }] }}
    >
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        className="min-h-[44px] w-full items-center justify-center rounded-xl border border-lime-200 bg-green-500 py-4 active:bg-green-400 dark:border-gray-400 dark:bg-lime-500 active:dark:bg-lime-400"
        disabled={disabled}
        style={{
          paddingVertical: responsiveSize(16, { min: 12, max: 20 }),
        }}
      >
        <Text
          className="font-semibold text-white dark:text-black"
          style={{ opacity: disabled ? 0.5 : 1 }}
        >
          {label}
        </Text>
        {loading && (
          <ActivityIndicator
            className="absolute right-0 mr-4"
            size="small"
            color="white"
            animating={disabled}
          />
        )}
      </Pressable>
    </Animated.View>
  );
};

export default Button;
