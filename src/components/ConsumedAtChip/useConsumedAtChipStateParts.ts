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
import { useProportionalScale } from "@/src/utils/scaling";
import { useColorScheme } from "nativewind";
import {
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, TextInput } from "react-native";
import {
  applyDraftAction,
  buildChipLabel,
  createInitialDraftState,
  formatDraftDateLabel,
  type TimeDraftState,
} from "./timeDraftModel";

interface ConsumedAtOptionsInput {
  readonly value?: Date;
  readonly onChange?: (nextDate: Date, preset: ConsumedAtPresetId) => void;
  readonly variant: "compact" | "form";
  readonly disabled: boolean;
}

const hasControlledBinding = (options: ConsumedAtOptionsInput): boolean =>
  options.value !== undefined && options.onChange !== undefined;

const resolveActivePreset = (
  isControlled: boolean,
  controlledValue: Date | undefined,
  contextPreset: ConsumedAtPresetId,
): ConsumedAtPresetId => {
  if (isControlled && controlledValue) {
    return detectConsumedAtPreset(controlledValue);
  }
  return contextPreset;
};

const resolveHighlightedOverride = (params: {
  isControlled: boolean;
  isCurrentToday: boolean;
  activePreset: ConsumedAtPresetId;
  contextOverride: boolean;
}): boolean =>
  params.isControlled
    ? !params.isCurrentToday || params.activePreset !== "now"
    : params.contextOverride || !params.isCurrentToday;

const commitConsumedAtDate = (params: {
  isControlled: boolean;
  onChange?: (nextDate: Date, preset: ConsumedAtPresetId) => void;
  setContextDate: (date: Date, preset?: ConsumedAtPresetId) => void;
  date: Date;
  preset: ConsumedAtPresetId;
}) => {
  if (params.isControlled && params.onChange) {
    params.onChange(params.date, params.preset);
    return;
  }
  params.setContextDate(params.date, params.preset);
};

export function useConsumedAtEnvironment(options: ConsumedAtOptionsInput) {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const ctx = useEntryTimestamp();
  const { timeFormat, toggleTimeFormat } = ctx;
  const isControlled = hasControlledBinding(options);
  const currentDate = isControlled && options.value ? options.value : ctx.consumedAt;
  const activePreset = useMemo<ConsumedAtPresetId>(
    () => resolveActivePreset(isControlled, options.value, ctx.preset),
    [options.value, ctx.preset, isControlled],
  );
  const isCurrentToday = useMemo(
    () => isSameLocalDay(currentDate, new Date()),
    [currentDate],
  );
  const isHighlightedOverride = resolveHighlightedOverride({
    isControlled,
    isCurrentToday,
    activePreset,
    contextOverride: ctx.isOverride,
  });
  const applyCommittedDate = (date: Date, preset: ConsumedAtPresetId) => {
    commitConsumedAtDate({
      isControlled,
      onChange: options.onChange,
      setContextDate: ctx.setConsumedAt,
      date,
      preset,
    });
  };
  return {
    t,
    i18n,
    isDark: colorScheme === "dark",
    isRTL: i18n.dir() === "rtl",
    responsiveSize,
    timeFormat,
    toggleTimeFormat,
    currentDate,
    activePreset,
    isHighlightedOverride,
    applyCommittedDate,
  };
}

export function useConsumedAtDraftState(
  currentDate: Date,
  timeFormat: TimeFormatPreference,
) {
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
    : isSameLocalDay(currentDate, nowRefDate);
  return {
    open,
    setOpen,
    nativePickerMode,
    setNativePickerMode,
    draft,
    dispatch,
    draftPeriod,
    isDraftToday,
    scrollViewRef,
    timeInputRef,
    hourInputRef,
  };
}

export function useConsumedAtChipLabels(params: {
  t: ReturnType<typeof useTranslation>["t"];
  language: string;
  currentDate: Date;
  activePreset: ConsumedAtPresetId;
  timeFormat: TimeFormatPreference;
  draft: TimeDraftState;
}) {
  const { t, language, currentDate, activePreset, timeFormat, draft } = params;
  const formattedDraftDate = useMemo(
    () =>
      formatDraftDateLabel({
        draftDay: draft.draftDay,
        draftDateObj: draft.draftDateObj,
        language,
        t,
      }),
    [draft.draftDateObj, draft.draftDay, language, t],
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
      language,
      t,
    });
  }, [activePreset, currentDate, language, t, timeFormat, timeLabels]);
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
  return { formattedDraftDate, chipLabel, formattedDraftDisplayTime };
}
