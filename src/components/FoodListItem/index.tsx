import React from "react";
import { Datum } from "@/src/query/hooks/useFoodSearch";
import { router } from "expo-router";
import { Pressable, Text, View, Image as RNImage } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import Image from "../Image";

import EnergyIcon from "@/src/assets/icons/energy.png";
import CarbsIcon from "@/src/assets/icons/carb.png";
import FatIcon from "@/src/assets/icons/fat.png";
import ProteinIcon from "@/src/assets/icons/protein.png";
import { IconColors } from "@/src/constants/Colors";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";

const FoodListItem = React.memo(
  ({ food, frequency }: { food: Datum; frequency?: number }) => {
    const { t, i18n } = useTranslation();
    const categoryMeta = getUsdaCategoryInfo(food.categoryId, i18n.language);

    const energyText = `${food.energy} ${t("foods.units.cal")}`;
    const proteinText = `${food.protein} ${t("foods.units.g")}`;
    const carbsText = `${food.carbohydrate} ${t("foods.units.g")}`;
    const fatText = `${food.fat} ${t("foods.units.g")}`;

    return (
      <Pressable
        onPress={() => {
          router.push({
            pathname: "/foodDetail",
            params: {
              foodId: food.id,
            },
          });
        }}
        className="w-full bg-white p-2 py-1 dark:bg-black"
      >
        <View className="flex-1 rounded-xl bg-gray-100 p-2 dark:bg-gray-800">
          <View className="mb-2 flex-row items-center">
            {food.image ? (
              <Image
                source={{ uri: food.image }}
                style={{ width: 60, height: 60, borderRadius: 8 }}
              />
            ) : (
              <View
                className="items-center justify-center rounded-lg bg-green-100 dark:bg-gray-700"
                style={{ width: 56, height: 56 }}
              >
                <Ionicons
                  name={(categoryMeta.icon as any) || "nutrition-outline"}
                  size={28}
                  color="#10B981"
                />
              </View>
            )}
            <View className="flex-1 justify-center px-3 py-1">
              <Text
                numberOfLines={1}
                className="text-lg font-semibold color-black dark:color-white"
              >
                {food.name}
              </Text>
              <View className="mt-0.5 flex-row items-center justify-between gap-2">
                {categoryMeta.name ? (
                  <Text
                    numberOfLines={1}
                    className="flex-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    {categoryMeta.name}
                  </Text>
                ) : null}
                {frequency !== undefined && frequency > 0 ? (
                  <Text className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("foods.preSearch.loggedCount", { count: frequency })}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>

        <View className="border-b border-gray-200 dark:border-gray-700" />

        <View className="mt-2 flex-row justify-between px-2">
          <View className="flex-row items-center">
            <RNImage
              source={EnergyIcon}
              className="mr-1 h-4 w-4"
              style={{ width: 16, height: 16, tintColor: IconColors.energy }}
            />
            <Text className="text-xs color-black dark:color-white">
              {t("foods.calPrefix")}
              <Text className="text-xs font-semibold color-black dark:color-white">
                {energyText}
              </Text>
            </Text>
          </View>

          <View className="flex-row items-center">
            <RNImage
              source={ProteinIcon}
              className="mr-1 h-4 w-4"
              style={{ width: 16, height: 16, tintColor: IconColors.protein }}
            />
            <Text className="text-xs color-black dark:color-white">
              {t("foods.proteinPrefix")}
              <Text className="text-xs font-semibold color-black dark:color-white">
                {proteinText}
              </Text>
            </Text>
          </View>

          <View className="flex-row items-center">
            <RNImage
              source={CarbsIcon}
              className="mr-1 h-4 w-4"
              style={{
                width: 16,
                height: 16,
                tintColor: IconColors.carbohydrate,
              }}
            />
            <Text className="text-xs color-black dark:color-white">
              {t("foods.carbsPrefix")}
              <Text className="text-xs font-semibold color-black dark:color-white">
                {carbsText}
              </Text>
            </Text>
          </View>

          <View className="flex-row items-center">
            <RNImage
              source={FatIcon}
              className="mr-1 h-4 w-4"
              style={{ width: 16, height: 16, tintColor: IconColors.fat }}
            />
            <Text className="text-xs color-black dark:color-white">
              {t("foods.fatPrefix")}
              <Text className="text-xs font-semibold color-black dark:color-white">
                {fatText}
              </Text>
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
});

FoodListItem.displayName = "FoodListItem";

export default FoodListItem;
