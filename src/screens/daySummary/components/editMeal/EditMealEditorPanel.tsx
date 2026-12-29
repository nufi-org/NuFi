import React from "react";
import { ScrollView } from "react-native";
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
}> = ({ draft, dateLabel, isPending }) => (
  <ScrollView
    keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ padding: 16, gap: 14 }}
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
