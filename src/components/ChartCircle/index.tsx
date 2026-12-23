import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import Animated, {
  useAnimatedProps,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Circle, Svg } from "react-native-svg";
import { useProportionalScale } from "@/src/utils/scaling";

type ChartCircleProps = {
  calorie: number;
  total: number;
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const ChartColor = {
  light: "#4ade80",
  dark: "#84cc16",
  overLight: "#f59e0b",
  overDark: "#fbbf24",
};

const ChartCircle = ({ calorie, total }: ChartCircleProps) => {
  const { responsiveSize } = useProportionalScale();
  const chartSize = responsiveSize(128, { min: 112, max: 160 });
  const { t } = useTranslation();
  const safeCalorie = Number.isFinite(calorie) ? calorie : 0;
  const safeTotal = Number.isFinite(total) ? total : 0;
  const safeRatio = safeTotal > 0 ? safeCalorie / safeTotal : 0;
  const clampedValue = Math.min(Math.max(safeRatio, 0), 1);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isWithinTarget = safeTotal >= safeCalorie;

  const animatedProps = useAnimatedProps(() => {
    return {
      strokeDashoffset: withSpring(Math.PI * 2 * 30 * (1 - clampedValue), {
        damping: 10,
        stiffness: 100,
      }),
      strokeWidth: withSequence(
        withTiming(6, { duration: 100 }),
        withTiming(12, { duration: 300 }),
        withTiming(6, { duration: 500 }),
      ),
    };
  });

  return (
    <View
      className="items-center"
      style={{ width: chartSize, height: chartSize }}
    >
      <Text
        className="absolute text-center text-2xl font-bold text-black dark:text-white"
        style={{ top: chartSize * 0.375, fontVariant: ["tabular-nums"] }}
      >
        {Math.round(safeCalorie)}
      </Text>

      <Text
        className="absolute text-xs font-semibold text-gray-500 dark:text-gray-400"
        style={{ top: chartSize * 0.625 }}
      >
        {t("General.CAL")}
      </Text>
      <Svg height="100%" width="100%" viewBox="0 0 100 100">
        <Circle
          cx="50"
          cy="55"
          r="40"
          strokeWidth="10"
          fill="none"
          stroke={isDark ? "#4b5563" : "#d1d5db"}
          strokeDasharray={[Math.PI * 2 * 30, Math.PI * 2 * 30]}
          transform="rotate(135 50 55)"
          strokeLinecap="round"
        />
        <AnimatedCircle
          cx="50"
          cy="55"
          r="40"
          strokeWidth="6"
          fill="none"
          stroke={
            isWithinTarget
              ? isDark
                ? ChartColor.dark
                : ChartColor.light
              : isDark
                ? ChartColor.overDark
                : ChartColor.overLight
          }
          strokeDasharray={[Math.PI * 2 * 30 * 1, 1000]}
          transform="rotate(135 50 55)"
          strokeLinecap="round"
          strokeDashoffset={Math.PI * 2 * 30 * (1 - 0.1)}
          animatedProps={animatedProps}
        />
      </Svg>
    </View>
  );
};

export default ChartCircle;
