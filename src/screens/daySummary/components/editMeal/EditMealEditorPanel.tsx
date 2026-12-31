import React from "react";
import { Platform, ScrollView } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";
import { ConsumedAtField } from "./ConsumedAtField";
import { EditMealDeleteSection } from "./EditMealDeleteSection";
import { EditMealReplaceCta } from "./EditMealReplaceCta";
import { EditMealSaveButton } from "./EditMealSaveButton";
import { MealPreviewCard } from "./MealPreviewCard";
import { MealTypeSelector } from "./MealTypeSelector";
import { QuantityEditorCard } from "./QuantityEditorCard";

export const EditMealEditorPanel: React.FC<{
  draft: EditMealItemDraftController;
  dateLabel: string;
  isPending: boolean;
}> = ({ draft, dateLabel, isPending }) => {
  const tokens = useModeTokens();
  return (
  <ScrollView
    keyboardShouldPersistTaps="handled"
    style={
      Platform.OS === "web"
        ? ({ scrollPaddingBottom: tokens.surfaces.modal.scrollPaddingBottom } as object)
        : undefined
    }
    contentContainerStyle={{
      padding: tokens.surfaces.modal.padding,
      gap: tokens.surfaces.modal.gap,
    }}
    showsVerticalScrollIndicator={false}
  >
    <QuantityEditorCard draft={draft} isPending={isPending} />
    <MealPreviewCard draft={draft} />
    <MealTypeSelector draft={draft} isPending={isPending} />
    <ConsumedAtField draft={draft} isPending={isPending} />
    <EditMealReplaceCta draft={draft} isPending={isPending} />
    <EditMealDeleteSection
      draft={draft}
      dateLabel={dateLabel}
      isPending={isPending}
    />
    <EditMealSaveButton draft={draft} isPending={isPending} />
  </ScrollView>
  );
};
