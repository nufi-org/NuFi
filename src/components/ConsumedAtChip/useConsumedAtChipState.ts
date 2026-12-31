import { Platform, ScrollView, TextInput } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { ComponentRef, Dispatch } from "react";
import {
  type ConsumedAtPresetId,
  type MeridiemPeriod,
  type TimeFormatPreference,
} from "@/src/utils/consumedAt";
import type { ScaleOptions } from "@/src/utils/scaling";
import {
  resolveCustomCommit,
  resolvePresetCommit,
  type NonCustomPresetId,
  type TimeDraftAction,
  type TimeDraftState,
  type TranslationFn,
} from "./timeDraftModel";
import {
  useConsumedAtChipLabels,
  useConsumedAtDraftState,
  useConsumedAtEnvironment,
} from "./useConsumedAtChipStateParts";

export interface UseConsumedAtChipOptions {
  readonly value?: Date;
  readonly onChange?: (nextDate: Date, preset: ConsumedAtPresetId) => void;
  readonly variant: "compact" | "form";
  readonly disabled: boolean;
}

type ResponsiveSizeFn = (size: number, options?: ScaleOptions) => number;

const buildChipMetrics = (
  variant: "compact" | "form",
  responsiveSize: ResponsiveSizeFn,
  floorTarget: number,
) => ({
  floorTarget,
  chipMinHeight: Math.max(
    floorTarget,
    variant === "form"
      ? responsiveSize(44, { min: 40, max: 50 })
      : responsiveSize(32, { min: 30, max: 38 }),
  ),
  chipFontSize:
    variant === "form"
      ? responsiveSize(13, { min: 12, max: 15 })
      : responsiveSize(12, { min: 11, max: 13 }),
  toggleFontSize: responsiveSize(11, { min: 10, max: 12 }),
  toggleMinHeight: Math.max(floorTarget, responsiveSize(32, { min: 30, max: 36 })),
  closeBtnSize: Math.max(floorTarget, responsiveSize(34, { min: 32, max: 40 })),
  iconSize:
    variant === "form"
      ? responsiveSize(16, { min: 14, max: 18 })
      : responsiveSize(14, { min: 12, max: 16 }),
  modalMaxWidth: responsiveSize(420, { axis: "width", min: 300, max: 460 }),
  presetMinHeight: Math.max(floorTarget, responsiveSize(38, { min: 36, max: 44 })),
  presetFontSize: responsiveSize(12, { min: 11, max: 14 }),
  customBtnFontSize: responsiveSize(13, { min: 12, max: 14 }),
  inputHeight: Math.max(floorTarget, responsiveSize(42, { min: 38, max: 48 })),
  stepperBtnSize: Math.max(floorTarget, responsiveSize(36, { min: 34, max: 42 })),
  periodMinHeight: Math.max(floorTarget, responsiveSize(34, { min: 32, max: 40 })),
});

const buildDraftDispatchActions = (
  dispatch: Dispatch<TimeDraftAction>,
  timeFormat: TimeFormatPreference,
) => ({
  handleSetYesterday: () =>
    dispatch({ type: "SET_YESTERDAY", now: new Date() }),
  handleChangeDay: (day: string) => dispatch({ type: "SET_DAY", day }),
  handleMarkCustomFocused: () =>
    dispatch({ type: "SET_CUSTOM_FOCUSED", focused: true }),
  handleStepHour: (delta: number) =>
    dispatch({ type: "STEP_HOUR", delta, timeFormat, now: new Date() }),
  handleStepMinute: (delta: number) =>
    dispatch({ type: "STEP_MINUTE", delta, timeFormat, now: new Date() }),
  handleSelectPeriod: (period: MeridiemPeriod) =>
    dispatch({ type: "SELECT_PERIOD", period, timeFormat, now: new Date() }),
  handleChangeHourInput: (text: string) =>
    dispatch({ type: "CHANGE_HOUR_INPUT", text, timeFormat }),
  handleBlurHourInput: () =>
    dispatch({ type: "BLUR_HOUR_INPUT", timeFormat, now: new Date() }),
  handleChangeMinuteInput: (text: string) =>
    dispatch({ type: "CHANGE_MINUTE_INPUT", text, timeFormat }),
  handleBlurMinuteInput: () =>
    dispatch({ type: "BLUR_MINUTE_INPUT", timeFormat, now: new Date() }),
  handleChangeTimeText: (text: string) =>
    dispatch({ type: "CHANGE_TIME_TEXT", text, timeFormat }),
});

interface LifecycleActionsInput {
  readonly disabled: boolean;
  readonly open: boolean;
  readonly currentDate: Date;
  readonly activePreset: ConsumedAtPresetId;
  readonly timeFormat: TimeFormatPreference;
  readonly draft: TimeDraftState;
  readonly nativePickerMode: "date" | "time" | null;
  readonly setOpen: (v: boolean) => void;
  readonly setNativePickerMode: (v: "date" | "time" | null) => void;
  readonly toggleTimeFormat: () => void;
  readonly applyCommittedDate: (date: Date, preset: ConsumedAtPresetId) => void;
  readonly dispatch: Dispatch<TimeDraftAction>;
  readonly t: TranslationFn;
}

const buildLifecycleActions = (input: LifecycleActionsInput) => {
  const {
    disabled,
    open,
    currentDate,
    activePreset,
    timeFormat,
    draft,
    nativePickerMode,
    setOpen,
    setNativePickerMode,
    toggleTimeFormat,
    applyCommittedDate,
    dispatch,
    t,
  } = input;

  return {
    openPicker: () => {
      if (disabled) return;
      dispatch({
        type: "RESET_FROM_DATE",
        date: currentDate,
        timeFormat,
        customFocused: activePreset === "custom",
      });
      setNativePickerMode(null);
      setOpen(true);
    },
    closePicker: () => setOpen(false),
    handleToggleFormat: () => {
      const nextFormat: TimeFormatPreference =
        timeFormat === "24h" ? "12h" : "24h";
      toggleTimeFormat();
      if (open) {
        dispatch({ type: "REFORMAT_FORMAT", nextFormat });
      }
    },
    handleSelectPreset: (presetId: NonCustomPresetId) => {
      const resolved = resolvePresetCommit(presetId, draft, new Date());
      applyCommittedDate(resolved.date, resolved.preset);
      setOpen(false);
    },
    handleApplyCustom: () => {
      const result = resolveCustomCommit({
        draft,
        timeFormat,
        platformOs: Platform.OS,
        invalidErrorText: t("consumedAt.invalidDateTime"),
        now: new Date(),
      });
      if (!result.ok) {
        dispatch({ type: "SET_ERROR", errorText: result.errorText });
        return;
      }
      dispatch({ type: "SET_ERROR", errorText: null });
      applyCommittedDate(result.date, result.preset);
      setOpen(false);
    },
    handleNativePickerChange: (selected?: Date) => {
      if (Platform.OS === "android") {
        setNativePickerMode(null);
      }
      if (!selected || !nativePickerMode) return;
      dispatch({
        type: "APPLY_NATIVE_SELECTION",
        selected,
        pickerMode: nativePickerMode,
        timeFormat,
        now: new Date(),
      });
    },
  };
};

interface ConsumedAtActionsParams extends LifecycleActionsInput {
  readonly scrollViewRef: React.RefObject<ComponentRef<typeof ScrollView> | null>;
  readonly timeInputRef: React.RefObject<ComponentRef<typeof TextInput> | null>;
  readonly hourInputRef: React.RefObject<ComponentRef<typeof TextInput> | null>;
}

const buildConsumedAtActions = (input: ConsumedAtActionsParams) => ({
  ...buildDraftDispatchActions(input.dispatch, input.timeFormat),
  ...buildLifecycleActions(input),
  handleFocusCustomTime: () => {
    input.dispatch({ type: "SET_CUSTOM_FOCUSED", focused: true });
    setTimeout(() => {
      input.scrollViewRef.current?.scrollToEnd({ animated: true });
      if (Platform.OS === "web") {
        input.timeInputRef.current?.focus();
      } else {
        input.hourInputRef.current?.focus();
      }
    }, 60);
  },
});

export const useConsumedAtChipState = (
  options: UseConsumedAtChipOptions,
) => {
  const env = useConsumedAtEnvironment(options);
  const modeTokens = useModeTokens();
  const floorTarget = Math.max(
    modeTokens.targetSize,
    modeTokens.isMedical ? 44 : 0,
  );
  const draftState = useConsumedAtDraftState(env.currentDate, env.timeFormat);
  const labels = useConsumedAtChipLabels({
    t: env.t,
    language: env.i18n.language,
    currentDate: env.currentDate,
    activePreset: env.activePreset,
    timeFormat: env.timeFormat,
    draft: draftState.draft,
  });
  const actions = buildConsumedAtActions({
    disabled: options.disabled,
    open: draftState.open,
    currentDate: env.currentDate,
    activePreset: env.activePreset,
    timeFormat: env.timeFormat,
    draft: draftState.draft,
    nativePickerMode: draftState.nativePickerMode,
    setOpen: draftState.setOpen,
    setNativePickerMode: draftState.setNativePickerMode,
    toggleTimeFormat: env.toggleTimeFormat,
    applyCommittedDate: env.applyCommittedDate,
    dispatch: draftState.dispatch,
    t: env.t,
    scrollViewRef: draftState.scrollViewRef,
    timeInputRef: draftState.timeInputRef,
    hourInputRef: draftState.hourInputRef,
  });

  return {
    t: env.t,
    isDark: env.isDark,
    isRTL: env.isRTL,
    timeFormat: env.timeFormat,
    activePreset: env.activePreset,
    isHighlightedOverride: env.isHighlightedOverride,
    open: draftState.open,
    nativePickerMode: draftState.nativePickerMode,
    setNativePickerMode: draftState.setNativePickerMode,
    draft: draftState.draft,
    draftPeriod: draftState.draftPeriod,
    isDraftToday: draftState.isDraftToday,
    formattedDraftDate: labels.formattedDraftDate,
    chipLabel: labels.chipLabel,
    formattedDraftDisplayTime: labels.formattedDraftDisplayTime,
    metrics: buildChipMetrics(options.variant, env.responsiveSize, floorTarget),
    scrollViewRef: draftState.scrollViewRef,
    timeInputRef: draftState.timeInputRef,
    hourInputRef: draftState.hourInputRef,
    actions,
  };
};

export type ConsumedAtChipViewModel = ReturnType<typeof useConsumedAtChipState>;
