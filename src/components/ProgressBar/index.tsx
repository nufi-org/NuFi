import { useEffect, useState } from "react";
import { View, Animated } from "react-native";

interface ProgressBarProps {
  value?: number;
}

const ProgressBar = ({ value = 0 }: ProgressBarProps) => {
  const [progressAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: value,
      duration: 1600,
      useNativeDriver: false,
    }).start();
  }, [progressAnim, value]);

  return (
    <View className="h-4 w-64 overflow-hidden rounded-full bg-gray-200">
      <Animated.View
        className="h-full bg-lime-500"
        style={{
          width: progressAnim.interpolate({
            inputRange: [0, 100],
            outputRange: ["0%", "100%"],
          }),
        }}
      />
    </View>
  );
};

export default ProgressBar;
