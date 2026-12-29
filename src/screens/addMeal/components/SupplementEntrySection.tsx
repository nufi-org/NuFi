import React from "react";
import { ScrollView } from "react-native";
import {
  SupplementCatalogSection,
  SupplementChemicalFormSection,
  SupplementDoseSection,
  SupplementIntroSection,
  SupplementQueueSection,
} from "./SupplementEntrySections";
import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";
import type { SupplementEntrySectionProps } from "./supplementEntryModel";
import { useSupplementEntryState } from "./useSupplementEntryState";

export type { SupplementEntryViewState } from "./useSupplementEntryState";

export const SupplementEntrySection: React.FC<SupplementEntrySectionProps> = ({
  dateValid,
  isSaving,
  saveErrorMessage,
  onInvalidDate,
  onSave,
}) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const compactMinH = responsiveSize(40, { min: 36, max: 48 });
  const state = useSupplementEntryState({
    dateValid,
    isSaving,
    onInvalidDate,
    onSave,
  });

  return (
    <ScrollView
      className="flex-1"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 32, gap: 12 }}
    >
      <SupplementIntroSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementCatalogSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementChemicalFormSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementDoseSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementQueueSection state={state} isDark={isDark} compactMinH={compactMinH} isSaving={isSaving} saveErrorMessage={saveErrorMessage} />
    </ScrollView>
  );
};
