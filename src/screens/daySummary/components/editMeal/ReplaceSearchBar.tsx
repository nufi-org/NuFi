import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const ReplaceSearchBar: React.FC<{
  draft: EditMealItemDraftController;
}> = ({ draft }) => {
  const { t, isDark, isRTL, modeTokens } = draft;
  const minHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);

  return (
    <View
      className="flex-row items-center"
      style={{ marginBottom: modeTokens.spacing.md, gap: modeTokens.spacing.sm }}
    >
      <View
        className="min-w-0 flex-1 flex-row items-center rounded-xl border border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
        style={{
          minHeight,
          gap: modeTokens.spacing.sm,
          paddingHorizontal: modeTokens.spacing.md,
          paddingVertical: modeTokens.spacing.xs,
        }}
      >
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
          style={{
            minWidth: 0,
            minHeight: Math.max(36, minHeight - 8),
            textAlign: isRTL ? "right" : "left",
          }}
          className="min-w-0 flex-1 text-sm text-gray-900 dark:text-white"
        />
        {draft.searchTerm.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("daySummary.replaceCancel")}
            onPress={() => draft.setSearchTerm("")}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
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
        className="shrink-0 items-center justify-center rounded-xl border border-gray-300 dark:border-gray-700"
        style={{
          minHeight,
          paddingHorizontal: modeTokens.spacing.md,
          paddingVertical: modeTokens.spacing.sm,
        }}
      >
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
          {t("daySummary.replaceCancel")}
        </Text>
      </Pressable>
    </View>
  );
};
