import { translateText } from "@/src/i18n";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import SweepGradient from "../../assets/images/sweep-gradient.png";
import { useProportionalScale } from "@/src/utils/scaling";

const AnimatedFloatingButton = ({
  onButtonPress,
}: {
  onButtonPress: () => void;
}) => {
  const { responsiveSize } = useProportionalScale();
  const buttonSize = responsiveSize(60, { min: 52, max: 72 });
  const offset = responsiveSize(20, { min: 16, max: 28 });
  const innerSize = buttonSize - responsiveSize(6, { min: 5, max: 7 });
  const borderRadius = responsiveSize(20, { min: 18, max: 24 });

  const rotation = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${rotation.value}deg` }, { scale: 1.5 }],
    };
  });

  useEffect(() => {
    rotation.value = withRepeat(
      withTiming(360, { duration: 2000, easing: Easing.linear }),
      -1,
    );
  }, [rotation]);

  return (
    <Animated.View
      entering={SlideInDown.duration(1000).delay(0).springify()}
      style={{
        position: "absolute",
        zIndex: 2,
        flex: 1,
        width: "100%",
        height: "100%",
        pointerEvents: "box-none",
      }}
    >
      <Pressable
        onPress={onButtonPress}
        style={{
          position: "absolute",
          bottom: offset,
          right: offset,
          width: buttonSize,
          height: buttonSize,
          borderRadius,
          justifyContent: "center",
          alignItems: "center",
          overflow: "hidden",
          backgroundColor: "#FF6347",
        }}
      >
        <Animated.Image
          source={SweepGradient}
          style={[
            {
              width: buttonSize,
              height: buttonSize,
              position: "absolute",
              top: 0,
              left: 0,
              bottom: 0,
              right: 0,
            },
            animatedStyle,
          ]}
        />
        <View
          className="bg-gray-100 dark:bg-black"
          style={{
            position: "absolute",
            zIndex: 1,
            width: innerSize,
            height: innerSize,
            justifyContent: "center",
            alignItems: "center",
            borderRadius: borderRadius - responsiveSize(2, { min: 2, max: 3 }),
          }}
        >
          <Text className="text-black dark:text-white">
            {translateText("Nutri")}
          </Text>
          <Text className="font-semibold text-black dark:text-white">
            {translateText("Guide ")}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
};

export default AnimatedFloatingButton;
