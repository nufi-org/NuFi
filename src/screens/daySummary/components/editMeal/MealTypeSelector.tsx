import React from "react";
import { Pressable, Text, View } from "react-native";
import { resolveMealSlotLabel } from "@/src/utils/nutritionSystem";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

const MealTypeOption: React.FC<{
  mealTime: EditMealItemDraftController["draftMealTime"];
  selected: boolean;
  disabled: boolean;
  draft: EditMealItemDraftController;
}> = ({ mealTime, selected, disabled, draft }) => (
  <Pressable
    testID={`edit-meal-type-${mealTime}`}
    accessibilityRole="button"
    accessibilityState={{ selected, disabled }}
    disabled={disabled}
    onPress={() => draft.setDraftMealTime(mealTime)}
    style={{ minWidth: "47%", maxWidth: "100%", flexGrow: 1 }}
    className={`items-center justify-center rounded-xl border px-3 py-2.5 ${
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
  const { t } = draft;
  return (
    <View className="gap-2">
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
        {t("daySummary.mealTypeLabel")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {draft.mealTypeOptions.map((mt) => (
          <MealTypeOption
            key={mt}
            mealTime={mt}
            selected={draft.draftMealTime === mt}
            disabled={isPending}
            draft={draft}
          />
        ))}
      </View>
    </View>
  );
};
