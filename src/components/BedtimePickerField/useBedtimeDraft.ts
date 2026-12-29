import { useCallback, useEffect, useState } from "react";
import {
  resolveBedtimeDraftCommit,
  resolveCompleteClockInput,
} from "./bedtimeModel";

interface UseBedtimeDraftParams {
  displayedHHMM: string;
  hasCustomValue: boolean;
  onChangeBedtime: (next: string | null) => void;
}

export const useBedtimeDraft = ({
  displayedHHMM,
  hasCustomValue,
  onChangeBedtime,
}: UseBedtimeDraftParams) => {
  const [draftText, setDraftText] = useState(displayedHHMM);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing) setDraftText(displayedHHMM);
  }, [displayedHHMM, isEditing]);

  const commitDraft = useCallback(
    (raw: string) => {
      const result = resolveBedtimeDraftCommit({
        raw,
        displayedHHMM,
        hasCustomValue,
      });
      if (result.nextValue !== undefined) onChangeBedtime(result.nextValue);
      setDraftText(result.draftText);
    },
    [displayedHHMM, hasCustomValue, onChangeBedtime],
  );

  const handleFocus = useCallback(() => {
    setDraftText(displayedHHMM);
    setIsEditing(true);
  }, [displayedHHMM]);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    commitDraft(draftText);
  }, [commitDraft, draftText]);

  const handleChangeText = useCallback(
    (text: string) => {
      setDraftText(text);
      const maybeFull = resolveCompleteClockInput(text);
      if (maybeFull) onChangeBedtime(maybeFull);
    },
    [onChangeBedtime],
  );

  const handleSubmit = useCallback(() => {
    setIsEditing(false);
    commitDraft(draftText);
  }, [commitDraft, draftText]);

  return {
    draftText,
    isEditing,
    setDraftText,
    handleFocus,
    handleBlur,
    handleChangeText,
    handleSubmit,
  };
};
