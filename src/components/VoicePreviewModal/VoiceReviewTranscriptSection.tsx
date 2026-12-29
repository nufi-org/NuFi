import React from "react";
import { Text, View } from "react-native";
import { VoiceTranscriptEditor } from "./VoiceTranscriptEditor";

interface VoiceReviewTranscriptSectionProps {
  editingTranscript: boolean;
  spokenText: string;
  textAlign: "left" | "right";
  draftTranscript: string;
  canUndo: boolean;
  canRedo: boolean;
  validationError: "empty" | "too_long" | null;
  onChangeDraft: (text: string) => void;
  onUndoDraft: () => void;
  onRedoDraft: () => void;
  onReparse: () => void;
}

export const VoiceReviewTranscriptSection = ({
  editingTranscript,
  spokenText,
  textAlign,
  draftTranscript,
  canUndo,
  canRedo,
  validationError,
  onChangeDraft,
  onUndoDraft,
  onRedoDraft,
  onReparse,
}: VoiceReviewTranscriptSectionProps) => {
  if (editingTranscript) {
    return (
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
    );
  }
  if (!spokenText) return null;
  return (
    <View className="mb-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-zinc-800">
      <Text
        className="text-xs text-slate-600 dark:text-zinc-300"
        style={{ textAlign }}
      >
        {spokenText}
      </Text>
    </View>
  );
};
