import React from "react";
import { Pressable, Text, View } from "react-native";
import type { SupplementSectionProps } from "./supplementEntrySectionTypes";

export const SupplementContextOptions: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => (
  <>
    <SupplementAbsorptionNote state={state} isDark={isDark} />
    <SupplementFolateTiming state={state} isDark={isDark} />
    <SupplementVitaminEVariant state={state} isDark={isDark} />
    <SupplementVitaminAVariant state={state} isDark={isDark} />
  </>
);

const SupplementAbsorptionNote: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, activeForm } = state;
  return <>{activeForm?.absorptionNoteKey && (
          <View className="rounded-lg bg-blue-50/80 px-2.5 py-2 dark:bg-blue-950/40">
            <Text className="text-xs text-blue-800 dark:text-blue-200">
              {t(activeForm.absorptionNoteKey)}
            </Text>
          </View>
        )}</>;
};

const SupplementFolateTiming: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, activeForm, folateTakenWithFood, setFolateTakenWithFood } = state;
  return <>
        {/* Folate Food vs Fasted DFE Timing */}
        {selectedCatalog.nutrientId === "folate" &&
          activeForm?.id === "folic_acid" && (
            <View className="gap-1.5">
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("supplements.ui.folateContextLabel")}
              </Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFolateTakenWithFood(true)}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    folateTakenWithFood
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text
                    className={`text-center text-xs font-medium ${
                      folateTakenWithFood
                        ? "text-teal-800 dark:text-teal-200"
                        : "text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    {t("supplements.ui.folateWithFood")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFolateTakenWithFood(false)}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    !folateTakenWithFood
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text
                    className={`text-center text-xs font-medium ${
                      !folateTakenWithFood
                        ? "text-teal-800 dark:text-teal-200"
                        : "text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    {t("supplements.ui.folateFasted")}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}


  </>;
};

const SupplementVitaminEVariant: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, entryMode, vitaminEVariant, setVitaminEVariant } = state;
  return <>
        {/* Vitamin E Isomer (Natural vs Synthetic) */}
        {selectedCatalog.nutrientId === "vitamin_e" &&
          entryMode === "custom" && (
            <View className="gap-1.5">
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("supplements.ui.vitEVariantLabel")}
              </Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminEVariant("natural")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminEVariant === "natural"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitENatural")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminEVariant("synthetic")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminEVariant === "synthetic"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitESynthetic")}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}


  </>;
};

const SupplementVitaminAVariant: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, entryMode, vitaminAVariant, setVitaminAVariant } = state;
  return <>
        {/* Vitamin A Retinol vs Beta-Carotene in Custom Mode */}
        {selectedCatalog.nutrientId === "vitamin_a" &&
          entryMode === "custom" && (
            <View className="gap-1.5">
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("supplements.ui.vitAVariantLabel")}
              </Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminAVariant("retinol")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminAVariant === "retinol"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitARetinol")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminAVariant("beta_carotene")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminAVariant === "beta_carotene"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitABetaCarotene")}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}


  </>;
};
