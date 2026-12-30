import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { SupplementSectionProps } from "./supplementEntrySectionTypes";

const SUPPLEMENT_FILTER_LABEL_KEYS = {
  all: "supplements.ui.filterAll",
  vitamin: "supplements.ui.filterVitamins",
  mineral: "supplements.ui.filterMinerals",
} as const;

export const SupplementCustomNameField: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, entryMode, customName, setCustomName, setValidationError } = state;
  return <>
        {entryMode === "custom" && (
          <View className="gap-2">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.customNameLabel")}
            </Text>
            <TextInput
              testID="supplements-custom-name-input"
              value={customName}
              onChangeText={(val) => {
                setCustomName(val);
                setValidationError(null);
              }}
              placeholder={t("supplements.ui.customNamePlaceholder")}
              placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
              className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.customNutrientLabel")}
            </Text>
          </View>
        )}


  </>;
};

export const SupplementSearchAndFilters: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, searchQuery, setSearchQuery, kindFilter, setKindFilter } = state;
  return <>
        <View className="flex-row items-center rounded-lg border border-gray-300 bg-gray-50 px-3 dark:border-gray-700 dark:bg-gray-800">
          <Ionicons
            name="search-outline"
            size={16}
            color={isDark ? "#9CA3AF" : "#6B7280"}
          />
          <TextInput
            testID="supplements-search-input"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t("supplements.ui.searchPlaceholder")}
            placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
            className="flex-1 px-2 py-2 text-sm text-gray-900 dark:text-gray-100"
          />
        </View>

        <View className="flex-row gap-2">
          {(["all", "vitamin", "mineral"] as const).map((filterKey) => {
            const labelKey = SUPPLEMENT_FILTER_LABEL_KEYS[filterKey];
            const active = kindFilter === filterKey;
            return (
              <Pressable
                key={filterKey}
                testID={`supplements-filter-${filterKey}`}
                accessibilityRole="button"
                onPress={() => setKindFilter(filterKey)}
                className={`rounded-lg border px-3 py-1.5 ${
                  active
                    ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    active
                      ? "text-teal-800 dark:text-teal-200"
                      : "text-gray-600 dark:text-gray-300"
                  }`}
                >
                  {t(labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>


  </>;
};

export const SupplementNutrientChoices: React.FC<SupplementSectionProps> = ({
  state,
}) => {
  const { t, filteredCatalog, selectedCatalog, handleSelectCatalogItem } = state;
  return <>
        <View className="flex-row flex-wrap gap-1.5">
          {filteredCatalog.map((item) => {
            const selected = item.nutrientId === selectedCatalog.nutrientId;
            return (
              <Pressable
                key={item.id}
                testID={`supplements-nutrient-${item.nutrientId}`}
                accessibilityRole="button"
                onPress={() => handleSelectCatalogItem(item)}
                className={`rounded-lg border px-2.5 py-1.5 ${
                  selected
                    ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    selected
                      ? "text-white dark:text-gray-950"
                      : "text-gray-800 dark:text-gray-200"
                  }`}
                >
                  {t(item.nameKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>

  </>;
};
