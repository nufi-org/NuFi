import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";

export interface FoodMeasurementOption {
  id?: string;
  unit: number;
  description: string;
  description_en?: string;
  description_ar?: string;
}

function PortionsHeader(props: { onOpenMeasurement: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="mb-2.5 flex-row items-center justify-between">
      <Text className="text-base font-semibold text-black dark:text-white">
        {t("foods.portions")}
      </Text>
      <Pressable
        onPress={props.onOpenMeasurement}
        className="rounded-full bg-emerald-600 px-3 py-1"
      >
        <Text className="text-xs font-semibold text-white">
          {t("home.addMeal.MEASUREMENTS.ADD_MEAL")}
        </Text>
      </Pressable>
    </View>
  );
}

function resolveChipLabel(
  m: FoodMeasurementOption,
  isArabic: boolean,
  unitG: string,
): string {
  const desc = isArabic
    ? m.description_ar || m.description
    : m.description_en || m.description;
  const hasWeightAlready =
    desc.includes(`(${m.unit}`) || desc.includes(`${m.unit} ${unitG}`);
  return hasWeightAlready ? desc : `${desc} (${m.unit} ${unitG})`;
}

function PortionChip(props: {
  measurement: FoodMeasurementOption;
  index: number;
  activePortionId: string;
  isArabic: boolean;
  unitG: string;
  onSelectPortion: (portionId: string) => void;
}) {
  const { measurement: m, activePortionId, isArabic, unitG } = props;
  const optionId = m.id ?? `portion-${props.index}`;
  const isSelected = optionId === activePortionId;
  const chipLabel = resolveChipLabel(m, isArabic, unitG);
  return (
    <Pressable
      testID={`portion-chip-${optionId}`}
      onPress={() => props.onSelectPortion(optionId)}
      className={
        isSelected
          ? "rounded-xl border border-emerald-600 bg-emerald-600 px-3 py-2"
          : "rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900"
      }
    >
      <Text
        numberOfLines={1}
        className={
          isSelected
            ? "text-xs font-bold text-white"
            : "text-xs font-medium text-gray-800 dark:text-gray-200"
        }
      >
        {chipLabel}
      </Text>
    </Pressable>
  );
}

function QuantityControls(props: {
  isDark: boolean;
  totalWeightText: string;
  quantityText: string;
  onDecreaseQuantity: () => void;
  onIncreaseQuantity: () => void;
}) {
  const { t } = useTranslation();
  const iconColor = props.isDark ? "#F9FAFB" : "#111827";
  return (
    <View className="mt-3 flex-row items-center justify-between border-t border-gray-200 pt-3 dark:border-gray-700">
      <View>
        <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">
          {t("foods.quantityLabel")}
        </Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">
          {props.totalWeightText}
        </Text>
      </View>
      <View className="flex-row items-center gap-3">
        <Pressable
          testID="quantity-decrease"
          accessibilityLabel={t("foods.decreaseQuantity")}
          onPress={props.onDecreaseQuantity}
          className="h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm dark:bg-gray-700"
        >
          <Ionicons name="remove" size={18} color={iconColor} />
        </Pressable>
        <Text
          testID="quantity-value"
          className="min-w-[40px] text-center text-base font-bold text-black dark:text-white"
        >
          {props.quantityText}
        </Text>
        <Pressable
          testID="quantity-increase"
          accessibilityLabel={t("foods.increaseQuantity")}
          onPress={props.onIncreaseQuantity}
          className="h-9 w-9 items-center justify-center rounded-full bg-emerald-600 shadow-sm"
        >
          <Ionicons name="add" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

export const FoodDetailPortionsCard: React.FC<{
  measurements: FoodMeasurementOption[];
  activePortionId: string;
  isArabic: boolean;
  isDark: boolean;
  totalWeightText: string;
  quantityText: string;
  onSelectPortion: (portionId: string) => void;
  onDecreaseQuantity: () => void;
  onIncreaseQuantity: () => void;
  onOpenMeasurement: () => void;
}> = ({
  measurements,
  activePortionId,
  isArabic,
  isDark,
  totalWeightText,
  quantityText,
  onSelectPortion,
  onDecreaseQuantity,
  onIncreaseQuantity,
  onOpenMeasurement,
}) => {
  const { t } = useTranslation();
  const unitG = t("foods.units.g");
  return (
    <View className="mt-4 rounded-xl bg-gray-100 p-3.5 dark:bg-gray-800">
      <PortionsHeader onOpenMeasurement={onOpenMeasurement} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      >
        {measurements.map((m, idx) => (
          <PortionChip
            key={m.id ?? `portion-${idx}`}
            measurement={m}
            index={idx}
            activePortionId={activePortionId}
            isArabic={isArabic}
            unitG={unitG}
            onSelectPortion={onSelectPortion}
          />
        ))}
      </ScrollView>
      <QuantityControls
        isDark={isDark}
        totalWeightText={totalWeightText}
        quantityText={quantityText}
        onDecreaseQuantity={onDecreaseQuantity}
        onIncreaseQuantity={onIncreaseQuantity}
      />
    </View>
  );
};
