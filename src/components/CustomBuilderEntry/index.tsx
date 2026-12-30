import React from "react";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";

const CustomBuilderEntry: React.FC = () => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const open = (type: "meal" | "drink") => {
    router.push({ pathname: "/customBuilder", params: { type } });
  };
  return (
    <View
      testID="custom-builder-entry"
      className="flex-row gap-2 px-3 pb-2 pt-1"
    >
      <Pressable
        testID="builder-entry-meal"
        accessibilityRole="button"
        accessibilityLabel={t("favorites.actions.buildMeal")}
        onPress={() => open("meal")}
        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-2 dark:border-emerald-900 dark:bg-emerald-950/40"
      >
        <Ionicons
          name="restaurant-outline"
          size={responsiveSize(16)}
          color="#059669"
        />
        <Text
          numberOfLines={1}
          className="text-xs font-bold text-emerald-800 dark:text-emerald-200"
        >
          {t("favorites.actions.buildMeal")}
        </Text>
      </Pressable>
      <Pressable
        testID="builder-entry-drink"
        accessibilityRole="button"
        accessibilityLabel={t("favorites.actions.buildDrink")}
        onPress={() => open("drink")}
        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-2 py-2 dark:border-sky-900 dark:bg-sky-950/40"
      >
        <Ionicons
          name="cafe-outline"
          size={responsiveSize(16)}
          color="#0284C7"
        />
        <Text
          numberOfLines={1}
          className="text-xs font-bold text-sky-800 dark:text-sky-200"
        >
          {t("favorites.actions.buildDrink")}
        </Text>
      </Pressable>
    </View>
  );
};

export default React.memo(CustomBuilderEntry);
