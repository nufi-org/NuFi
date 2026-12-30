import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

const DeleteConfirmCard: React.FC<{
  draft: EditMealItemDraftController;
  dateLabel: string;
  isPending: boolean;
}> = ({ draft, dateLabel, isPending }) => {
  const { t } = draft;
  return (
    <View className="gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
      <Text className="text-xs font-semibold text-red-900 dark:text-red-200">
        {t("daySummary.deleteConfirmTitle", { date: dateLabel })}
      </Text>
      <View className="flex-row gap-2">
        <Pressable
          testID="edit-meal-delete-cancel"
          accessibilityRole="button"
          disabled={isPending}
          onPress={() => draft.setConfirmDelete(false)}
          className="flex-1 items-center rounded-lg border border-gray-300 bg-white py-2 dark:border-gray-700 dark:bg-gray-800"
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
          className="flex-1 items-center rounded-lg bg-red-600 py-2 active:opacity-85"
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
  const { t, isDark } = draft;
  return (
    <Pressable
      testID="edit-meal-delete-btn"
      accessibilityRole="button"
      disabled={isPending}
      onPress={() => draft.setConfirmDelete(true)}
      className="flex-row items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 active:opacity-80 dark:border-red-900/50 dark:bg-red-950/30"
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
