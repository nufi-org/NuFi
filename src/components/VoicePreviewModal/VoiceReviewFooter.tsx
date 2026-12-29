import React from "react";
import type { VoiceHiddenCalorieSuggestion } from "@/src/utils/voiceMealParser";
import type { VoiceTotals } from "./voicePreviewModel";
import {
  VoiceFollowUpRow,
  VoiceHiddenSuggestions,
  VoiceReviewActionButtons,
  VoiceReviewTotals,
} from "./VoiceReviewFooterParts";
import {
  shouldShowFollowUp,
  shouldShowHiddenSuggestions,
} from "./voiceReviewFooterModel";
import { useVoiceFollowUp } from "./useVoiceFollowUp";

interface VoiceReviewFooterProps {
  hiddenSuggestions?: VoiceHiddenCalorieSuggestion[];
  onAddCompanionSuggestion?: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  editingTranscript: boolean;
  itemsCount: number;
  textAlign: "left" | "right";
  onApplyFollowUp?: (commandText: string) => Promise<boolean> | boolean;
  matchedCount: number;
  totals: VoiceTotals;
  isSaving: boolean;
  onCancel: () => void;
  onConfirmSave: () => void;
}

export const VoiceReviewFooter = ({
  hiddenSuggestions,
  onAddCompanionSuggestion,
  editingTranscript,
  itemsCount,
  textAlign,
  onApplyFollowUp,
  matchedCount,
  totals,
  isSaving,
  onCancel,
  onConfirmSave,
}: VoiceReviewFooterProps) => {
  const followUp = useVoiceFollowUp(onApplyFollowUp);
  const showSuggestions = shouldShowHiddenSuggestions(
    hiddenSuggestions,
    onAddCompanionSuggestion,
  );
  const showFollowUp = shouldShowFollowUp({
    editingTranscript,
    onApplyFollowUp,
    itemsCount,
  });

  return (
    <>
      {showSuggestions && hiddenSuggestions && onAddCompanionSuggestion ? (
        <VoiceHiddenSuggestions
          hiddenSuggestions={hiddenSuggestions}
          onAddCompanionSuggestion={onAddCompanionSuggestion}
          textAlign={textAlign}
        />
      ) : null}
      {showFollowUp ? (
        <VoiceFollowUpRow
          textAlign={textAlign}
          followUpText={followUp.followUpText}
          setFollowUpText={followUp.setFollowUpText}
          followUpReady={followUp.followUpReady}
          handleFollowUpSubmit={followUp.handleFollowUpSubmit}
          applyingFollowUp={followUp.applyingFollowUp}
        />
      ) : null}
      {matchedCount > 0 ? <VoiceReviewTotals totals={totals} /> : null}
      <VoiceReviewActionButtons
        isSaving={isSaving}
        matchedCount={matchedCount}
        onCancel={onCancel}
        onConfirmSave={onConfirmSave}
      />
    </>
  );
};
