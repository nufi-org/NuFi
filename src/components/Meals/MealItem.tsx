import { useProportionalScale } from "@/src/utils/scaling";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useColorScheme } from "nativewind";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import Animated, {
  LightSpeedInLeft,
  LightSpeedInRight,
} from "react-native-reanimated";
import { resolveFoodVisualAsset } from "@/src/utils/foodVisuals";

export type MealItemProps = {
  itemId: string;
  title: string;
  calories: number;
  image: string;
  description: string;
  rightBadgeText?: string;
  isSupplementItem?: boolean;
  onPress: () => void;
};

const MealItemComponent = ({
  itemId,
  title,
  calories,
  image,
  description,
  rightBadgeText,
  isSupplementItem,
  onPress,
}: MealItemProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const visual = useMemo(
    () =>
      resolveFoodVisualAsset(
        { id: itemId, name: title, image },
        { isDark },
      ),
    [image, isDark, itemId, title],
  );
  const { responsiveSize } = useProportionalScale();
  const mealImageSize = responsiveSize(60, { min: 52, max: 72 });
  const suppIconBoxSize = responsiveSize(44, { min: 38, max: 52 });

  const safeCalories = Number.isFinite(calories) ? Math.round(calories) : 0;
  const trailingText = rightBadgeText ?? `${safeCalories} ${t("General.CAL")}`;

  return (
    <Animated.View entering={isRTL ? LightSpeedInRight : LightSpeedInLeft}>
      <Pressable
        testID={`meal-item-${itemId}`}
        accessibilityRole="button"
        accessibilityLabel={t("MealsLive.EDIT_ITEM_A11Y", { name: title })}
        onPress={onPress}
        className="flex-row items-center justify-between px-4 py-3 active:opacity-80"
      >
        <View className="flex-1 flex-row items-center">
          {isSupplementItem ? (
            <View
              style={{
                width: suppIconBoxSize,
                height: suppIconBoxSize,
                marginEnd: 10,
              }}
              className="items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60"
            >
              <Ionicons
                name="medkit-outline"
                size={20}
                color={colorScheme === "dark" ? "#2DD4BF" : "#0F766E"}
              />
            </View>
          ) : visual.source ? (
            <Image
              testID={`meal-visual-${visual.tier}`}
              source={visual.source}
              style={{
                width: mealImageSize,
                height: mealImageSize,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: "#00000030",
                marginEnd: 8,
              }}
            />
          ) : (
            <View
              testID={`meal-item-fallback-${itemId}`}
              style={{
                width: mealImageSize,
                height: mealImageSize,
                marginEnd: 8,
              }}
              className="items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-800"
            >
              <Ionicons
                name="restaurant-outline"
                size={20}
                color={colorScheme === "dark" ? "#9CA3AF" : "#6B7280"}
              />
            </View>
          )}
          <View className="flex-1">
            <Text
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="text-md w-3/4 font-semibold text-gray-900 dark:text-gray-100"
              numberOfLines={1}
            >
              {title}
            </Text>
            <Text
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="text-md text-gray-400 dark:text-gray-300"
              numberOfLines={1}
            >
              {description}
            </Text>
          </View>
        </View>
        <Text className="text-xs font-semibold tabular-nums text-gray-500 dark:text-gray-300">
          {trailingText}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

export const MealItem = memo(MealItemComponent);
MealItem.displayName = "MealItem";
