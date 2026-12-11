import { useColorScheme } from "nativewind";
import { View } from "react-native";
import Animated, {
  useAnimatedStyle,
  withSpring,
} from "react-native-reanimated";

type ChartLineProps = {
  value?: number;
};

const ChartLine = ({ value = 0 }: ChartLineProps) => {
  const { colorScheme } = useColorScheme();
  const safeValue = Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0;

  const animatedStyle = useAnimatedStyle(() => {
    return {
      width: withSpring(safeValue * 100, {
        damping: 50,
        stiffness: 90,
      }),
    };
  });

  return (
    <View className="w-full flex flex-row p-2">
      <View className="h-2 w-full overflow-hidden rounded-full bg-gray-300 dark:bg-gray-500">
        <Animated.View
          className={`h-2 duration-500`}
          style={[
            animatedStyle,
            {
              backgroundColor:
                value > 1
                  ? "#f87171"
                  : colorScheme === "dark"
                    ? "#a3e635"
                    : "#22c55e",
            },
          ]}
        />
      </View>
    </View>
  );
};

export default ChartLine;
