import React from "react";
import { Pressable, Text } from "react-native";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const EditMealSaveButton: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t } = draft;
  const disabled = !draft.isValidQty || isPending;
  return (
    <Pressable
      testID="edit-meal-save-btn"
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={draft.handleSavePress}
      className={`items-center justify-center rounded-xl py-3 ${
        disabled
          ? "bg-emerald-600/50"
          : "bg-emerald-600 active:opacity-90"
      }`}
    >
      <Text className="text-sm font-bold text-white">
        {isPending
          ? t("daySummary.savingChanges")
          : t("daySummary.saveChanges")}
      </Text>
    </Pressable>
  );
};
