import { useColorScheme } from "nativewind";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

type ChartLineProps = {
  value?: number;
};

const ChartLine = ({ value = 0 }: ChartLineProps) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const safeValue = Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0;
  const progress = useSharedValue(safeValue);

  useEffect(() => {
    progress.value = withSpring(safeValue, {
      damping: 50,
      stiffness: 90,
    });
  }, [safeValue, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const pct = Math.min(Math.max(progress.value, 0), 1) * 100;
    return {
      width: `${pct}%`,
    };
  });

  const isOver = Number.isFinite(value) && value > 1;
  const fillColor = isOver
    ? isDark
      ? "#fbbf24"
      : "#d97706"
    : isDark
      ? "#a3e635"
      : "#22c55e";

  return (
    <View className="w-full flex flex-row p-2">
      <View className="h-2 w-full overflow-hidden rounded-full bg-gray-300 dark:bg-gray-500">
        <Animated.View
          className="h-2 rounded-full"
          style={[animatedStyle, { backgroundColor: fillColor }]}
        />
      </View>
    </View>
  );
};

export default ChartLine;
