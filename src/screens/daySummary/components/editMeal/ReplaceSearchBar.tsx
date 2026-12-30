import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const ReplaceSearchBar: React.FC<{
  draft: EditMealItemDraftController;
}> = ({ draft }) => {
  const { t, isDark, isRTL } = draft;

  return (
    <View className="mb-3 flex-row items-center gap-2">
      <View className="min-w-0 flex-1 flex-row items-center gap-2 rounded-xl border border-gray-300 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800">
        <Ionicons
          name="search"
          size={18}
          color={isDark ? "#9CA3AF" : "#6B7280"}
        />
        <TextInput
          testID="edit-meal-replace-search-input"
          value={draft.searchTerm}
          onChangeText={draft.setSearchTerm}
          placeholder={t("daySummary.replaceSearchPlaceholder")}
          placeholderTextColor={isDark ? "#9CA3AF" : "#6B7280"}
          style={{ minWidth: 0, textAlign: isRTL ? "right" : "left" }}
          className="min-w-0 flex-1 text-sm text-gray-900 dark:text-white"
        />
        {draft.searchTerm.length > 0 && (
          <Pressable onPress={() => draft.setSearchTerm("")}>
            <Ionicons
              name="close-circle"
              size={18}
              color={isDark ? "#9CA3AF" : "#6B7280"}
            />
          </Pressable>
        )}
      </View>
      <Pressable
        testID="edit-meal-replace-cancel"
        accessibilityRole="button"
        onPress={draft.handleCancelReplaceMode}
        className="shrink-0 rounded-xl border border-gray-300 px-3 py-2.5 dark:border-gray-700"
      >
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
          {t("daySummary.replaceCancel")}
        </Text>
      </Pressable>
    </View>
  );
};
