import { translateText } from "@/src/i18n";
import ScreenView from "@/src/components/ScreenView";
import { useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import nutritionInfo from "./constants";

const NutritionDetail = () => {
  const { nutrientId: rawNutrientId } = useLocalSearchParams<{
    nutrientId?: string | string[];
  }>();
  const nutrientId = Array.isArray(rawNutrientId)
    ? rawNutrientId[0]
    : rawNutrientId;
  const detail =
    nutrientId && nutrientId in nutritionInfo
      ? nutritionInfo[nutrientId as keyof typeof nutritionInfo]
      : undefined;

  if (!detail) {
    return (
      <ScreenView scrollable padding>
        <Text className="text-black dark:text-white">
          {translateText("Nutrition information is unavailable. ")}
        </Text>
      </ScreenView>
    );
  }

  return (
    <ScreenView scrollable padding>
      <Text className="text-3xl font-bold text-black dark:text-white">
        {detail.name}
      </Text>
      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {translateText("Description ")}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {detail.description}
        </Text>
      </View>

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {translateText("Consumption of ")}
          {detail.name}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {detail.consumption}
        </Text>
      </View>

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {translateText("Benefits of ")}
          {detail.name}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {detail.benefits}
        </Text>
      </View>
    </ScreenView>
  );
};
export default NutritionDetail;
