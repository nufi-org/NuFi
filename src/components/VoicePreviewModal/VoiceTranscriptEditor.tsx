import React from "react";
import { Pressable, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { MAX_VOICE_TRANSCRIPT_LENGTH } from "./voicePreviewModel";

export const VoiceTranscriptEditor = ({
  draftTranscript,
  canUndo,
  canRedo,
  validationError,
  textAlign,
  onChangeDraft,
  onUndoDraft,
  onRedoDraft,
  onReparse,
}: {
  draftTranscript: string;
  canUndo: boolean;
  canRedo: boolean;
  validationError: "empty" | "too_long" | null;
  textAlign: "left" | "right";
  onChangeDraft: (text: string) => void;
  onUndoDraft: () => void;
  onRedoDraft: () => void;
  onReparse: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <View className="mb-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-2.5 dark:border-blue-900 dark:bg-zinc-800">
      <View className="mb-1 flex-row items-center justify-between gap-2">
        <Text
          className="text-xs font-semibold text-slate-600 dark:text-zinc-300"
          style={{ textAlign }}
        >
          {t("voice.editTranscriptLabel")}
        </Text>
        <View className="flex-row items-center gap-1.5">
          <Pressable
            testID="voice-draft-undo-btn"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canUndo }}
            disabled={!canUndo}
            onPress={onUndoDraft}
            className={`rounded-lg px-2 py-0.5 ${
              canUndo ? "bg-white dark:bg-zinc-700" : "opacity-40"
            }`}
          >
            <Text className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">
              {t("voice.undoTranscript")}
            </Text>
          </Pressable>
          <Pressable
            testID="voice-draft-redo-btn"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canRedo }}
            disabled={!canRedo}
            onPress={onRedoDraft}
            className={`rounded-lg px-2 py-0.5 ${
              canRedo ? "bg-white dark:bg-zinc-700" : "opacity-40"
            }`}
          >
            <Text className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">
              {t("voice.redoTranscript")}
            </Text>
          </Pressable>
        </View>
      </View>
      <TextInput
        testID="voice-edit-transcript-input"
        value={draftTranscript}
        onChangeText={onChangeDraft}
        multiline
        accessibilityLabel={t("voice.editTranscriptLabel")}
        className="min-h-[44px] rounded-xl bg-white px-3 py-2 text-sm text-slate-900 dark:bg-zinc-900 dark:text-zinc-100"
        style={{ textAlign }}
      />
      {validationError ? (
        <Text
          testID="voice-transcript-validation-error"
          accessibilityLiveRegion="assertive"
          className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400"
          style={{ textAlign }}
        >
          {validationError === "too_long"
            ? t("voice.transcriptTooLong", { max: MAX_VOICE_TRANSCRIPT_LENGTH })
            : t("voice.transcriptEmpty")}
        </Text>
      ) : null}
      <TouchableOpacity
        testID="voice-reparse-btn"
        accessibilityRole="button"
        onPress={onReparse}
        className="mt-2 items-center rounded-xl bg-blue-600 py-2"
      >
        <Text className="text-xs font-bold text-white">
          {t("voice.reparseAction")}
        </Text>
      </TouchableOpacity>
    </View>
  );
};
