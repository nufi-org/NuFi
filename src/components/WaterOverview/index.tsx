import { translateText } from "@/src/i18n";
import useWater from "@/src/query/hooks/useWater";
import { format } from "date-fns";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useProportionalScale } from "@/src/utils/scaling";

const FilledWater = () => {
  const { responsiveSize } = useProportionalScale();
  return (
    <Animated.Image
      entering={FadeIn}
      source={require("../../assets/images/water-filled.png")}
      className="h-16 flex-1"
      style={{ height: responsiveSize(64, { min: 56, max: 76 }) }}
    />
  );
};

const EmptyWater = () => {
  const { responsiveSize } = useProportionalScale();
  return (
    <Animated.Image
      exiting={FadeOut}
      source={require("../../assets/images/water-empty.png")}
      className="flex-1"
      style={{ height: responsiveSize(64, { min: 56, max: 76 }) }}
    />
  );
};

const WaterOverview = () => {
  const { water, isLoading } = useWater({
    date: format(new Date(), "yyyy-MM-dd"),
  });

  const consumed = Math.ceil(water?.daily_total ? water.daily_total / 250 : 0);

  if (isLoading) {
    return <Text>{translateText("Loading...")}</Text>;
  }

  const array = new Array(8).fill({
    consumed: false,
  });

  return (
    <Pressable
      onPress={() => {
        router.push({
          pathname: "/(auth)/(tabs)/(home)/addWater",
        });
      }}
      className="overflow-hidden rounded-lg bg-gray-50 p-4 dark:bg-gray-800"
    >
      <View className="flex-row justify-between">
        {array.map((_, index) =>
          index < consumed ? (
            <FilledWater key={index} />
          ) : (
            <EmptyWater key={index} />
          ),
        )}
      </View>
    </Pressable>
  );
};

export default WaterOverview;
