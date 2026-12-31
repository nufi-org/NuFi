import React from "react";
import { Text, View } from "react-native";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";
import { formatCaloriesWithUnit } from "./formatting";

export const MealPreviewCard: React.FC<{
  draft: EditMealItemDraftController;
}> = ({ draft }) => {
  const { t, isRTL, localizedItem, modeTokens } = draft;

  return (
    <View
      className="rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-800/70"
      style={{
        paddingHorizontal: modeTokens.spacing.md,
        paddingVertical: modeTokens.spacing.sm,
        direction: isRTL ? "rtl" : "ltr",
      }}
    >
      <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
        {t("daySummary.previewLabel")}
      </Text>
      {localizedItem.isSupplement ? (
        <View className="mt-1 gap-0.5">
          <Text className="text-sm font-bold text-teal-700 dark:text-teal-300">
            {localizedItem.rightBadgeText ??
              localizedItem.mealsListDescription}
          </Text>
          {!!localizedItem.mainDescription && (
            <Text className="text-xs text-gray-600 dark:text-gray-300">
              {localizedItem.mainDescription}
            </Text>
          )}
        </View>
      ) : (
        <View className="mt-1 flex-row flex-wrap items-center justify-between gap-2">
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="shrink-0 text-sm font-bold text-gray-900 dark:text-white"
          >
            {formatCaloriesWithUnit(localizedItem.scaledCalories, t)}
          </Text>
          <Text
            style={{
              minWidth: 0,
              flexShrink: 1,
              fontVariant: ["tabular-nums"],
              textAlign: isRTL ? "left" : "right",
            }}
            className="min-w-0 shrink text-xs font-medium text-gray-600 dark:text-gray-300"
          >
            {t("daySummary.macrosLine", {
              protein: draft.scaledProtein,
              carbs: draft.scaledCarbs,
              fat: draft.scaledFat,
            })}
          </Text>
        </View>
      )}
    </View>
  );
};
