import React from "react";
import {
  Image as RNImage,
  Pressable,
  ScrollView,
  Text,
  View,
  type ImageSourcePropType,
} from "react-native";
import { Image } from "expo-image";
import { Defs, LinearGradient, Rect, Stop, Svg } from "react-native-svg";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import type {
  MicronutrientGroup,
  ScaledMicronutrient,
} from "@/src/utils/micronutrients";
import {
  getGroupAccentColor,
  getGroupBadgeBgClass,
  getNutrientIconSource,
} from "./nutrientIcons";
import type { FoodSourceBadgeModel } from "./useFoodDetailController";

export const InfoCard = ({
  title,
  value,
  unit,
  icon,
  iconColor,
  delay,
  onPress,
}: {
  title: string;
  value: number;
  unit: string;
  icon: ImageSourcePropType;
  iconColor?: string;
  delay: number;
  onPress?: () => void;
}) => {
  const valueLabel = `${value} ${unit}`;
  return (
    <Animated.View
      entering={FadeIn.delay(delay)}
      className="min-w-0 flex-1"
      style={{ minWidth: 0 }}
    >
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        onPress={onPress}
        className="w-full min-w-0 items-center justify-center rounded-xl bg-gray-100 p-2.5 dark:bg-gray-800"
        style={{ minWidth: 0 }}
      >
        <RNImage
          source={icon}
          className="h-8 w-8"
          style={{ width: 32, height: 32, tintColor: iconColor }}
        />
        <View className="mt-1 w-full min-w-0 items-center justify-center">
          <Text
            numberOfLines={2}
            className="max-w-full text-center text-xs font-semibold text-gray-500 dark:text-gray-400"
          >
            {title}
          </Text>
          <Text
            numberOfLines={2}
            className="max-w-full text-center text-base font-extrabold text-black dark:text-white"
          >
            {valueLabel}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
};

export const Row = ({ children }: { children: React.ReactNode }) => (
  <View className="w-full min-w-0 flex-row justify-between gap-2">
    {children}
  </View>
);

const SourceBadge: React.FC<{
  badge: FoodSourceBadgeModel;
  variant: "withImage" | "noImage";
}> = ({ badge, variant }) => (
  <View
    testID="food-source-badge"
    className={
      variant === "withImage" ? badge.containerWithImage : badge.containerNoImage
    }
    style={{ maxWidth: "100%", minWidth: 0 }}
  >
    <Ionicons name={badge.icon} size={12} color={badge.iconColor} />
    <Text
      className={variant === "withImage" ? badge.textWithImage : badge.textNoImage}
      style={{ minWidth: 0, flexShrink: 1, textAlign: "center" }}
    >
      {badge.label}
    </Text>
  </View>
);

export const FoodDetailHero: React.FC<{
  highResImage?: string;
  stopColor: string;
  categoryIcon: keyof typeof Ionicons.glyphMap;
  categoryTitle?: string;
  sourceBadge: FoodSourceBadgeModel | null;
  displayName: string;
  selectedServingSubtitle: string;
}> = ({
  highResImage,
  stopColor,
  categoryIcon,
  categoryTitle,
  sourceBadge,
  displayName,
  selectedServingSubtitle,
}) => (
  <View className="min-h-64 justify-end overflow-hidden bg-emerald-50 dark:bg-emerald-950/30">
    {highResImage ? (
      <>
        <Image
          source={{ uri: highResImage }}
          style={{ width: "100%", height: "100%", position: "absolute" }}
          transition={{ duration: 300, effect: "cross-dissolve" }}
        />
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <Defs>
            <LinearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={stopColor} stopOpacity="0" />
              <Stop offset="0.35" stopColor={stopColor} stopOpacity="0.25" />
              <Stop offset="0.7" stopColor={stopColor} stopOpacity="0.75" />
              <Stop offset="1" stopColor={stopColor} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#grad)" />
        </Svg>
        <View className="z-10 w-full min-w-0 items-center px-4 pb-4 pt-28">
          {sourceBadge ? (
            <SourceBadge badge={sourceBadge} variant="withImage" />
          ) : null}
          <Text
            numberOfLines={2}
            className="max-w-full text-center text-2xl font-bold text-black dark:text-white"
          >
            {displayName}
          </Text>
          <Text
            testID="selected-serving-subtitle"
            className="max-w-full text-center text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {selectedServingSubtitle}
          </Text>
        </View>
      </>
    ) : (
      <>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <Defs>
            <LinearGradient id="gradNoImg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={stopColor} stopOpacity="0" />
              <Stop offset="0.55" stopColor={stopColor} stopOpacity="0.45" />
              <Stop offset="1" stopColor={stopColor} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#gradNoImg)" />
        </Svg>
        <View className="z-10 w-full min-w-0 items-center px-4 pb-4 pt-8">
          <View className="mb-3 h-20 w-20 items-center justify-center rounded-3xl bg-emerald-100 shadow-sm dark:bg-emerald-900/60">
            <Ionicons name={categoryIcon} size={42} color="#059669" />
          </View>
          {categoryTitle || sourceBadge ? (
            <View className="mb-2.5 w-full min-w-0 flex-row flex-wrap items-center justify-center gap-1.5">
              {categoryTitle ? (
                <View className="max-w-full rounded-full bg-emerald-100 px-3 py-1 dark:bg-emerald-900/80">
                  <Text
                    className="text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                    style={{ minWidth: 0, flexShrink: 1, textAlign: "center" }}
                  >
                    {categoryTitle}
                  </Text>
                </View>
              ) : null}
              {sourceBadge ? (
                <SourceBadge badge={sourceBadge} variant="noImage" />
              ) : null}
            </View>
          ) : null}
          <Text
            numberOfLines={3}
            className="max-w-full text-center text-2xl font-bold text-black dark:text-white"
          >
            {displayName}
          </Text>
          <Text
            testID="selected-serving-subtitle"
            className="max-w-full text-center text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {selectedServingSubtitle}
          </Text>
        </View>
      </>
    )}
  </View>
);

export interface FoodMeasurementOption {
  id?: string;
  unit: number;
  description: string;
  description_en?: string;
  description_ar?: string;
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
      <View className="mb-2.5 flex-row items-center justify-between">
        <Text className="text-base font-semibold text-black dark:text-white">
          {t("foods.portions")}
        </Text>
        <Pressable
          onPress={onOpenMeasurement}
          className="rounded-full bg-emerald-600 px-3 py-1"
        >
          <Text className="text-xs font-semibold text-white">
            {t("home.addMeal.MEASUREMENTS.ADD_MEAL")}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      >
        {measurements.map((m, idx) => {
          const optionId = m.id ?? `portion-${idx}`;
          const isSelected = optionId === activePortionId;
          const desc = isArabic
            ? m.description_ar || m.description
            : m.description_en || m.description;
          const hasWeightAlready =
            desc.includes(`(${m.unit}`) || desc.includes(`${m.unit} ${unitG}`);
          const chipLabel = hasWeightAlready
            ? desc
            : `${desc} (${m.unit} ${unitG})`;

          return (
            <Pressable
              key={optionId}
              testID={`portion-chip-${optionId}`}
              onPress={() => onSelectPortion(optionId)}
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
        })}
      </ScrollView>

      <View className="mt-3 flex-row items-center justify-between border-t border-gray-200 pt-3 dark:border-gray-700">
        <View>
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">
            {t("foods.quantityLabel")}
          </Text>
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            {totalWeightText}
          </Text>
        </View>
        <View className="flex-row items-center gap-3">
          <Pressable
            testID="quantity-decrease"
            accessibilityLabel={t("foods.decreaseQuantity")}
            onPress={onDecreaseQuantity}
            className="h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm dark:bg-gray-700"
          >
            <Ionicons
              name="remove"
              size={18}
              color={isDark ? "#F9FAFB" : "#111827"}
            />
          </Pressable>
          <Text
            testID="quantity-value"
            className="min-w-[40px] text-center text-base font-bold text-black dark:text-white"
          >
            {quantityText}
          </Text>
          <Pressable
            testID="quantity-increase"
            accessibilityLabel={t("foods.increaseQuantity")}
            onPress={onIncreaseQuantity}
            className="h-9 w-9 items-center justify-center rounded-full bg-emerald-600 shadow-sm"
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </View>
  );
};

export const FoodDetailMicronutrientsSection: React.FC<{
  title: string;
  groups: { group: MicronutrientGroup; items: ScaledMicronutrient[] }[];
  groupTitleMap: Record<MicronutrientGroup, string>;
  isArabic: boolean;
  isDark: boolean;
  onOpenNutrientDetail: (item: ScaledMicronutrient) => void;
}> = ({
  title,
  groups,
  groupTitleMap,
  isArabic,
  isDark,
  onOpenNutrientDetail,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <Text className="mb-2 mt-5 text-lg font-semibold text-black dark:text-white">
        {title}
      </Text>

      {groups.length > 0 ? (
        <View className="mb-6 flex flex-col gap-4">
          {groups.map(({ group, items }) => {
            const groupAccent = getGroupAccentColor(group, isDark);
            const badgeBgClass = getGroupBadgeBgClass(group);
            const groupHeaderLabel = `${groupTitleMap[group]} (${items.length})`;

            return (
              <View
                key={group}
                testID={`micronutrient-group-${group}`}
                className="rounded-xl bg-gray-100 p-3.5 dark:bg-gray-800"
              >
                <Text className="mb-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
                  {groupHeaderLabel}
                </Text>
                <View className="flex flex-col gap-2">
                  {items.map((item) => {
                    const nutrientName = isArabic ? item.name_ar : item.name_en;
                    const unitText = isArabic ? item.unit_ar : item.unit_en;
                    const amountLabel = unitText
                      ? `${item.amount} ${unitText}`
                      : String(item.amount);
                    const iconSource = getNutrientIconSource(item.iconKey);

                    return (
                      <Pressable
                        key={item.id}
                        testID={`micronutrient-row-${item.id}`}
                        onPress={() => onOpenNutrientDetail(item)}
                        className="flex-row items-center justify-between rounded-xl bg-white px-3 py-2.5 dark:bg-gray-900/70"
                      >
                        <View className="mr-2 min-w-0 flex-1 flex-row items-center gap-2.5">
                          <View
                            className={`h-9 w-9 items-center justify-center rounded-lg ${badgeBgClass}`}
                          >
                            <RNImage
                              source={iconSource}
                              style={{
                                width: 22,
                                height: 22,
                                resizeMode: "contain",
                                tintColor: groupAccent,
                              }}
                            />
                          </View>
                          <Text
                            className="min-w-0 flex-1 text-sm font-medium text-gray-800 dark:text-gray-200"
                            numberOfLines={2}
                          >
                            {nutrientName}
                          </Text>
                        </View>
                        <View className="shrink-0 flex-row items-center gap-1.5">
                          <Text className="text-sm font-bold text-gray-900 dark:text-white">
                            {amountLabel}
                          </Text>
                          <Ionicons
                            name={isArabic ? "chevron-back" : "chevron-forward"}
                            size={16}
                            color={isDark ? "#9CA3AF" : "#6B7280"}
                          />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View className="mb-6 rounded-xl bg-gray-100 p-4 dark:bg-gray-800">
          <Text className="text-sm text-gray-600 dark:text-gray-300">
            {t("foods.noMicronutrients")}
          </Text>
        </View>
      )}
    </>
  );
};
