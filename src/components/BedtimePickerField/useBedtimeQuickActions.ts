import { useCallback } from "react";
import { Keyboard } from "react-native";
import { resolveSteppedBedtime } from "./bedtimeModel";

interface UseBedtimeQuickActionsParams {
  displayedHHMM: string;
  bedHour: number;
  onChangeBedtime: (next: string | null) => void;
  setDraftText: (text: string) => void;
}

export const useBedtimeQuickActions = ({
  displayedHHMM,
  bedHour,
  onChangeBedtime,
  setDraftText,
}: UseBedtimeQuickActionsParams) => {
  const handleStepMinutes = useCallback(
    (deltaMinutes: number) => {
      Keyboard.dismiss();
      const nextHHMM = resolveSteppedBedtime({
        displayedHHMM,
        bedHour,
        deltaMinutes,
      });
      onChangeBedtime(nextHHMM);
      setDraftText(nextHHMM);
    },
    [displayedHHMM, onChangeBedtime, setDraftText, bedHour],
  );

  const handlePreset = useCallback(
    (preset: string) => {
      Keyboard.dismiss();
      onChangeBedtime(preset);
      setDraftText(preset);
    },
    [onChangeBedtime, setDraftText],
  );

  const handleReset = useCallback(() => {
    Keyboard.dismiss();
    onChangeBedtime(null);
  }, [onChangeBedtime]);

  return { handleStepMinutes, handlePreset, handleReset };
};
