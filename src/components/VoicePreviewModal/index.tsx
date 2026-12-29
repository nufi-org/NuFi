import React from "react";
import { Modal, Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { resolveVoicePreviewFlowView } from "./VoicePreviewFlowViews";
import { useVoicePreviewController } from "./useVoicePreviewController";
import type { VoicePreviewModalProps } from "./voicePreviewModalTypes";

export type { VoicePreviewModalProps } from "./voicePreviewModalTypes";


export const VoicePreviewModal: React.FC<VoicePreviewModalProps> = (props) => {
  const {
    visible,
    flowState,
    spokenText,
    editingTranscript = false,
    isSaving = false,
  } = props;
  const { i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isRTL = i18n.dir() === "rtl";
  const textAlign: "left" | "right" = isRTL ? "right" : "left";

  const controller = useVoicePreviewController({
    visible,
    spokenText,
    editingTranscript,
    isSaving,
    parseResult: props.parseResult,
    items: props.items,
    onCancel: props.onCancel,
    onReparseTranscript: props.onReparseTranscript,
    onConfirmSave: props.onConfirmSave,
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
          {resolveVoicePreviewFlowView({
            flowState,
            props,
            controller,
            textAlign,
            isDark: colorScheme === "dark",
          })}
        </View>
      </View>
    </Modal>
  );
};
