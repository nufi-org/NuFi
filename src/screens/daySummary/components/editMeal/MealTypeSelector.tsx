import React from "react";
import { Pressable, Text, View } from "react-native";
import { resolveMealSlotLabel } from "@/src/utils/nutritionSystem";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

const MealTypeOption: React.FC<{
  mealTime: EditMealItemDraftController["draftMealTime"];
  selected: boolean;
  disabled: boolean;
  draft: EditMealItemDraftController;
  minHeight: number;
  paddingHorizontal: number;
  paddingVertical: number;
}> = ({ mealTime, selected, disabled, draft, minHeight, paddingHorizontal, paddingVertical }) => (
  <Pressable
    testID={`edit-meal-type-${mealTime}`}
    accessibilityRole="button"
    accessibilityState={{ selected, disabled }}
    disabled={disabled}
    onPress={() => draft.setDraftMealTime(mealTime)}
    style={{
      minWidth: "47%",
      maxWidth: "100%",
      flexGrow: 1,
      minHeight,
      paddingHorizontal,
      paddingVertical,
    }}
    className={`items-center justify-center rounded-xl border ${
      selected
        ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
        : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
    }`}
  >
    <Text
      className={`text-center text-xs font-bold ${
        selected
          ? "text-emerald-800 dark:text-emerald-200"
          : "text-gray-700 dark:text-gray-300"
      }`}
    >
      {resolveMealSlotLabel({
        mealTime,
        orderedMainSlots: draft.orderedMainSlots,
        t: draft.t,
        variant: "full",
      })}
    </Text>
  </Pressable>
);

export const MealTypeSelector: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, modeTokens } = draft;
  const actionMinHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  return (
    <View style={{ gap: modeTokens.spacing.sm }}>
      <Text
        className="font-semibold text-gray-700 dark:text-gray-300"
        style={{ fontSize: Math.max(11, Math.round(12 * modeTokens.fontScale)) }}
      >
        {t("daySummary.mealTypeLabel")}
      </Text>
      <View className="flex-row flex-wrap" style={{ gap: modeTokens.spacing.sm }}>
        {draft.mealTypeOptions.map((mt) => (
          <MealTypeOption
            key={mt}
            mealTime={mt}
            selected={draft.draftMealTime === mt}
            disabled={isPending}
            draft={draft}
            minHeight={actionMinHeight}
            paddingHorizontal={modeTokens.spacing.md}
            paddingVertical={modeTokens.spacing.sm}
          />
        ))}
      </View>
    </View>
  );
};
