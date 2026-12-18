import ScreenView from "@/src/components/ScreenView";
import useFoodDetails from "@/src/query/hooks/useFoodDetails";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  ImageSourcePropType,
  Pressable,
  Image as RNImage,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Defs, LinearGradient, Rect, Stop, Svg } from "react-native-svg";
import { IconColors } from "@/src/constants/Colors";
import {
  CarbsIcon,
  EnergyIcon,
  FatIcon,
  ProteinIcon,
} from "@/src/assets/icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";
import {
  buildDynamicMicronutrients,
  computeScaledMacros,
  type MicronutrientGroup,
  type ScaledMicronutrient,
} from "@/src/utils/micronutrients";
import {
  getGroupAccentColor,
  getGroupBadgeBgClass,
  getNutrientIconSource,
} from "./nutrientIcons";

const InfoCard = ({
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
  const formattedValue = `${value} ${unit}`;
  return (
    <Animated.View entering={FadeIn.delay(delay)} className="flex-1">
      <Pressable
        onPress={onPress}
        className="items-center justify-center rounded-xl bg-gray-100 p-2.5 dark:bg-gray-800"
      >
        <RNImage
          source={icon}
          className="h-8 w-8"
          style={{ width: 32, height: 32, tintColor: iconColor }}
        />
        <View className="mt-1 items-center justify-center">
          <Text
            numberOfLines={1}
            className="text-xs font-semibold text-gray-500 dark:text-gray-400"
          >
            {title}
          </Text>
          <Text
            numberOfLines={1}
            className="text-base font-extrabold text-black dark:text-white"
          >
            {formattedValue}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
};

const Row = ({ children }: { children: React.ReactNode }) => (
  <View className="flex flex-row justify-between gap-2">{children}</View>
);

function roundWeightGrams(grams: number): number {
  if (!Number.isFinite(grams) || grams <= 0) return 100;
  return Math.round(grams * 10) / 10;
}

const FoodDetail = () => {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language?.startsWith("ar");
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const stopColor = isDark ? "#000000" : "#ffffff";

  const { foodId: rawFoodId } = useLocalSearchParams<{
    foodId: string | string[];
  }>();
  const foodId = Array.isArray(rawFoodId) ? rawFoodId[0] : rawFoodId;
  const { foodDetails, isLoading } = useFoodDetails(foodId);

  const [servingState, setServingState] = useState<{
    foodId?: string;
    portionId: string;
    quantity: number;
  }>({
    foodId,
    portionId: "default-100g",
    quantity: 1,
  });

  const isSameFood = servingState.foodId === foodId;
  const selectedPortionId = isSameFood ? servingState.portionId : "default-100g";
  const quantity = isSameFood ? servingState.quantity : 1;

  const measurements = useMemo(() => {
    const raw = foodDetails?.measurements ?? [];
    const has100g = raw.some(
      (m) => m.id === "default-100g" || Math.abs(m.unit - 100) < 0.01,
    );
    if (has100g) {
      return raw;
    }
    return [
      ...raw,
      {
        id: "default-100g",
        type: "serving",
        unit: 100,
        description: t("foods.standard100g"),
        description_en: "100 g standard serving",
        description_ar: "حصة قياسية (100 غ)",
      },
    ];
  }, [foodDetails?.measurements, t]);

  const activeMeasurement = useMemo(() => {
    if (measurements.length === 0) {
      return {
        id: "default-100g",
        type: "serving",
        unit: 100,
        description: t("foods.standard100g"),
        description_en: "100 g standard serving",
        description_ar: "حصة قياسية (100 غ)",
      };
    }
    return (
      measurements.find((m, idx) => (m.id ?? `portion-${idx}`) === selectedPortionId) ??
      measurements.find((m) => m.id === "default-100g") ??
      measurements[0]
    );
  }, [measurements, selectedPortionId, t]);

  const selectedWeightGrams = useMemo(
    () => roundWeightGrams((activeMeasurement.unit || 100) * quantity),
    [activeMeasurement.unit, quantity],
  );

  const scaledMacros = useMemo(
    () => computeScaledMacros(foodDetails, selectedWeightGrams),
    [foodDetails, selectedWeightGrams],
  );

  const micronutrientGroups = useMemo(
    () => buildDynamicMicronutrients(foodDetails, selectedWeightGrams),
    [foodDetails, selectedWeightGrams],
  );

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  const categoryInfo = getUsdaCategoryInfo(
    foodDetails?.category_id ?? foodDetails?.wweia_category_number,
    i18n.language,
  );
  const displayName = isArabic
    ? foodDetails?.name_ar || foodDetails?.name || foodDetails?.foodName || ""
    : foodDetails?.name_en || foodDetails?.name || foodDetails?.foodName || "";

  const categoryTitle = isArabic
    ? foodDetails?.category_ar ||
      categoryInfo.name ||
      foodDetails?.category_description
    : foodDetails?.category_description ||
      categoryInfo.name ||
      foodDetails?.category_ar;

  const mainDesc = isArabic
    ? foodDetails?.main_food_description_ar || foodDetails?.main_food_description
    : foodDetails?.main_food_description || foodDetails?.main_food_description_ar;

  const foodSource = foodDetails?.food_source;
  const sourceBadgeLabel =
    foodSource === "foundation"
      ? t("foods.sources.foundation")
      : foodSource === "fndds"
        ? t("foods.sources.fndds")
        : foodSource === "sr_legacy"
          ? t("foods.sources.srLegacy")
          : null;
  const isFoundationSource = foodSource === "foundation";
  const isFnddsSource = foodSource === "fndds";

  const macroCards = [
    {
      id: "calories",
      title: t("foods.nutrients.calories"),
      value: scaledMacros.calories,
      unit: t("foods.units.cal"),
      icon: EnergyIcon,
      iconColor: IconColors.energy,
    },
    {
      id: "protein",
      title: t("foods.nutrients.protein"),
      value: scaledMacros.protein,
      unit: t("foods.units.g"),
      icon: ProteinIcon,
      iconColor: IconColors.protein,
    },
    {
      id: "carbs",
      title: t("foods.nutrients.carbs"),
      value: scaledMacros.carbohydrate,
      unit: t("foods.units.g"),
      icon: CarbsIcon,
      iconColor: IconColors.carbohydrate,
    },
    {
      id: "fat",
      title: t("foods.nutrients.fat"),
      value: scaledMacros.fat,
      unit: t("foods.units.g"),
      icon: FatIcon,
      iconColor: IconColors.fat,
    },
  ];

  const groupTitleMap: Record<MicronutrientGroup, string> = {
    vitamin: t("foods.vitamins"),
    mineral: t("foods.minerals"),
    carbohydrate: t("foods.carbohydratesAndSugars"),
    fatty_acid: t("foods.fattyAcids"),
    amino_acid: t("foods.aminoAcids"),
    other: t("foods.otherNutrients"),
  };

  const selectedServingSubtitle = t("foods.selectedServing", {
    weight: selectedWeightGrams,
  });

  const handleOpenNutrientDetail = (item: ScaledMicronutrient) => {
    router.push({
      pathname: "/nutritionDetail",
      params: {
        foodId: foodId ?? "",
        nutrientId: item.nutritionInfoKey ?? String(item.id),
        usdaNutrientId: String(item.id),
        nameEn: item.name_en,
        nameAr: item.name_ar,
        amount: String(item.amount),
        unitEn: item.unit_en,
        unitAr: item.unit_ar,
        group: item.group,
        weightGrams: String(selectedWeightGrams),
      },
    });
  };

  const handleDecreaseQuantity = () => {
    const nextQty = Math.max(0.5, Math.round((quantity - 0.5) * 10) / 10);
    setServingState({
      foodId,
      portionId: selectedPortionId,
      quantity: nextQty,
    });
  };

  const handleIncreaseQuantity = () => {
    const nextQty = Math.min(20, Math.round((quantity + 0.5) * 10) / 10);
    setServingState({
      foodId,
      portionId: selectedPortionId,
      quantity: nextQty,
    });
  };

  const totalWeightText = `${t("foods.totalWeight")}: ${selectedWeightGrams} ${t("foods.units.g")}`;
  const quantityText = String(quantity);

  const totalNonZeroCount = micronutrientGroups.reduce(
    (sum, g) => sum + g.items.length,
    0,
  );
  const microSectionTitle =
    totalNonZeroCount > 0
      ? `${t("foods.microNutrients")} (${totalNonZeroCount})`
      : t("foods.microNutrients");

  return (
    <ScreenView scrollable>
      <View className="min-h-64 justify-end overflow-hidden bg-emerald-50 dark:bg-emerald-950/30">
        {foodDetails?.highResImage ? (
          <>
            <Image
              source={{
                uri: foodDetails.highResImage,
              }}
              style={{ width: "100%", height: "100%", position: "absolute" }}
              transition={{
                duration: 300,
                effect: "cross-dissolve",
              }}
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
            <View className="z-10 px-4 pb-4 pt-28 items-center">
              {sourceBadgeLabel ? (
                <View
                  testID="food-source-badge"
                  className={
                    isFoundationSource
                      ? "mb-2 flex-row items-center gap-1 rounded-full bg-sky-100/90 px-2.5 py-0.5 dark:bg-sky-900/70"
                      : isFnddsSource
                        ? "mb-2 flex-row items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 dark:bg-amber-900/70"
                        : "mb-2 flex-row items-center gap-1 rounded-full bg-gray-200/85 px-2.5 py-0.5 dark:bg-gray-800/85"
                  }
                >
                  <Ionicons
                    name={
                      isFoundationSource
                        ? "shield-checkmark-outline"
                        : isFnddsSource
                          ? "restaurant-outline"
                          : "library-outline"
                    }
                    size={12}
                    color={
                      isFoundationSource
                        ? isDark
                          ? "#7DD3FC"
                          : "#0369A1"
                        : isFnddsSource
                          ? isDark
                            ? "#FCD34D"
                            : "#B45309"
                          : isDark
                            ? "#D1D5DB"
                            : "#4B5563"
                    }
                  />
                  <Text
                    className={
                      isFoundationSource
                        ? "text-[11px] font-semibold text-sky-800 dark:text-sky-200"
                        : isFnddsSource
                          ? "text-[11px] font-semibold text-amber-800 dark:text-amber-200"
                          : "text-[11px] font-medium text-gray-700 dark:text-gray-300"
                    }
                  >
                    {sourceBadgeLabel}
                  </Text>
                </View>
              ) : null}
              <Text
                numberOfLines={2}
                className="text-center text-2xl font-bold text-black dark:text-white"
              >
                {displayName}
              </Text>
              <Text
                testID="selected-serving-subtitle"
                className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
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
            <View className="z-10 w-full items-center px-4 pb-4 pt-8">
              <View className="mb-3 h-20 w-20 items-center justify-center rounded-3xl bg-emerald-100 shadow-sm dark:bg-emerald-900/60">
                <Ionicons
                  name={(categoryInfo.icon as keyof typeof Ionicons.glyphMap) || "nutrition"}
                  size={42}
                  color="#059669"
                />
              </View>
              {categoryTitle || sourceBadgeLabel ? (
                <View className="mb-2.5 flex-row flex-wrap items-center justify-center gap-1.5">
                  {categoryTitle ? (
                    <View className="rounded-full bg-emerald-100 px-3 py-1 dark:bg-emerald-900/80">
                      <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                        {categoryTitle}
                      </Text>
                    </View>
                  ) : null}
                  {sourceBadgeLabel ? (
                    <View
                      testID="food-source-badge"
                      className={
                        isFoundationSource
                          ? "flex-row items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 dark:bg-sky-900/60"
                          : isFnddsSource
                            ? "flex-row items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-900/60"
                            : "flex-row items-center gap-1 rounded-full bg-gray-200/80 px-2.5 py-1 dark:bg-gray-800"
                      }
                    >
                      <Ionicons
                        name={
                          isFoundationSource
                            ? "shield-checkmark-outline"
                            : isFnddsSource
                              ? "restaurant-outline"
                              : "library-outline"
                        }
                        size={12}
                        color={
                          isFoundationSource
                            ? isDark
                              ? "#7DD3FC"
                              : "#0369A1"
                            : isFnddsSource
                              ? isDark
                                ? "#FCD34D"
                                : "#B45309"
                              : isDark
                                ? "#D1D5DB"
                                : "#4B5563"
                        }
                      />
                      <Text
                        className={
                          isFoundationSource
                            ? "text-xs font-semibold text-sky-800 dark:text-sky-200"
                            : isFnddsSource
                              ? "text-xs font-semibold text-amber-800 dark:text-amber-200"
                              : "text-xs font-medium text-gray-700 dark:text-gray-300"
                        }
                      >
                        {sourceBadgeLabel}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              <Text
                numberOfLines={3}
                className="text-center text-2xl font-bold text-black dark:text-white"
              >
                {displayName}
              </Text>
              <Text
                testID="selected-serving-subtitle"
                className="mt-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                {selectedServingSubtitle}
              </Text>
            </View>
          </>
        )}
      </View>

      <View
        className="flex-1 p-4"
        style={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
      >
        <Text className="mb-2 text-lg font-semibold text-black dark:text-white">
          {t("foods.macroNutrients")}
        </Text>
        <Row>
          {macroCards.map((card, index) => (
            <InfoCard
              key={card.id}
              title={card.title}
              value={card.value}
              unit={card.unit}
              icon={card.icon}
              iconColor={card.iconColor}
              delay={100 + (index + 1) * 75}
              onPress={() => {
                router.push({
                  pathname: "/nutritionDetail",
                  params: {
                    foodId: foodId ?? "",
                    nutrientId: card.id,
                    amount: String(card.value),
                    unitEn: card.unit,
                    unitAr: card.unit,
                    weightGrams: String(selectedWeightGrams),
                  },
                });
              }}
            />
          ))}
        </Row>

        <View className="mt-4 rounded-xl bg-gray-100 p-3.5 dark:bg-gray-800">
          <View className="mb-2.5 flex-row items-center justify-between">
            <Text className="text-base font-semibold text-black dark:text-white">
              {t("foods.portions")}
            </Text>
            <Pressable
              onPress={() => {
                router.push({
                  pathname: "/measurement",
                  params: { food: foodId ?? "" },
                });
              }}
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
              const isSelected = optionId === (activeMeasurement.id ?? "default-100g");
              const desc = isArabic
                ? m.description_ar || m.description
                : m.description_en || m.description;
              const unitG = t("foods.units.g");
              const hasWeightAlready =
                desc.includes(`(${m.unit}`) || desc.includes(`${m.unit} ${unitG}`);
              const chipLabel = hasWeightAlready
                ? desc
                : `${desc} (${m.unit} ${unitG})`;

              return (
                <Pressable
                  key={optionId}
                  testID={`portion-chip-${optionId}`}
                  onPress={() =>
                    setServingState({
                      foodId,
                      portionId: optionId,
                      quantity,
                    })
                  }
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
                onPress={handleDecreaseQuantity}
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
                onPress={handleIncreaseQuantity}
                className="h-9 w-9 items-center justify-center rounded-full bg-emerald-600 shadow-sm"
              >
                <Ionicons name="add" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>

        <Text className="mb-2 mt-5 text-lg font-semibold text-black dark:text-white">
          {t("foods.detail")}
        </Text>
        <View className="flex flex-col gap-1 rounded-xl bg-gray-100 p-4 dark:bg-gray-800">
          {categoryTitle ? (
            <Text className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {categoryTitle}
            </Text>
          ) : null}
          <Text className="text-sm text-gray-800 dark:text-gray-300">
            {mainDesc || displayName}
          </Text>
        </View>

        <Text className="mb-2 mt-5 text-lg font-semibold text-black dark:text-white">
          {microSectionTitle}
        </Text>

        {micronutrientGroups.length > 0 ? (
          <View className="mb-6 flex flex-col gap-4">
            {micronutrientGroups.map(({ group, items }) => {
              const groupAccent = getGroupAccentColor(group, isDark);
              const badgeBgClass = getGroupBadgeBgClass(group);
              const groupHeaderText = `${groupTitleMap[group]} (${items.length})`;

              return (
                <View
                  key={group}
                  testID={`micronutrient-group-${group}`}
                  className="rounded-xl bg-gray-100 p-3.5 dark:bg-gray-800"
                >
                  <Text className="mb-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
                    {groupHeaderText}
                  </Text>
                  <View className="flex flex-col gap-2">
                    {items.map((item) => {
                      const nutrientName = isArabic
                        ? item.name_ar
                        : item.name_en;
                      const unitText = isArabic ? item.unit_ar : item.unit_en;
                      const amountLabel = unitText
                        ? `${item.amount} ${unitText}`
                        : String(item.amount);
                      const iconSource = getNutrientIconSource(item.iconKey);

                      return (
                        <Pressable
                          key={item.id}
                          testID={`micronutrient-row-${item.id}`}
                          onPress={() => handleOpenNutrientDetail(item)}
                          className="flex-row items-center justify-between rounded-xl bg-white px-3 py-2.5 dark:bg-gray-900/70"
                        >
                          <View className="mr-2 flex-1 flex-row items-center gap-2.5">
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
                              className="flex-1 text-sm font-medium text-gray-800 dark:text-gray-200"
                              numberOfLines={2}
                            >
                              {nutrientName}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1.5">
                            <Text className="text-sm font-bold text-gray-900 dark:text-white">
                              {amountLabel}
                            </Text>
                            <Ionicons
                              name={
                                isArabic ? "chevron-back" : "chevron-forward"
                              }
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
      </View>
    </ScreenView>
  );
};

export default FoodDetail;
