import React from "react";
import { Modal, Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type {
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
  isSaving?: boolean;
  editingTranscript?: boolean;
  targetMealLabel?: string;
  onSetEditingTranscript?: (editing: boolean) => void;
  onStopListening: () => void;
  onSkipPreview: (openEditor?: boolean) => void;
  onCancel: () => void;
  onRetry: () => void;
  onManualSearch: () => void;
  onReparseTranscript: (text: string) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSelectAlternative: (
    index: number,
    alternative: VoiceParsedAlternative,
  ) => void;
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
  isSaving = false,
  editingTranscript = false,
  targetMealLabel,
  onSetEditingTranscript,
  onStopListening,
  onSkipPreview,
  onCancel,
  onRetry,
  onManualSearch,
  onReparseTranscript,
  onUpdateQuantity,
  onSelectAlternative,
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
          {flowState === "listening" ? (
            <VoiceListeningView
              spokenText={spokenText}
              targetMealLabel={targetMealLabel}
              textAlign={textAlign}
              onCancel={controller.handleCancelRequest}
              onStopListening={onStopListening}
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
              spokenText={spokenText}
              targetMealLabel={targetMealLabel}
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
              textAlign={textAlign}
              onSetEditingTranscript={onSetEditingTranscript}
              onChangeDraft={controller.setDraftTranscript}
              onUndoDraft={controller.undoDraft}
              onRedoDraft={controller.redoDraft}
              onReparse={controller.handleReparse}
              onRemoveItem={onRemoveItem}
              onUpdateQuantity={onUpdateQuantity}
              onSelectAlternative={onSelectAlternative}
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
              spokenText={spokenText}
              unmatchedSegments={controller.unmatchedSegments}
              allAlternatives={controller.allAlternatives}
              textAlign={textAlign}
              onSelectAlternative={onSelectAlternative}
              onSkipPreview={onSkipPreview}
              onRetry={onRetry}
              onManualSearch={onManualSearch}
              onCancel={controller.handleCancelRequest}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
};