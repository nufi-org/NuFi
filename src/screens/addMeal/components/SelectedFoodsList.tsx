import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInRight } from "react-native-reanimated";
import { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import IconButton from "@/src/components/IconButton";
import { useTranslation } from "react-i18next";

interface SelectedFoodsListProps {
  selectedFoods: FoodType[];
  onRemoveFood: (foodId: string) => void;
  onSave: () => void;
}

export const SelectedFoodsList = ({
  selectedFoods,
  onRemoveFood,
  onSave,
}: SelectedFoodsListProps) => {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language?.startsWith("ar");

  return (
    <View className="h-min w-full rounded-xl border border-dashed border-gray-200 dark:border-gray-800">
      <View className="flex min-h-16 flex-row flex-wrap items-center justify-start gap-2 p-2">
        {selectedFoods.length < 1 ? (
          <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {t("home.addMeal.NO_FOODS_SELECTED")}
          </Text>
        ) : (
          selectedFoods.map((food) => {
            const displayName = isArabic ? food.name_ar || food.name : food.name_en || food.name;
            return (
              <Pressable
                key={food.id}
                onPress={() => onRemoveFood(food.id)}
                accessibilityLabel={displayName}
                className="relative"
              >
                {food.image ? (
                  <Animated.Image
                    entering={FadeInRight}
                    source={{ uri: food.image }}
                    className="h-14 w-14 rounded-lg border-2 border-green-500 dark:border-lime-500"
                  />
                ) : (
                  <Animated.View
                    entering={FadeInRight}
                    className="h-14 w-14 items-center justify-center rounded-lg border-2 border-green-500 bg-emerald-100 dark:border-lime-500 dark:bg-emerald-950/60"
                  >
                    <Ionicons name="nutrition" size={24} color="#059669" />
                  </Animated.View>
                )}
                <View className="absolute -top-1 -right-1 rounded-full bg-red-500 p-0.5">
                  <Ionicons name="close" size={10} color="white" />
                </View>
              </Pressable>
            );
          })
        )}
        <IconButton
          icon={<Ionicons name="add" size={24} color="red" />}
          onPress={() => {
            if (selectedFoods.length >= 1) {
              onSave();
            }
          }}
        />
      </View>
    </View>
  );
};
