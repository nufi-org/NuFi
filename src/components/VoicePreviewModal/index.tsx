import React from "react";
import { Modal, Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type {
  VoiceHiddenCalorieSuggestion,
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import type {
  VoiceErrorKind,
  VoiceFlowState,
} from "@/src/hooks/useVoiceFoodInput";
import { useVoicePreviewController } from "./useVoicePreviewController";
import { VoiceErrorFallbackView } from "./VoiceErrorFallbackView";
import { VoiceListeningView } from "./VoiceListeningView";
import { VoicePermissionRequestView } from "./VoicePermissionRequestView";
import { VoiceReviewView } from "./VoiceReviewView";
import { VoiceTranscriptPreviewView } from "./VoiceTranscriptPreviewView";

export interface VoicePreviewModalProps {
  visible: boolean;
  flowState: VoiceFlowState;
  spokenText: string;
  parseResult: VoiceParseResult | null;
  items: VoiceParsedItem[];
  errorKind?: VoiceErrorKind | null;
  errorMessage?: string;
  permissionCanAskAgain?: boolean;
  isSaving?: boolean;
  editingTranscript?: boolean;
  targetMealLabel?: string;
  selectedMealTime?: FoodMealTime;
  detectedTimeLabel?: string;
  onChangeMealTime?: (mealTime: FoodMealTime) => void;
  onChangeItemMealSlot?: (index: number, mealSlot: FoodMealTime) => void;
  onSetEditingTranscript?: (editing: boolean) => void;
  onOpenTextInput?: () => void;
  onStopListening: () => void;
  onSkipPreview: (openEditor?: boolean) => void;
  onCancel: () => void;
  onRetry: () => void;
  onManualSearch: () => void;
  onReparseTranscript: (text: string) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (
    index: number,
    alternative: VoiceParsedAlternative,
  ) => void;
  onAddCompanionSuggestion?: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  onApplyFollowUp?: (commandText: string) => Promise<boolean> | boolean;
  onRemoveItem: (index: number) => void;
  onConfirmSave: () => void;
}

export const VoicePreviewModal: React.FC<VoicePreviewModalProps> = ({
  visible,
  flowState,
  spokenText,
  parseResult,
  items,
  errorKind,
  errorMessage,
  permissionCanAskAgain = true,
  isSaving = false,
  editingTranscript = false,
  targetMealLabel,
  selectedMealTime,
  detectedTimeLabel,
  onChangeMealTime,
  onChangeItemMealSlot,
  onSetEditingTranscript,
  onOpenTextInput,
  onStopListening,
  onSkipPreview,
  onCancel,
  onRetry,
  onManualSearch,
  onReparseTranscript,
  onUpdateQuantity,
  onSwitchPortion,
  onSelectAlternative,
  onAddCompanionSuggestion,
  onApplyFollowUp,
  onRemoveItem,
  onConfirmSave,
}) => {
  const { i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const textAlign: "left" | "right" = isRTL ? "right" : "left";

  const controller = useVoicePreviewController({
    visible,
    spokenText,
    editingTranscript,
    isSaving,
    parseResult,
    items,
    onCancel,
    onReparseTranscript,
    onConfirmSave,
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={controller.handleCancelRequest}
    >
      <View
        className="flex-1 items-center justify-center bg-black/55 px-4 py-6"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
      >
        <View
          testID="voice-preview-modal"
          className="w-full max-w-[440px] rounded-3xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
          style={{
            maxHeight: "88%",
            ...Platform.select({
              web: { boxShadow: "0 20px 50px rgba(0, 0, 0, 0.25)" },
              default: { elevation: 12 },
            }),
          }}
        >
          {flowState === "requesting_permission" ? (
            <VoicePermissionRequestView
              onCancel={controller.handleCancelRequest}
              onOpenTextInput={onOpenTextInput}
            />
          ) : null}

          {flowState === "listening" ? (
            <VoiceListeningView
              spokenText={spokenText}
              targetMealLabel={targetMealLabel}
              textAlign={textAlign}
              onCancel={controller.handleCancelRequest}
              onStopListening={onStopListening}
              onOpenTextInput={onOpenTextInput}
            />
          ) : null}

          {flowState === "transcript_preview" ? (
            <VoiceTranscriptPreviewView
              spokenText={spokenText}
              targetMealLabel={targetMealLabel}
              textAlign={textAlign}
              isDark={isDark}
              onCancel={controller.handleCancelRequest}
              onSkipPreview={onSkipPreview}
            />
          ) : null}

          {flowState === "review_cards" ? (
            <VoiceReviewView
              reviewSessionKey={`${controller.openEpoch}::${spokenText}`}
              spokenText={spokenText}
              targetMealLabel={targetMealLabel}
              selectedMealTime={selectedMealTime}
              detectedMealTimes={parseResult?.detected_meal_times}
              detectedTimeLabel={
                detectedTimeLabel ??
                parseResult?.detected_time_label ??
                parseResult?.detected_time_of_day
              }
              editingTranscript={editingTranscript}
              isSaving={isSaving}
              items={items}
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
              onSetEditingTranscript={onSetEditingTranscript}
              onChangeMealTime={onChangeMealTime}
              onChangeItemMealSlot={onChangeItemMealSlot}
              onManualSearch={onManualSearch}
              onChangeDraft={controller.setDraftTranscript}
              onUndoDraft={controller.undoDraft}
              onRedoDraft={controller.redoDraft}
              onReparse={controller.handleReparse}
              onRemoveItem={onRemoveItem}
              onUpdateQuantity={onUpdateQuantity}
              onSwitchPortion={onSwitchPortion}
              onSelectAlternative={onSelectAlternative}
              onAddCompanionSuggestion={onAddCompanionSuggestion}
              onApplyFollowUp={onApplyFollowUp}
              onCancel={controller.handleCancelRequest}
              onConfirmDiscard={controller.confirmDiscardAndClose}
              onDismissDiscard={controller.dismissDiscardPrompt}
              onConfirmSave={controller.handleConfirmSave}
            />
          ) : null}

          {flowState === "error_fallback" ? (
            <VoiceErrorFallbackView
              errorKind={errorKind}
              errorMessage={errorMessage}
              permissionCanAskAgain={permissionCanAskAgain}
              spokenText={spokenText}
              unmatchedSegments={controller.unmatchedSegments}
              allAlternatives={controller.allAlternatives}
              textAlign={textAlign}
              onSelectAlternative={onSelectAlternative}
              onSkipPreview={onSkipPreview}
              onRetry={onRetry}
              onManualSearch={onManualSearch}
              onCancel={controller.handleCancelRequest}
              onOpenTextInput={onOpenTextInput}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
};