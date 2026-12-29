import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { getVoiceMealSlotsSummary } from "./voiceTriageModel";
import { useVoiceTriageState } from "./useVoiceTriageState";
import { resolveVoiceReviewHeaderMealText } from "./voiceReviewHeaderText";
import { VoiceReviewFooter } from "./VoiceReviewFooter";
import { VoiceReviewHeader } from "./VoiceReviewHeader";
import { VoiceReviewItemsSection } from "./VoiceReviewItemsSection";
import { VoiceReviewTranscriptSection } from "./VoiceReviewTranscriptSection";
import { VoiceReviewTriageSummary } from "./VoiceReviewTriageSummary";
import type { VoiceReviewViewProps } from "./voiceReviewViewTypes";
import { VoiceUnsavedGuardBanner } from "./VoiceUnsavedGuardBanner";

export const VoiceReviewView = (props: VoiceReviewViewProps) => {
  const { t } = useTranslation();
  const triage = useVoiceTriageState({
    sessionKey: props.reviewSessionKey ?? `${props.spokenText}::${props.items.length}`,
    items: props.items,
  });
  const activeMealSlots = getVoiceMealSlotsSummary(
    props.items,
    props.selectedMealTime,
    props.detectedMealTimes,
  );
  const hasMultipleMeals = activeMealSlots.length > 1;
  const headerMealAndTimeText = resolveVoiceReviewHeaderMealText({
    t,
    activeMealSlots,
    hasMultipleMeals,
    targetMealLabel: props.targetMealLabel,
    selectedMealTime: props.selectedMealTime,
    detectedTimeLabel: props.detectedTimeLabel,
  });

  return (
    <View testID="voice-state-review-cards" className="max-h-full">
      {renderReviewHeader(props, headerMealAndTimeText)}
      {renderReviewTranscript(props)}
      {props.confirmDiscardOpen ? (
        <VoiceUnsavedGuardBanner
          onDismissDiscard={props.onDismissDiscard}
          onConfirmDiscard={props.onConfirmDiscard}
        />
      ) : null}
      <VoiceReviewTriageSummary
        rowsCount={triage.rows.length}
        reviewCount={triage.reviewCount}
        confirmedCount={triage.confirmedCount}
        textAlign={props.textAlign}
        onConfirmAll={triage.confirmAll}
      />
      {renderReviewItems({
        props,
        rows: triage.rows,
        hasMultipleMeals,
        onToggleExpand: triage.toggleExpand,
        onFocusItem: triage.focusItem,
        onConfirmItem: triage.confirmItem,
        onUnconfirmItem: triage.unconfirmItem,
        onPickerOrEditActiveChange: triage.setPickerOrEditActive,
      })}
      {renderReviewFooter(props, () => {
        triage.flushDemotions("save");
        props.onConfirmSave();
      })}
    </View>
  );
};

function renderReviewHeader(
  props: VoiceReviewViewProps,
  headerMealAndTimeText?: string,
) {
  return (
    <VoiceReviewHeader
      targetMealLabel={props.targetMealLabel}
      selectedMealTime={props.selectedMealTime}
      detectedTimeLabel={props.detectedTimeLabel}
      editingTranscript={props.editingTranscript}
      isSaving={props.isSaving}
      isRepeatMeal={props.isRepeatMeal}
      textAlign={props.textAlign}
      headerMealAndTimeText={headerMealAndTimeText}
      onSetEditingTranscript={props.onSetEditingTranscript}
      onChangeMealTime={props.onChangeMealTime}
    />
  );
}

function renderReviewTranscript(props: VoiceReviewViewProps) {
  return (
    <VoiceReviewTranscriptSection
      editingTranscript={props.editingTranscript}
      spokenText={props.spokenText}
      textAlign={props.textAlign}
      draftTranscript={props.draftTranscript}
      canUndo={props.canUndo}
      canRedo={props.canRedo}
      validationError={props.validationError}
      onChangeDraft={props.onChangeDraft}
      onUndoDraft={props.onUndoDraft}
      onRedoDraft={props.onRedoDraft}
      onReparse={props.onReparse}
    />
  );
}

interface RenderReviewItemsArgs {
  props: VoiceReviewViewProps;
  rows: ReturnType<typeof useVoiceTriageState>["rows"];
  hasMultipleMeals: boolean;
  onToggleExpand: (key: string) => void;
  onFocusItem: (key: string) => void;
  onConfirmItem: (key: string) => void;
  onUnconfirmItem: (key: string) => void;
  onPickerOrEditActiveChange: (key: string | null) => void;
}

function renderReviewItems({
  props,
  rows,
  hasMultipleMeals,
  onToggleExpand,
  onFocusItem,
  onConfirmItem,
  onUnconfirmItem,
  onPickerOrEditActiveChange,
}: RenderReviewItemsArgs) {
  return (
    <VoiceReviewItemsSection
      rows={rows}
      items={props.items}
      editingTranscript={props.editingTranscript}
      hasMultipleMeals={hasMultipleMeals}
      textAlign={props.textAlign}
      selectedMealTime={props.selectedMealTime}
      onChangeItemMealSlot={props.onChangeItemMealSlot}
      onManualSearch={props.onManualSearch}
      onRemoveItem={props.onRemoveItem}
      onUpdateQuantity={props.onUpdateQuantity}
      onSwitchPortion={props.onSwitchPortion}
      onSelectAlternative={props.onSelectAlternative}
      onToggleExpand={onToggleExpand}
      onFocusItem={onFocusItem}
      onConfirmItem={onConfirmItem}
      onUnconfirmItem={onUnconfirmItem}
      onPickerOrEditActiveChange={onPickerOrEditActiveChange}
    />
  );
}

function renderReviewFooter(props: VoiceReviewViewProps, onConfirm: () => void) {
  return (
    <VoiceReviewFooter
      hiddenSuggestions={props.hiddenSuggestions}
      onAddCompanionSuggestion={props.onAddCompanionSuggestion}
      editingTranscript={props.editingTranscript}
      itemsCount={props.items.length}
      textAlign={props.textAlign}
      onApplyFollowUp={props.onApplyFollowUp}
      matchedCount={props.matchedCount}
      totals={props.totals}
      isSaving={props.isSaving}
      onCancel={props.onCancel}
      onConfirmSave={onConfirm}
    />
  );
}
