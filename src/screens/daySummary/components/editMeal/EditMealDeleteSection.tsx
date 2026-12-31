import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

const DeleteConfirmCard: React.FC<{
  draft: EditMealItemDraftController;
  dateLabel: string;
  isPending: boolean;
}> = ({ draft, dateLabel, isPending }) => {
  const { t, modeTokens } = draft;
  const actionMinHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  return (
    <View
      className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40"
      style={{
        gap: modeTokens.spacing.sm,
        padding: modeTokens.spacing.md,
      }}
    >
      <Text className="text-xs font-semibold text-red-900 dark:text-red-200">
        {t("daySummary.deleteConfirmTitle", { date: dateLabel })}
      </Text>
      <View className="flex-row" style={{ gap: modeTokens.spacing.sm }}>
        <Pressable
          testID="edit-meal-delete-cancel"
          accessibilityRole="button"
          disabled={isPending}
          onPress={() => draft.setConfirmDelete(false)}
          className="flex-1 items-center justify-center rounded-lg border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-800"
          style={{
            minHeight: actionMinHeight,
            paddingVertical: modeTokens.spacing.sm,
            paddingHorizontal: modeTokens.spacing.md,
          }}
        >
          <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
            {t("daySummary.deleteCancel")}
          </Text>
        </Pressable>
        <Pressable
          testID="edit-meal-delete-confirm"
          accessibilityRole="button"
          disabled={isPending}
          onPress={draft.handleDeletePress}
          className="flex-1 items-center justify-center rounded-lg bg-red-600 active:opacity-85"
          style={{
            minHeight: actionMinHeight,
            paddingVertical: modeTokens.spacing.sm,
            paddingHorizontal: modeTokens.spacing.md,
          }}
        >
          <Text className="text-xs font-bold text-white">
            {t("daySummary.deleteConfirmCta")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const DeleteTriggerButton: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, isDark, modeTokens } = draft;
  const actionMinHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  return (
    <Pressable
      testID="edit-meal-delete-btn"
      accessibilityRole="button"
      disabled={isPending}
      onPress={() => draft.setConfirmDelete(true)}
      className="flex-row items-center justify-center rounded-xl border border-red-200 bg-red-50/70 active:opacity-80 dark:border-red-900/50 dark:bg-red-950/30"
      style={{
        minHeight: actionMinHeight,
        gap: modeTokens.spacing.sm,
        paddingHorizontal: modeTokens.spacing.lg,
        paddingVertical: modeTokens.spacing.sm,
      }}
    >
      <Ionicons
        name="trash-outline"
        size={17}
        color={isDark ? "#F87171" : "#DC2626"}
      />
      <Text className="text-sm font-semibold text-red-700 dark:text-red-300">
        {t("daySummary.deleteCta")}
      </Text>
    </Pressable>
  );
};

export const EditMealDeleteSection: React.FC<{
  draft: EditMealItemDraftController;
  dateLabel: string;
  isPending: boolean;
}> = ({ draft, dateLabel, isPending }) =>
  draft.confirmDelete ? (
    <DeleteConfirmCard draft={draft} dateLabel={dateLabel} isPending={isPending} />
  ) : (
    <DeleteTriggerButton draft={draft} isPending={isPending} />
  );
