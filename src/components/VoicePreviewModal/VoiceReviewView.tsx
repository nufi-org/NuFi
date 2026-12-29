import React from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { getMealTimeMeta } from "@/src/screens/addMeal/selectionUtils";
import {
  VOICE_SELECTABLE_MEAL_SLOTS,
  getMealSlotShortLabel,
} from "./voiceMealSlotOptions";
import { getVoiceMealSlotsSummary } from "./voiceTriageModel";
import { useVoiceTriageState } from "./useVoiceTriageState";
import { VoiceReviewEmptyState } from "./VoiceReviewEmptyState";
import { VoiceReviewFooter } from "./VoiceReviewFooter";
import { VoiceReviewHeader } from "./VoiceReviewHeader";
import { VoiceReviewItemCard } from "./VoiceReviewItemCard";
import { VoiceReviewTriageSummary } from "./VoiceReviewTriageSummary";
import type { VoiceReviewViewProps } from "./voiceReviewViewTypes";
import { VoiceTranscriptEditor } from "./VoiceTranscriptEditor";
import { VoiceUnsavedGuardBanner } from "./VoiceUnsavedGuardBanner";

export const VoiceReviewView = ({
  reviewSessionKey,
  spokenText,
  targetMealLabel,
  selectedMealTime,
  detectedMealTimes,
  detectedTimeLabel,
  editingTranscript,
  isSaving,
  items,
  matchedCount,
  totals,
  draftTranscript,
  canUndo,
  canRedo,
  validationError,
  confirmDiscardOpen,
  hiddenSuggestions,
  isRepeatMeal,
  textAlign,
  onSetEditingTranscript,
  onChangeMealTime,
  onChangeItemMealSlot,
  onManualSearch,
  onChangeDraft,
  onUndoDraft,
  onRedoDraft,
  onReparse,
  onRemoveItem,
  onUpdateQuantity,
  onSwitchPortion,
  onSelectAlternative,
  onAddCompanionSuggestion,
  onApplyFollowUp,
  onCancel,
  onConfirmDiscard,
  onDismissDiscard,
  onConfirmSave,
}: VoiceReviewViewProps) => {
  const { t } = useTranslation();
  const triage = useVoiceTriageState({
    sessionKey: reviewSessionKey ?? `${spokenText}::${items.length}`,
    items,
  });

  const activeMealSlots = getVoiceMealSlotsSummary(
    items,
    selectedMealTime,
    detectedMealTimes,
  );
  const hasMultipleMeals = activeMealSlots.length > 1;
  const selectedSlotMeta = selectedMealTime
    ? getMealTimeMeta(selectedMealTime)
    : null;
  const resolvedHeaderMealLabel =
    targetMealLabel ??
    (hasMultipleMeals
      ? activeMealSlots
          .map((slot) => getMealSlotShortLabel(slot, t))
          .join(t("voice.multiMealSeparator"))
      : selectedSlotMeta
        ? t(selectedSlotMeta.shortNameKey)
        : undefined);
  const headerMealAndTimeText = resolvedHeaderMealLabel
    ? detectedTimeLabel
      ? `${t("home.addMeal.ADDING_TO_MEAL", {
          meal: resolvedHeaderMealLabel,
        })}${t("voice.multiMealSeparator")}${detectedTimeLabel}`
      : t("home.addMeal.ADDING_TO_MEAL", {
          meal: resolvedHeaderMealLabel,
        })
    : undefined;

  return (
    <View testID="voice-state-review-cards" className="max-h-full">
      <VoiceReviewHeader
        targetMealLabel={targetMealLabel}
        selectedMealTime={selectedMealTime}
        detectedTimeLabel={detectedTimeLabel}
        editingTranscript={editingTranscript}
        isSaving={isSaving}
        isRepeatMeal={isRepeatMeal}
        textAlign={textAlign}
        headerMealAndTimeText={headerMealAndTimeText}
        onSetEditingTranscript={onSetEditingTranscript}
        onChangeMealTime={onChangeMealTime}
      />

      {editingTranscript ? (
        <VoiceTranscriptEditor
          draftTranscript={draftTranscript}
          canUndo={canUndo}
          canRedo={canRedo}
          validationError={validationError}
          textAlign={textAlign}
          onChangeDraft={onChangeDraft}
          onUndoDraft={onUndoDraft}
          onRedoDraft={onRedoDraft}
          onReparse={onReparse}
        />
      ) : spokenText ? (
        <View className="mb-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-zinc-800">
          <Text
            className="text-xs text-slate-600 dark:text-zinc-300"
            style={{ textAlign }}
          >
            {spokenText}
          </Text>
        </View>
      ) : null}

      {confirmDiscardOpen ? (
        <VoiceUnsavedGuardBanner
          onDismissDiscard={onDismissDiscard}
          onConfirmDiscard={onConfirmDiscard}
        />
      ) : null}

      <VoiceReviewTriageSummary
        rowsCount={triage.rows.length}
        reviewCount={triage.reviewCount}
        confirmedCount={triage.confirmedCount}
        textAlign={textAlign}
        onConfirmAll={triage.confirmAll}
      />

      {items.length === 0 && !editingTranscript ? (
        <VoiceReviewEmptyState onManualSearch={onManualSearch} />
      ) : (
        <ScrollView
          className="mb-2.5"
          style={{ maxHeight: 300, flexShrink: 1 }}
          showsVerticalScrollIndicator={false}
        >
          {triage.rows.map((row) => (
            <VoiceReviewItemCard
              key={row.key}
              item={row.item}
              idx={row.originalIndex}
              textAlign={textAlign}
              isExpanded={row.isExpanded}
              isConfirmed={row.isConfirmed}
              isPendingDemotion={row.isPendingDemotion}
              needsReview={row.needsReview}
              isLowConfidence={row.isLowConfidence}
              normalizedConfidence={row.normalizedConfidence}
              showMealChip={Boolean(
                onChangeItemMealSlot && (hasMultipleMeals || row.item.meal_slot),
              )}
              availableMealSlots={VOICE_SELECTABLE_MEAL_SLOTS}
              fallbackMealSlot={selectedMealTime}
              onChangeItemMealSlot={onChangeItemMealSlot}
              onManualSearch={onManualSearch}
              onToggleExpand={() => triage.toggleExpand(row.key)}
              onFocusItem={() => triage.focusItem(row.key)}
              onConfirmItem={() => triage.confirmItem(row.key)}
              onUnconfirmItem={() => triage.unconfirmItem(row.key)}
              onPickerOrEditActiveChange={(active) =>
                triage.setPickerOrEditActive(active ? row.key : null)
              }
              onRemoveItem={onRemoveItem}
              onUpdateQuantity={onUpdateQuantity}
              onSwitchPortion={onSwitchPortion}
              onSelectAlternative={onSelectAlternative}
            />
          ))}
        </ScrollView>
      )}

      <VoiceReviewFooter
        hiddenSuggestions={hiddenSuggestions}
        onAddCompanionSuggestion={onAddCompanionSuggestion}
        editingTranscript={editingTranscript}
        itemsCount={items.length}
        textAlign={textAlign}
        onApplyFollowUp={onApplyFollowUp}
        matchedCount={matchedCount}
        totals={totals}
        isSaving={isSaving}
        onCancel={onCancel}
        onConfirmSave={() => {
          triage.flushDemotions("save");
          onConfirmSave();
        }}
      />
    </View>
  );
};
