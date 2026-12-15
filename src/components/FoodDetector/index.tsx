import { useTranslation } from "react-i18next";
import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { Text, View } from "react-native";

const FoodDetector = () => {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language?.startsWith("ar");

  return (
    <View className="flex-1 gap-2 p-4">
      <Text className="text-lg font-semibold text-black dark:text-white">
        {t("foods.availableCatalog")}
      </Text>
      {FOOD_CATALOG.map((food) => {
        const name = isArabic ? food.name_ar || food.name : food.name_en || food.name;
        return (
          <Text key={food.id} className="text-gray-800 dark:text-gray-200">
            {name}
          </Text>
        );
      })}
    </View>
  );
};

export default FoodDetector;
