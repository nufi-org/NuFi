import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

export const NutritionDetailGroupBadge = ({
  visible,
  text,
}: {
  visible: boolean;
  text: string;
}) => {
  if (!visible) return null;
  return (
    <View className="mt-2 self-start rounded-full bg-emerald-100 px-3 py-1 dark:bg-emerald-900/50">
      <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
        {text}
      </Text>
    </View>
  );
};

export const NutritionDetailAmountCard = ({
  formattedAmount,
  servingContext,
}: {
  formattedAmount: string;
  servingContext: string;
}) => {
  const { t } = useTranslation();
  if (!formattedAmount) return null;
  return (
    <View className="mt-4 rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950/40">
      <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        {t("foods.nutritionDetail.amountInServing")}
      </Text>
      <Text className="mt-1 text-2xl font-extrabold text-emerald-900 dark:text-emerald-100">
        {formattedAmount}
      </Text>
      {servingContext ? (
        <Text className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300/80">
          {servingContext}
        </Text>
      ) : null}
    </View>
  );
};

export const NutritionDetailTextSection = ({
  heading,
  body,
}: {
  heading: string;
  body: string;
}) => (
  <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
    <Text className="text-xl font-bold text-black dark:text-white">
      {heading}
    </Text>
    <Text className="text-m font-normal text-black dark:text-white">
      {body}
    </Text>
  </View>
);
