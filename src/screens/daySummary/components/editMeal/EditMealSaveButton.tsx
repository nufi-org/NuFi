import React from "react";
import { Pressable, Text } from "react-native";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const EditMealSaveButton: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, modeTokens } = draft;
  const actionMinHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  const disabled = !draft.isValidQty || isPending;
  return (
    <Pressable
      testID="edit-meal-save-btn"
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={draft.handleSavePress}
      style={{
        minHeight: actionMinHeight,
        paddingVertical: modeTokens.spacing.md,
        paddingHorizontal: modeTokens.spacing.lg,
      }}
      className={`items-center justify-center rounded-xl ${
        disabled
          ? "bg-emerald-600/50"
          : "bg-emerald-600 active:opacity-90"
      }`}
    >
      <Text
        className="font-bold text-white"
        style={{ fontSize: Math.max(13, Math.round(14 * modeTokens.fontScale)) }}
      >
        {isPending
          ? t("daySummary.savingChanges")
          : t("daySummary.saveChanges")}
      </Text>
    </Pressable>
  );
};
