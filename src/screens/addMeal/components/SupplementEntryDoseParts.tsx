import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { SupplementSectionProps } from "./supplementEntrySectionTypes";

export const SupplementCompoundWeightChoice: React.FC<SupplementSectionProps> = ({
  state,
}) => {
  const { t, selectedCatalog, isCompoundWeight, setIsCompoundWeight } = state;
  return <>
        {/* Elemental vs Compound Salt Toggle (Minerals) */}
        {selectedCatalog.supportsElementalCompound && (
          <View className="gap-2 pt-1">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.elementalModeLabel")}
            </Text>
            <View className="flex-row gap-2">
              <Pressable
                testID="supplements-weight-elemental"
                accessibilityRole="button"
                onPress={() => setIsCompoundWeight(false)}
                className={`flex-1 rounded-lg border px-2.5 py-2 ${
                  !isCompoundWeight
                    ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-center text-xs font-medium ${
                    !isCompoundWeight
                      ? "text-teal-800 dark:text-teal-200"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  {t("supplements.ui.modeElemental")}
                </Text>
              </Pressable>
              <Pressable
                testID="supplements-weight-compound"
                accessibilityRole="button"
                onPress={() => setIsCompoundWeight(true)}
                className={`flex-1 rounded-lg border px-2.5 py-2 ${
                  isCompoundWeight
                    ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-center text-xs font-medium ${
                    isCompoundWeight
                      ? "text-teal-800 dark:text-teal-200"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  {t("supplements.ui.modeCompound")}
                </Text>
              </Pressable>
            </View>
            {selectedCatalog.elementalGuidanceKey && (
              <Text className="text-xs text-gray-500 dark:text-gray-400">
                {t(selectedCatalog.elementalGuidanceKey)}
              </Text>
            )}
          </View>
        )}


  </>;
};

export const SupplementExplicitElementalInput: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, selectedCatalog, entryMode, explicitElementalText, setExplicitElementalText } = state;
  return <>
        {/* Explicit Elemental Hint / Override */}
        {(selectedCatalog.kind === "mineral" || entryMode === "custom") && (
          <View className="gap-1">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.customElementalHintLabel")}
            </Text>
            <TextInput
              testID="supplements-explicit-elemental-input"
              value={explicitElementalText}
              onChangeText={setExplicitElementalText}
              keyboardType="decimal-pad"
              placeholder={
                entryMode === "custom"
                  ? t("supplements.ui.customElementalHintPlaceholder")
                  : t("supplements.ui.explicitElementalPlaceholder", {
                      unit: t(`supplements.units.${selectedCatalog.canonicalUnit}`),
                    })
              }
              placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
              className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </View>
        )}



  </>;
};
