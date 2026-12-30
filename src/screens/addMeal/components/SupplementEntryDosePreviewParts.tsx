import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { SupplementSectionProps } from "./supplementEntrySectionTypes";

export const SupplementNormalizedPreview: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, dosePreview, ulScopeLabel } = state;
  return <>
        {/* Pure Normalized Preview & NIH ODS UL Guidance */}
        <View className="gap-1 rounded-lg bg-gray-50 p-2.5 dark:bg-gray-800/70">
          <Text
            testID="supplements-converted-preview"
            className="text-xs font-semibold text-gray-800 dark:text-gray-100"
          >
            {t("supplements.ui.convertedPreview", {
              amount: dosePreview.canonicalAmount,
              unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
            })}
          </Text>
          {selectedCatalog.kind === "mineral" &&
            dosePreview.elementalAmount !== null && (
              <Text className="text-xs text-gray-600 dark:text-gray-300">
                {t("supplements.ui.elementalPreview", {
                  amount: dosePreview.elementalAmount,
                  unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
                })}
              </Text>
            )}
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            {selectedCatalog.supplementUl.amount !== null
              ? t("supplements.ui.ulLimitHint", {
                  scope: ulScopeLabel,
                  amount: selectedCatalog.supplementUl.amount,
                  unit: t(
                    `supplements.units.${selectedCatalog.supplementUl.unit}`,
                  ),
                })
              : t("supplements.ui.ulNoneHint")}
          </Text>
        </View>


  </>;
};

export const SupplementDoseLimitWarnings: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, dosePreview } = state;
  return <>
        {dosePreview.ulExceeded && dosePreview.supplementUl !== null && (
          <View
            testID="supplements-ul-exceeded-banner"
            className="flex-row items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-2.5 dark:border-red-800 dark:bg-red-950/50"
          >
            <Ionicons
              name="warning-outline"
              size={16}
              color={isDark ? "#F87171" : "#DC2626"}
            />
            <Text className="flex-1 text-xs font-medium text-red-700 dark:text-red-200">
              {t("supplements.ui.ulExceededWarning", {
                ul: dosePreview.supplementUl,
                unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
              })}
            </Text>
          </View>
        )}

        {dosePreview.ulApproaching && dosePreview.supplementUl !== null && (
          <View
            testID="supplements-ul-approaching-banner"
            className="flex-row items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 dark:border-amber-800 dark:bg-amber-950/50"
          >
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={isDark ? "#FBBF24" : "#D97706"}
            />
            <Text className="flex-1 text-xs font-medium text-amber-800 dark:text-amber-200">
              {t("supplements.ui.ulApproachingWarning", {
                ul: dosePreview.supplementUl,
                unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
              })}
            </Text>
          </View>
        )}


  </>;
};

export const SupplementAddToQueueButton: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
  compactMinH,
}) => {
  const { t, handleAddToQueue } = state;
  return <>
        <Pressable
          testID="supplements-add-queue-btn"
          accessibilityRole="button"
          onPress={handleAddToQueue}
          style={{ minHeight: compactMinH }}
          className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 dark:bg-teal-500"
        >
          <Ionicons
            name="add-circle-outline"
            size={18}
            color={isDark ? "#030712" : "#FFFFFF"}
          />
          <Text
            className={`text-sm font-semibold ${
              isDark ? "text-gray-950" : "text-white"
            }`}
          >
            {t("supplements.ui.addToQueueBtn")}
          </Text>
        </Pressable>


  </>;
};
