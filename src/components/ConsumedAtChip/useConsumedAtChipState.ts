import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import {
  detectConsumedAtPreset,
  formatLocalDayKey,
  formatTimeForDisplay,
  isSameLocalDay,
  isValidLocalDateInput,
  to12HourParts,
  type ConsumedAtPresetId,
  type MeridiemPeriod,
  type TimeFormatPreference,
} from "@/src/utils/consumedAt";
import { useProportionalScale, type ScaleOptions } from "@/src/utils/scaling";
import { useColorScheme } from "nativewind";
import {
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentRef,
  type Dispatch,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, TextInput } from "react-native";
import {
  applyDraftAction,
  buildChipLabel,
  createInitialDraftState,
  formatDraftDateLabel,
  resolveCustomCommit,
  resolvePresetCommit,
  type NonCustomPresetId,
  type TimeDraftAction,
  type TimeDraftState,
  type TranslationFn,
} from "./timeDraftModel";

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
) => ({
  chipMinHeight:
    variant === "form"
      ? responsiveSize(44, { min: 40, max: 50 })
      : responsiveSize(32, { min: 30, max: 38 }),
  chipFontSize:
    variant === "form"
      ? responsiveSize(13, { min: 12, max: 15 })
      : responsiveSize(12, { min: 11, max: 13 }),
  toggleFontSize: responsiveSize(11, { min: 10, max: 12 }),
  toggleMinHeight: responsiveSize(32, { min: 30, max: 36 }),
  closeBtnSize: responsiveSize(34, { min: 32, max: 40 }),
  iconSize:
    variant === "form"
      ? responsiveSize(16, { min: 14, max: 18 })
      : responsiveSize(14, { min: 12, max: 16 }),
  modalMaxWidth: responsiveSize(420, { axis: "width", min: 300, max: 460 }),
  presetMinHeight: responsiveSize(38, { min: 36, max: 44 }),
  presetFontSize: responsiveSize(12, { min: 11, max: 14 }),
  customBtnFontSize: responsiveSize(13, { min: 12, max: 14 }),
  inputHeight: responsiveSize(42, { min: 38, max: 48 }),
  stepperBtnSize: responsiveSize(36, { min: 34, max: 42 }),
  periodMinHeight: responsiveSize(34, { min: 32, max: 40 }),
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

export const useConsumedAtChipState = ({
  value: controlledValue,
  onChange: controlledOnChange,
  variant,
  disabled,
}: UseConsumedAtChipOptions) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();

  const ctx = useEntryTimestamp();
  const { timeFormat, toggleTimeFormat } = ctx;
  const isControlled =
    controlledValue !== undefined && controlledOnChange !== undefined;

  const currentDate = isControlled ? controlledValue : ctx.consumedAt;
  const activePreset = useMemo<ConsumedAtPresetId>(
    () =>
      isControlled ? detectConsumedAtPreset(controlledValue) : ctx.preset,
    [controlledValue, ctx.preset, isControlled],
  );
  const applyCommittedDate = (date: Date, preset: ConsumedAtPresetId) => {
    if (isControlled) {
      controlledOnChange(date, preset);
    } else {
      ctx.setConsumedAt(date, preset);
    }
  };

  const isCurrentToday = useMemo(
    () => isSameLocalDay(currentDate, new Date()),
    [currentDate],
  );
  const isHighlightedOverride = isControlled
    ? !isCurrentToday || activePreset !== "now"
    : ctx.isOverride || !isCurrentToday;

  const [open, setOpen] = useState(false);
  const [nativePickerMode, setNativePickerMode] = useState<"date" | "time" | null>(
    null,
  );
  const [draft, dispatch] = useReducer(applyDraftAction, undefined, () =>
    createInitialDraftState(currentDate, timeFormat, false),
  );

  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const timeInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const hourInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const draftPeriod: MeridiemPeriod = useMemo(
    () => to12HourParts(draft.draftHour24).period,
    [draft.draftHour24],
  );

  const nowRefDate = new Date();
  const isDraftToday = isValidLocalDateInput(draft.draftDay, nowRefDate)
    ? draft.draftDay.trim() === formatLocalDayKey(nowRefDate)
    : isCurrentToday;

  const formattedDraftDate = useMemo(
    () =>
      formatDraftDateLabel({
        draftDay: draft.draftDay,
        draftDateObj: draft.draftDateObj,
        language: i18n.language,
        t,
      }),
    [draft.draftDateObj, draft.draftDay, i18n.language, t],
  );

  const timeLabels = useMemo(
    () => ({ am: t("consumedAt.am"), pm: t("consumedAt.pm") }),
    [t],
  );

  const chipLabel = useMemo(() => {
    const displayTime = formatTimeForDisplay(currentDate, timeFormat, timeLabels);
    return buildChipLabel({
      currentDate,
      activePreset,
      displayTime,
      language: i18n.language,
      t,
    });
  }, [activePreset, currentDate, i18n.language, t, timeFormat, timeLabels]);

  const formattedDraftDisplayTime = useMemo(() => {
    const temp = new Date(
      draft.draftDateObj.getFullYear(),
      draft.draftDateObj.getMonth(),
      draft.draftDateObj.getDate(),
      draft.draftHour24,
      draft.draftMinute,
      0,
      0,
    );
    return formatTimeForDisplay(temp, timeFormat, timeLabels);
  }, [
    draft.draftDateObj,
    draft.draftHour24,
    draft.draftMinute,
    timeFormat,
    timeLabels,
  ]);

  const actions = {
    ...buildDraftDispatchActions(dispatch, timeFormat),
    ...buildLifecycleActions({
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
    }),
    handleFocusCustomTime: () => {
      dispatch({ type: "SET_CUSTOM_FOCUSED", focused: true });
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
        if (Platform.OS === "web") {
          timeInputRef.current?.focus();
        } else {
          hourInputRef.current?.focus();
        }
      }, 60);
    },
  };

  return {
    t,
    isDark,
    isRTL,
    timeFormat,
    activePreset,
    isHighlightedOverride,
    open,
    nativePickerMode,
    setNativePickerMode,
    draft,
    draftPeriod,
    isDraftToday,
    formattedDraftDate,
    chipLabel,
    formattedDraftDisplayTime,
    metrics: buildChipMetrics(variant, responsiveSize),
    scrollViewRef,
    timeInputRef,
    hourInputRef,
    actions,
  };
};

export type ConsumedAtChipViewModel = ReturnType<typeof useConsumedAtChipState>;
