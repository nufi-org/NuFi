import type { VoiceHiddenCalorieSuggestion } from "@/src/utils/voiceMealParser";

export const shouldShowHiddenSuggestions = (
  hiddenSuggestions: VoiceHiddenCalorieSuggestion[] | undefined,
  onAddCompanionSuggestion:
    | ((suggestion: VoiceHiddenCalorieSuggestion) => void)
    | undefined,
): boolean => {
  if (!onAddCompanionSuggestion) return false;
  if (!hiddenSuggestions) return false;
  return hiddenSuggestions.length > 0;
};

export const shouldShowFollowUp = ({
  editingTranscript,
  onApplyFollowUp,
  itemsCount,
}: {
  editingTranscript: boolean;
  onApplyFollowUp: ((commandText: string) => Promise<boolean> | boolean) | undefined;
  itemsCount: number;
}): boolean => {
  if (editingTranscript) return false;
  if (!onApplyFollowUp) return false;
  return itemsCount > 0;
};

export const resolveFollowUpReady = (
  followUpText: string,
  applyingFollowUp: boolean,
): boolean => {
  if (applyingFollowUp) return false;
  return followUpText.trim().length > 0;
};

export const isSaveDisabled = (
  isSaving: boolean,
  matchedCount: number,
): boolean => {
  if (isSaving) return true;
  return matchedCount === 0;
};
