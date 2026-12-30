import React from "react";
import { Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { VoicePreviewModal } from "@/src/components/VoicePreviewModal";
import { VoiceUndoToast } from "@/src/components/VoicePreviewModal/VoiceUndoToast";
import { useVoiceFoodInput } from "@/src/hooks/useVoiceFoodInput";
import { useProportionalScale } from "@/src/utils/scaling";

interface VoiceMicButtonProps {
  inline?: boolean;
}

export const VoiceMicButton = ({ inline = false }: VoiceMicButtonProps) => {
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const micSize = responsiveSize(65, { min: 56, max: 78 });
  const offset = responsiveSize(20, { min: 16, max: 28 });
  const insets = useSafeAreaInsets();
  const voice = useVoiceFoodInput();

  const isRTL = i18n.dir() === "rtl";

  return (
    <View
      testID="voice-mic-container"
      className="self-start rounded-full"
      style={
        inline
          ? styles.inlineContainer
          : [
              styles.container,
              {
                bottom: offset + insets.bottom,
                alignItems: isRTL ? "flex-start" : "flex-end",
                ...(isRTL
                  ? { left: offset + insets.left }
                  : { right: offset + insets.right }),
                pointerEvents: "box-none",
              },
            ]
      }
    >
      <TouchableOpacity
        testID="voice-mic-button"
        accessibilityRole="button"
        accessibilityLabel={
          voice.isListening ? t("voice.listening") : t("voice.microphone")
        }
        style={[
          styles.fabMicButton,
          {
            width: micSize,
            height: micSize,
            borderRadius: micSize / 2,
          },
          voice.isListening && styles.listeningButton,
        ]}
        onPress={voice.onMicPress}
        onLongPress={voice.openTextInput}
        activeOpacity={0.8}
      >
        <Ionicons
          name={voice.isListening ? "mic" : "mic-outline"}
          size={responsiveSize(28, { min: 24, max: 34 })}
          color="#FFFFFF"
        />
      </TouchableOpacity>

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
    </View>
  );
};

const styles = StyleSheet.create({
  inlineContainer: {
    alignSelf: "flex-start",
  },
  container: {
    position: "absolute",
    alignItems: "flex-end",
    zIndex: 999,
  },
  fabMicButton: {
    width: 65,
    height: 65,
    borderRadius: 32.5,
    backgroundColor: "#059669",
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({
      web: {
        boxShadow: "0 4px 12px rgba(5, 150, 105, 0.28)",
      },
      default: {
        elevation: 6,
        shadowColor: "#059669",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.26,
        shadowRadius: 6,
      },
    }),
  },
  listeningButton: { backgroundColor: "#e11d48" },
});
