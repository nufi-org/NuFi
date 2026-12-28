import React, { useMemo } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  FoodCategoryFilterOption,
  isArabicLanguage,
} from "@/src/utils/usdaDatabase";

type FoodCategoryFilterModalProps = {
  visible: boolean;
  onClose: () => void;
  categories: FoodCategoryFilterOption[];
  excludedCategoryIds: number[];
  onToggleCategory: (categoryId: number) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
};

const FoodCategoryFilterModal = ({
  visible,
  onClose,
  categories,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAll,
  onClearAll,
}: FoodCategoryFilterModalProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const isDark = colorScheme === "dark";
  const isArabic = isArabicLanguage(i18n.language);
  const isRTL = i18n.dir() === "rtl";

  const excludedSet = useMemo(
    () => new Set(excludedCategoryIds),
    [excludedCategoryIds],
  );

  const selectedCount = useMemo(
    () => categories.filter((c) => !excludedSet.has(c.id)).length,
    [categories, excludedSet],
  );

  const iconBoxSize = responsiveSize(36, { min: 32, max: 42 });
  const checkBoxSize = responsiveSize(24, { min: 22, max: 28 });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        className="flex-1 items-center justify-center px-4 py-6"
        style={{
          backgroundColor: isDark ? "rgba(0,0,0,0.72)" : "rgba(15,23,42,0.48)",
        }}
      >
        <Pressable
          onPress={onClose}
          accessibilityLabel={t("foods.search.done")}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          }}
        />

        <View
          testID="foods-category-filter-modal"
          className="w-full overflow-hidden rounded-3xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
          style={{
            maxWidth: 480,
            maxHeight: "82%",
            direction: isRTL ? "rtl" : "ltr",
            shadowColor: "#000000",
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: isDark ? 0.45 : 0.16,
            shadowRadius: 24,
            elevation: 12,
          }}
        >
          {/* Header */}
          <View className="border-b border-gray-100 px-5 pb-3 pt-4 dark:border-gray-800">
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-1 flex-row items-center gap-2.5">
                <View
                  className="items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950"
                  style={{ width: iconBoxSize, height: iconBoxSize }}
                >
                  <Ionicons
                    name="options-outline"
                    size={responsiveSize(20, { min: 18, max: 22 })}
                    color="#10B981"
                  />
                </View>
                <View className="min-w-0 flex-1">
                  <Text
                    className="text-base font-bold text-gray-900 dark:text-white"
                    style={{ textAlign: isRTL ? "right" : "left" }}
                  >
                    {t("foods.search.filterTitle")}
                  </Text>
                  <Text
                    className="mt-0.5 text-xs text-gray-500 dark:text-gray-400"
                    style={{ textAlign: isRTL ? "right" : "left" }}
                  >
                    {t("foods.search.filterSubtitle")}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={onClose}
                testID="foods-category-filter-close-btn"
                accessibilityRole="button"
                accessibilityLabel={t("foods.search.done")}
                className="shrink-0 items-center justify-center rounded-full bg-gray-100 p-2 dark:bg-gray-800"
              >
                <Ionicons
                  name="close"
                  size={responsiveSize(18, { min: 16, max: 22 })}
                  color={isDark ? "#D1D5DB" : "#4B5563"}
                />
              </Pressable>
            </View>

            {/* Count & Quick Actions */}
            <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
              <View className="min-w-0 rounded-lg bg-emerald-50 px-2.5 py-1 dark:bg-emerald-950/70">
                <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300" style={{ flexShrink: 1 }}>
                  {t("foods.search.activeCount", {
                    selected: selectedCount,
                    total: categories.length,
                  })}
                </Text>
              </View>

              <View className="min-w-0 flex-row flex-wrap items-center gap-2">
                <Pressable
                  onPress={onSelectAll}
                  testID="foods-category-select-all-btn"
                  accessibilityRole="button"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 dark:border-emerald-800 dark:bg-emerald-950/50"
                >
                  <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {t("foods.search.selectAll")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={onClearAll}
                  testID="foods-category-clear-all-btn"
                  accessibilityRole="button"
                  className="rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1 dark:border-gray-700 dark:bg-gray-800"
                >
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    {t("foods.search.deselectAll")}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>

          {/* Categories List */}
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              gap: 6,
            }}
            showsVerticalScrollIndicator
          >
            {categories.map((category) => {
              const isChecked = !excludedSet.has(category.id);
              const label = isArabic ? category.ar : category.en;

              return (
                <Pressable
                  key={category.id}
                  onPress={() => onToggleCategory(category.id)}
                  testID={`food-category-option-${category.id}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isChecked }}
                  accessibilityLabel={label}
                  className={`flex-row items-center justify-between rounded-2xl border px-3 py-2.5 ${
                    isChecked
                      ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/80 dark:bg-emerald-950/30"
                      : "border-gray-200 bg-gray-50/70 opacity-75 dark:border-gray-800 dark:bg-gray-800/40"
                  }`}
                >
                  <View className="flex-1 flex-row items-center gap-3">
                    <View
                      className={`items-center justify-center rounded-xl ${
                        isChecked
                          ? "bg-emerald-100 dark:bg-emerald-900/70"
                          : "bg-gray-200/80 dark:bg-gray-800"
                      }`}
                      style={{ width: iconBoxSize, height: iconBoxSize }}
                    >
                      <Ionicons
                        name={(category.icon as any) || "nutrition-outline"}
                        size={responsiveSize(19, { min: 17, max: 22 })}
                        color={
                          isChecked
                            ? "#10B981"
                            : isDark
                              ? "#6B7280"
                              : "#9CA3AF"
                        }
                      />
                    </View>

                    <View className="flex-1">
                      <Text
                        numberOfLines={2}
                        className={`text-sm font-semibold ${
                          isChecked
                            ? "text-gray-900 dark:text-white"
                            : "text-gray-500 dark:text-gray-400"
                        }`}
                        style={{ textAlign: isRTL ? "right" : "left" }}
                      >
                        {label}
                      </Text>
                      {category.count > 0 ? (
                        <Text
                          className="mt-0.5 text-xs text-gray-500 dark:text-gray-400"
                          style={{ textAlign: isRTL ? "right" : "left" }}
                        >
                          {t("foods.search.itemsCount", {
                            count: category.count,
                          })}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <View
                    testID={`food-category-check-${category.id}`}
                    className={`items-center justify-center rounded-lg border ${
                      isChecked
                        ? "border-emerald-500 bg-emerald-500"
                        : "border-gray-300 bg-transparent dark:border-gray-600"
                    }`}
                    style={{
                      width: checkBoxSize,
                      height: checkBoxSize,
                      marginStart: 10,
                    }}
                  >
                    {isChecked ? (
                      <Ionicons
                        name="checkmark"
                        size={responsiveSize(15, { min: 13, max: 18 })}
                        color="#FFFFFF"
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Footer */}
          <View className="border-t border-gray-100 px-5 py-3 dark:border-gray-800">
            <Pressable
              onPress={onClose}
              testID="foods-category-filter-done-btn"
              accessibilityRole="button"
              className="items-center justify-center rounded-2xl bg-emerald-600 py-3 active:bg-emerald-700"
            >
              <Text className="text-sm font-bold text-white">
                {t("foods.search.done")}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default FoodCategoryFilterModal;
