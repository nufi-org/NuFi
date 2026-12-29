import React from "react";
import type { VoiceFlowState } from "@/src/hooks/useVoiceFoodInput";
import type { VoicePreviewModalProps } from "./voicePreviewModalTypes";
import type { useVoicePreviewController } from "./useVoicePreviewController";
import { VoiceErrorFallbackView } from "./VoiceErrorFallbackView";
import { VoiceListeningView } from "./VoiceListeningView";
import { VoicePermissionRequestView } from "./VoicePermissionRequestView";
import { VoiceReviewView } from "./VoiceReviewView";
import { VoiceTranscriptPreviewView } from "./VoiceTranscriptPreviewView";

type VoicePreviewController = ReturnType<typeof useVoicePreviewController>;

interface ResolveVoicePreviewFlowArgs {
  flowState: VoiceFlowState;
  props: VoicePreviewModalProps;
  controller: VoicePreviewController;
  textAlign: "left" | "right";
  isDark: boolean;
}

export function resolveVoicePreviewFlowView(args: ResolveVoicePreviewFlowArgs) {
  if (args.flowState === "requesting_permission") {
    return renderPermissionFlow(args);
  }
  if (args.flowState === "listening") {
    return renderListeningFlow(args);
  }
  if (args.flowState === "transcript_preview") {
    return renderTranscriptPreviewFlow(args);
  }
  if (args.flowState === "review_cards") {
    return renderReviewFlow(args);
  }
  if (args.flowState === "error_fallback") {
    return renderErrorFallbackFlow(args);
  }
  return null;
}

function renderPermissionFlow({ props, controller }: ResolveVoicePreviewFlowArgs) {
  return (
    <VoicePermissionRequestView
      onCancel={controller.handleCancelRequest}
      onOpenTextInput={props.onOpenTextInput}
    />
  );
}

function renderListeningFlow({
  props,
  controller,
  textAlign,
}: ResolveVoicePreviewFlowArgs) {
  return (
    <VoiceListeningView
      spokenText={props.spokenText}
      targetMealLabel={props.targetMealLabel}
      textAlign={textAlign}
      onCancel={controller.handleCancelRequest}
      onStopListening={props.onStopListening}
      onOpenTextInput={props.onOpenTextInput}
    />
  );
}

function renderTranscriptPreviewFlow({
  props,
  controller,
  textAlign,
  isDark,
}: ResolveVoicePreviewFlowArgs) {
  return (
    <VoiceTranscriptPreviewView
      spokenText={props.spokenText}
      targetMealLabel={props.targetMealLabel}
      textAlign={textAlign}
      isDark={isDark}
      onCancel={controller.handleCancelRequest}
      onSkipPreview={props.onSkipPreview}
    />
  );
}

function renderReviewFlow({
  props,
  controller,
  textAlign,
}: ResolveVoicePreviewFlowArgs) {
  const parseResult = props.parseResult;
  return (
    <VoiceReviewView
      reviewSessionKey={`${controller.openEpoch}::${props.spokenText}`}
      spokenText={props.spokenText}
      targetMealLabel={props.targetMealLabel}
      selectedMealTime={props.selectedMealTime}
      detectedMealTimes={parseResult?.detected_meal_times}
      detectedTimeLabel={
        props.detectedTimeLabel ??
        parseResult?.detected_time_label ??
        parseResult?.detected_time_of_day
      }
      editingTranscript={props.editingTranscript ?? false}
      isSaving={props.isSaving ?? false}
      items={props.items}
      matchedCount={controller.matchedCount}
      totals={controller.totals}
      draftTranscript={controller.draftTranscript}
      canUndo={controller.canUndo}
      canRedo={controller.canRedo}
      validationError={controller.validationError}
      confirmDiscardOpen={controller.confirmDiscardOpen}
      hiddenSuggestions={parseResult?.hidden_suggestions}
      isRepeatMeal={Boolean(parseResult?.repeat_meal_request)}
      textAlign={textAlign}
      onSetEditingTranscript={props.onSetEditingTranscript}
      onChangeMealTime={props.onChangeMealTime}
      onChangeItemMealSlot={props.onChangeItemMealSlot}
      onManualSearch={props.onManualSearch}
      onChangeDraft={controller.setDraftTranscript}
      onUndoDraft={controller.undoDraft}
      onRedoDraft={controller.redoDraft}
      onReparse={controller.handleReparse}
      onRemoveItem={props.onRemoveItem}
      onUpdateQuantity={props.onUpdateQuantity}
      onSwitchPortion={props.onSwitchPortion}
      onSelectAlternative={props.onSelectAlternative}
      onAddCompanionSuggestion={props.onAddCompanionSuggestion}
      onApplyFollowUp={props.onApplyFollowUp}
      onCancel={controller.handleCancelRequest}
      onConfirmDiscard={controller.confirmDiscardAndClose}
      onDismissDiscard={controller.dismissDiscardPrompt}
      onConfirmSave={controller.handleConfirmSave}
    />
  );
}

function renderErrorFallbackFlow({
  props,
  controller,
  textAlign,
}: ResolveVoicePreviewFlowArgs) {
  return (
    <VoiceErrorFallbackView
      errorKind={props.errorKind}
      errorMessage={props.errorMessage}
      permissionCanAskAgain={props.permissionCanAskAgain ?? true}
      spokenText={props.spokenText}
      unmatchedSegments={controller.unmatchedSegments}
      allAlternatives={controller.allAlternatives}
      textAlign={textAlign}
      onSelectAlternative={props.onSelectAlternative}
      onSkipPreview={props.onSkipPreview}
      onRetry={props.onRetry}
      onManualSearch={props.onManualSearch}
      onCancel={controller.handleCancelRequest}
      onOpenTextInput={props.onOpenTextInput}
    />
  );
}
