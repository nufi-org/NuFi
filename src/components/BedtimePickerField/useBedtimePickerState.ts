import { useBedtimeDraft } from "./useBedtimeDraft";
import { useBedtimeQuickActions } from "./useBedtimeQuickActions";
import { useBedtimeSchedule } from "./useBedtimeSchedule";

interface UseBedtimePickerStateParams {
  value?: string | null;
  fallbackValue?: string | null;
  hasCustomValue: boolean;
  onChangeBedtime: (next: string | null) => void;
}

export const useBedtimePickerState = ({
  value,
  fallbackValue,
  hasCustomValue,
  onChangeBedtime,
}: UseBedtimePickerStateParams) => {
  const { resolvedSchedule, displayedHHMM } = useBedtimeSchedule({
    value,
    fallbackValue,
  });
  const draft = useBedtimeDraft({
    displayedHHMM,
    hasCustomValue,
    onChangeBedtime,
  });
  const quick = useBedtimeQuickActions({
    displayedHHMM,
    bedHour: resolvedSchedule.bedHour,
    onChangeBedtime,
    setDraftText: draft.setDraftText,
  });
  return {
    resolvedSchedule,
    displayedHHMM,
    draftText: draft.draftText,
    isEditing: draft.isEditing,
    handleStepMinutes: quick.handleStepMinutes,
    handleFocus: draft.handleFocus,
    handleBlur: draft.handleBlur,
    handleChangeText: draft.handleChangeText,
    handleSubmit: draft.handleSubmit,
    handlePreset: quick.handlePreset,
    handleReset: quick.handleReset,
  };
};
