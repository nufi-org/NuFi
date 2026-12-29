import { useState } from "react";
import { resolveFollowUpReady } from "./voiceReviewFooterModel";

export const useVoiceFollowUp = (
  onApplyFollowUp:
    | ((commandText: string) => Promise<boolean> | boolean)
    | undefined,
) => {
  const [followUpText, setFollowUpText] = useState("");
  const [applyingFollowUp, setApplyingFollowUp] = useState(false);

  const handleFollowUpSubmit = async () => {
    const trimmed = followUpText.trim();
    if (!trimmed) return;
    if (!onApplyFollowUp) return;
    if (applyingFollowUp) return;
    setApplyingFollowUp(true);
    try {
      const ok = await onApplyFollowUp(trimmed);
      if (ok) setFollowUpText("");
    } finally {
      setApplyingFollowUp(false);
    }
  };

  return {
    followUpText,
    setFollowUpText,
    applyingFollowUp,
    followUpReady: resolveFollowUpReady(followUpText, applyingFollowUp),
    handleFollowUpSubmit,
  };
};
