import ScreenView from "@/src/components/ScreenView";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import nutritionInfo from "./constants";

const NutritionDetail = () => {
  const { t, i18n } = useTranslation();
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
          {t("foods.nutritionDetail.unavailable")}
        </Text>
      </ScreenView>
    );
  }

  const isArabic = i18n.language.startsWith("ar");
  const name = isArabic && detail.name_ar ? detail.name_ar : detail.name;
  const description =
    isArabic && detail.description_ar
      ? detail.description_ar
      : detail.description;
  const benefits =
    isArabic && detail.benefits_ar ? detail.benefits_ar : detail.benefits;
  const consumption =
    isArabic && detail.consumption_ar
      ? detail.consumption_ar
      : detail.consumption;

  return (
    <ScreenView scrollable padding>
      <Text className="text-3xl font-bold text-black dark:text-white">
        {name}
      </Text>
      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {t("foods.nutritionDetail.description")}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {description}
        </Text>
      </View>

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {t("foods.nutritionDetail.consumptionOf")}
          {name}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {consumption}
        </Text>
      </View>

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {t("foods.nutritionDetail.benefitsOf")}
          {name}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {benefits}
        </Text>
      </View>
    </ScreenView>
  );
};
export default NutritionDetail;
