import React from "react";
import { Pressable, Text } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const EditMealReplaceCta: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, isDark, modeTokens } = draft;
  const actionMinHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  return (
    <Pressable
      testID="edit-meal-replace-btn"
      accessibilityRole="button"
      disabled={isPending}
      onPress={draft.handleOpenReplaceMode}
      className="flex-row items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50/70 active:opacity-80 dark:border-emerald-800 dark:bg-emerald-950/30"
      style={{
        minHeight: actionMinHeight,
        gap: modeTokens.spacing.sm,
        paddingHorizontal: modeTokens.spacing.lg,
        paddingVertical: modeTokens.spacing.sm,
      }}
    >
      <Ionicons
        name="swap-horizontal"
        size={18}
        color={isDark ? "#34D399" : "#059669"}
      />
      <Text className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
        {t("daySummary.replaceFoodCta")}
      </Text>
    </Pressable>
  );
};
