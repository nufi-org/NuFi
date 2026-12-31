import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";
import { ReplaceResultsList } from "./ReplaceResultsList";
import { ReplaceSearchBar } from "./ReplaceSearchBar";

export const EditMealReplacePanel: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, isDark, modeTokens } = draft;

  return (
    <View
      className="flex-1"
      style={{
        minHeight: 360,
        paddingHorizontal: modeTokens.spacing.lg,
        paddingBottom: modeTokens.spacing.lg,
        paddingTop: modeTokens.spacing.md,
      }}
    >
      <ReplaceSearchBar draft={draft} />
      {isPending ? (
        <View className="items-center justify-center gap-2 py-10">
          <ActivityIndicator
            size="small"
            color={isDark ? "#34D399" : "#059669"}
          />
          <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
            {t("daySummary.replacingProgress")}
          </Text>
        </View>
      ) : (
        <ReplaceResultsList draft={draft} />
      )}
    </View>
  );
};
