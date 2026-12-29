import React from "react";
import { Text, View } from "react-native";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const ConsumedAtField: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, isRTL } = draft;
  return (
    <View className="gap-1.5">
      <Text
        style={{ textAlign: isRTL ? "right" : "left" }}
        className="text-xs font-semibold text-gray-700 dark:text-gray-300"
      >
        {t("consumedAt.editFieldLabel")}
      </Text>
      <ConsumedAtChip
        variant="form"
        value={draft.draftConsumedAt}
        disabled={isPending}
        testID="edit-meal-consumed-at-chip"
        onChange={draft.handleConsumedAtChange}
      />
    </View>
  );
};
