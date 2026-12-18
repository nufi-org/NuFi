import React, { useMemo } from "react";
import { Datum } from "@/src/query/hooks/useFoodSearch";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import Image from "../Image";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "@/src/utils/usdaDatabase";
import {
  computeMacroCalorieShares,
  formatCalorieValue,
  formatMacroValue,
  MACRO_BAR_COLORS,
} from "./macroVisuals";

const FoodListItem = React.memo(
  ({ food, frequency }: { food: Datum; frequency?: number }) => {
    const { t, i18n } = useTranslation();
    const { colorScheme } = useColorScheme();
    const { responsiveSize } = useProportionalScale();

    const isDark = colorScheme === "dark";
    const isRTL = i18n.dir() === "rtl";
    const categoryMeta = getUsdaCategoryInfo(food.categoryId, i18n.language);
    const displayName = localizeFoodDisplayName(food, i18n.language);

    const effectiveFrequency =
      typeof frequency === "number" && frequency > 0
        ? frequency
        : typeof food.historyFrequency === "number" && food.historyFrequency > 0
          ? food.historyFrequency
          : undefined;
    const isHistoryEntry = Boolean(food.fromHistory || effectiveFrequency);

    const shares = useMemo(
      () =>
        computeMacroCalorieShares({
          protein: food.protein,
          carbohydrate: food.carbohydrate,
          fat: food.fat,
        }),
      [food.carbohydrate, food.fat, food.protein],
    );

    const calorieValueText = formatCalorieValue(food.energy);
    const calorieUnitText = t("foods.units.cal");
    const unitG = t("foods.units.g");

    const proteinValueText = `${formatMacroValue(food.protein)} ${unitG}`;
    const carbsValueText = `${formatMacroValue(food.carbohydrate)} ${unitG}`;
    const fatValueText = `${formatMacroValue(food.fat)} ${unitG}`;

    const loggedLabel =
      effectiveFrequency !== undefined
        ? t("foods.preSearch.loggedCount", { count: effectiveFrequency })
        : null;
    const per100gLabel = t("foods.per100gShort");
    const dotSeparator = " · ";

    const thumbSize = responsiveSize(46, { min: 42, max: 54 });
    const categoryIconSize = responsiveSize(22, { min: 20, max: 26 });
    const titleFontSize = responsiveSize(15, { min: 14, max: 17 });
    const titleLineHeight = Math.round(titleFontSize * 1.33);
    const calorieFontSize = responsiveSize(18, { min: 17, max: 21 });

    return (
      <Pressable
        testID={`food-list-item-${food.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}, ${calorieValueText} ${calorieUnitText}`}
        onPress={() => {
          router.push({
            pathname: "/foodDetail",
            params: {
              foodId: food.id,
            },
          });
        }}
        className="w-full px-3 py-1.5"
        style={({ pressed }) => ({
          opacity: pressed ? 0.88 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        })}
      >
        <View
          className={`rounded-2xl border bg-white px-3.5 py-3 dark:bg-zinc-900 ${
            isHistoryEntry
              ? "border-emerald-200/90 dark:border-emerald-900/70"
              : "border-slate-200/80 dark:border-zinc-800"
          }`}
          style={{
            direction: isRTL ? "rtl" : "ltr",
            shadowColor: "#0F172A",
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: isDark ? 0.2 : 0.04,
            shadowRadius: 8,
            elevation: 1,
          }}
        >
          {/* Chunk 1 (Identity + Context) & Chunk 2 (Hero Calorie Anchor) */}
          <View
            className="flex-row items-start"
            style={{
              gap: responsiveSize(12, { min: 10, max: 14 }),
            }}
          >
            {food.image ? (
              <Image
                source={{ uri: food.image }}
                style={{
                  width: thumbSize,
                  height: thumbSize,
                  borderRadius: 12,
                }}
              />
            ) : (
              <View
                className={`items-center justify-center rounded-xl ${
                  isHistoryEntry
                    ? "bg-emerald-50 dark:bg-emerald-950/60"
                    : "bg-slate-100 dark:bg-zinc-800"
                }`}
                style={{ width: thumbSize, height: thumbSize }}
              >
                <Ionicons
                  name={(categoryMeta.icon as any) || "nutrition-outline"}
                  size={categoryIconSize}
                  color={
                    isHistoryEntry
                      ? isDark
                        ? "#34D399"
                        : "#059669"
                      : isDark
                        ? "#94A3B8"
                        : "#475569"
                  }
                />
              </View>
            )}

            <View className="min-w-0 flex-1">
              <Text
                numberOfLines={2}
                className="font-semibold text-slate-900 dark:text-slate-50"
                style={{
                  fontSize: titleFontSize,
                  lineHeight: titleLineHeight,
                  textAlign: isRTL ? "right" : "left",
                }}
              >
                {displayName}
              </Text>

              <Text
                numberOfLines={1}
                className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                style={{ textAlign: isRTL ? "right" : "left" }}
              >
                {categoryMeta.name ? (
                  <Text className="text-slate-500 dark:text-slate-400">
                    {categoryMeta.name}
                  </Text>
                ) : null}
                {categoryMeta.name && (loggedLabel || per100gLabel) ? (
                  <Text className="text-slate-400 dark:text-zinc-500">
                    {dotSeparator}
                  </Text>
                ) : null}
                {loggedLabel ? (
                  <Text className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {loggedLabel}
                  </Text>
                ) : (
                  <Text className="text-slate-400 dark:text-slate-500">
                    {per100gLabel}
                  </Text>
                )}
              </Text>
            </View>

            {/* Trailing Focal Calorie Anchor */}
            <View className="shrink-0 items-end justify-center pt-0.5">
              <Text
                className="font-bold tracking-tight text-slate-900 dark:text-white"
                style={{
                  fontSize: calorieFontSize,
                  lineHeight: calorieFontSize + 4,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {calorieValueText}
              </Text>
              <Text className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {calorieUnitText}
              </Text>
            </View>
          </View>

          {/* Chunk 3: Pre-attentive Macro Caloric Proportion Bar + Aligned Tabular Values */}
          <View className="mt-3">
            <View
              className="w-full flex-row overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800"
              style={{ height: 4 }}
            >
              {shares.hasMacros ? (
                <>
                  {shares.proteinPct > 0 ? (
                    <View
                      style={{
                        width: `${shares.proteinPct}%`,
                        height: 4,
                        backgroundColor: MACRO_BAR_COLORS.protein,
                      }}
                    />
                  ) : null}
                  {shares.carbsPct > 0 ? (
                    <View
                      style={{
                        width: `${shares.carbsPct}%`,
                        height: 4,
                        backgroundColor: MACRO_BAR_COLORS.carbs,
                      }}
                    />
                  ) : null}
                  {shares.fatPct > 0 ? (
                    <View
                      style={{
                        width: `${shares.fatPct}%`,
                        height: 4,
                        backgroundColor: MACRO_BAR_COLORS.fat,
                      }}
                    />
                  ) : null}
                </>
              ) : null}
            </View>

            <View className="mt-2 flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 8,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: MACRO_BAR_COLORS.protein,
                  }}
                />
                <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("foods.macroShort.protein")}
                </Text>
                <Text
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {proteinValueText}
                </Text>
              </View>

              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 8,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: MACRO_BAR_COLORS.carbs,
                  }}
                />
                <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("foods.macroShort.carbs")}
                </Text>
                <Text
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {carbsValueText}
                </Text>
              </View>

              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 8,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: MACRO_BAR_COLORS.fat,
                  }}
                />
                <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("foods.macroShort.fat")}
                </Text>
                <Text
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {fatValueText}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Pressable>
    );
  },
);

FoodListItem.displayName = "FoodListItem";

export default FoodListItem;
