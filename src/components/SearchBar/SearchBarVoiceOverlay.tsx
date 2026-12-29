import { VoicePreviewModal } from "@/src/components/VoicePreviewModal";
import { VoiceUndoToast } from "@/src/components/VoicePreviewModal/VoiceUndoToast";
import type { useVoiceFoodInput } from "@/src/hooks/useVoiceFoodInput";

interface SearchBarVoiceOverlayProps {
  voice: ReturnType<typeof useVoiceFoodInput>;
  targetMealLabel?: string;
}

export const SearchBarVoiceOverlay = ({ voice, targetMealLabel }: SearchBarVoiceOverlayProps) => (
  <>
    <VoicePreviewModal
      visible={voice.modalVisible}
      flowState={voice.flowState}
      spokenText={voice.spokenText}
      parseResult={voice.parseResult}
      items={voice.items}
      errorKind={voice.errorKind}
      errorMessage={voice.errorMessage}
      permissionCanAskAgain={voice.permissionCanAskAgain}
      isSaving={voice.isSaving}
      editingTranscript={voice.editingTranscript}
      targetMealLabel={targetMealLabel}
      selectedMealTime={voice.selectedMealTime}
      detectedTimeLabel={voice.detectedTimeLabel}
      onChangeMealTime={voice.setSelectedMealTime}
      onChangeItemMealSlot={voice.updateItemMealSlot}
      onSetEditingTranscript={voice.setEditingTranscript}
      onOpenTextInput={voice.openTextInput}
      onStopListening={voice.stopListening}
      onSkipPreview={voice.skipPreview}
      onCancel={voice.cancelFlow}
      onRetry={voice.startListening}
      onManualSearch={voice.openManualSearch}
      onReparseTranscript={(text) => {
        void voice.reparseTranscript(text);
      }}
      onUpdateQuantity={voice.updateItemQuantity}
      onSwitchPortion={voice.switchItemPortion}
      onSelectAlternative={voice.selectAlternative}
      onAddCompanionSuggestion={voice.addCompanionSuggestion}
      onApplyFollowUp={voice.applyFollowUpCommand}
      onRemoveItem={voice.removeItem}
      onConfirmSave={() => {
        void voice.handleConfirmSave();
      }}
    />
    <VoiceUndoToast
      undoState={voice.undoState}
      onUndo={() => {
        void voice.handleUndoSave();
      }}
      onDismiss={voice.dismissUndo}
    />
  </>
);
