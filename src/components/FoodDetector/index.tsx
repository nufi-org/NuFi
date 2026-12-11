import { translateText } from "@/src/i18n";
import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { Text, View } from "react-native";

const FoodDetector = () => (
  <View className="flex-1 gap-2 p-4">
    <Text className="text-lg font-semibold dark:text-white">
      {translateText("Available in your local food catalog ")}
    </Text>
    {FOOD_CATALOG.map((food) => (
      <Text key={food.id} className="dark:text-white">
        {food.name}
      </Text>
    ))}
  </View>
);

export default FoodDetector;
