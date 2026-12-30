import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";

export function FavoritesActionButtons({
  buttonRadius,
  onAddFromCatalog,
  onBuildMeal,
  onBuildDrink,
}: {
  buttonRadius: number;
  onAddFromCatalog: () => void;
  onBuildMeal: () => void;
  onBuildDrink: () => void;
}) {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const outlineClass =
    "flex-1 flex-row items-center justify-center gap-2 border border-zinc-300 bg-white px-3 py-3 dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <View className="flex-row flex-wrap gap-2">
      <Pressable
        testID="favorites-add-button"
        accessibilityRole="button"
        accessibilityLabel={t("favorites.actions.addFromCatalog")}
        onPress={onAddFromCatalog}
        className="flex-1 flex-row items-center justify-center gap-2 bg-emerald-600 px-3 py-3"
        style={{ borderRadius: buttonRadius }}
      >
        <Ionicons name="search" size={responsiveSize(17)} color="#FFFFFF" />
        <Text className="text-sm font-bold text-white">
          {t("favorites.actions.addFromCatalog")}
        </Text>
      </Pressable>
      <Pressable
        testID="favorites-build-meal"
        accessibilityRole="button"
        accessibilityLabel={t("favorites.actions.buildMeal")}
        onPress={onBuildMeal}
        className={outlineClass}
        style={{ borderRadius: buttonRadius }}
      >
        <Ionicons
          name="add-circle-outline"
          size={responsiveSize(17)}
          color="#059669"
        />
        <Text className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
          {t("favorites.actions.buildMeal")}
        </Text>
      </Pressable>
      <Pressable
        testID="favorites-build-drink"
        accessibilityRole="button"
        accessibilityLabel={t("favorites.actions.buildDrink")}
        onPress={onBuildDrink}
        className={outlineClass}
        style={{ borderRadius: buttonRadius }}
      >
        <Ionicons name="cafe-outline" size={responsiveSize(17)} color="#059669" />
        <Text className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
          {t("favorites.actions.buildDrink")}
        </Text>
      </Pressable>
    </View>
  );
}
