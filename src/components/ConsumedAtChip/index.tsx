import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  applyConsumedAtPreset,
  clampNotInFuture,
  combineLocalDateAndTime,
  detectConsumedAtPreset,
  formatLocalDayKey,
  formatTimeForDisplay,
  formatTimeInputForFormat,
  isSameLocalDay,
  isValidLocalDateInput,
  normalizeDigits,
  parseFlexibleTimeInput,
  to12HourParts,
  to24Hour,
  type ConsumedAtPresetId,
  type MeridiemPeriod,
  type TimeFormatPreference,
} from "@/src/utils/consumedAt";
import { useProportionalScale } from "@/src/utils/scaling";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { format, subDays } from "date-fns";
import { useColorScheme } from "nativewind";
import React, { useMemo, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

export interface ConsumedAtChipProps {
  /** Optional controlled value (when editing an existing record). Defaults to EntryTimestampContext. */
  value?: Date;
  /** Optional controlled change handler (pair with value). */
  onChange?: (nextDate: Date, preset: ConsumedAtPresetId) => void;
  /** Visual density variant for tight modal bars vs form rows. */
  variant?: "compact" | "form";
  /** Disable interaction while submitting. */
  disabled?: boolean;
  testID?: string;
}

const RELATIVE_PRESETS: Exclude<ConsumedAtPresetId, "custom">[] = [
  "now",
  "minus_15m",
  "minus_30m",
  "minus_1h",
];

const CLOCK_PRESETS: Exclude<ConsumedAtPresetId, "custom">[] = [
  "morning",
  "midday",
  "evening",
];

const PRESET_LABEL_KEYS: Record<Exclude<ConsumedAtPresetId, "custom">, string> = {
  now: "consumedAt.now",
  minus_15m: "consumedAt.minus15m",
  minus_30m: "consumedAt.minus30m",
  minus_1h: "consumedAt.minus1h",
  morning: "consumedAt.morning",
  midday: "consumedAt.midday",
  evening: "consumedAt.evening",
};

const NON_TODAY_PRESET_LABEL_KEYS: Record<
  Exclude<ConsumedAtPresetId, "custom">,
  string
> = {
  now: "consumedAt.atThisTime",
  minus_15m: "consumedAt.minus15mFromTime",
  minus_30m: "consumedAt.minus30mFromTime",
  minus_1h: "consumedAt.minus1hFromTime",
  morning: "consumedAt.morning",
  midday: "consumedAt.midday",
  evening: "consumedAt.evening",
};

const formatShortDate = (
  dateObj: Date,
  fallbackDayKey: string,
  language: string,
): string => {
  try {
    return format(dateObj, "MMM d", {
      locale: getDateLocale(language),
    });
  } catch {
    return fallbackDayKey;
  }
};

const toTwoDigit = (n: number): string => String(Math.max(0, Math.trunc(n))).padStart(2, "0");

const formatDraftTimeFromParts = (
  hour24: number,
  minute: number,
  timeFormat: TimeFormatPreference,
): string => {
  if (timeFormat === "12h") {
    const { hour12 } = to12HourParts(hour24);
    return `${toTwoDigit(hour12)}:${toTwoDigit(minute)}`;
  }
  return `${toTwoDigit(hour24)}:${toTwoDigit(minute)}`;
};

export const ConsumedAtChip: React.FC<ConsumedAtChipProps> = ({
  value: controlledValue,
  onChange: controlledOnChange,
  variant = "compact",
  disabled = false,
  testID = "consumed-at-chip",
}) => {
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
  const activePreset = useMemo<ConsumedAtPresetId>(() => {
    if (!isControlled) return ctx.preset;
    return detectConsumedAtPreset(controlledValue);
  }, [controlledValue, ctx.preset, isControlled]);

  const isCurrentToday = useMemo(
    () => isSameLocalDay(currentDate, new Date()),
    [currentDate],
  );
  const isHighlightedOverride = isControlled
    ? !isCurrentToday || activePreset !== "now"
    : ctx.isOverride || !isCurrentToday;

  const [open, setOpen] = useState(false);
  const [customFocused, setCustomFocused] = useState(false);
  const [draftDay, setDraftDay] = useState(() => formatLocalDayKey(currentDate));
  const [draftHour24, setDraftHour24] = useState(() => currentDate.getHours());
  const [draftMinute, setDraftMinute] = useState(() => currentDate.getMinutes());
  const [draftTime, setDraftTime] = useState(() =>
    formatTimeInputForFormat(currentDate, timeFormat),
  );
  const [draftHourInput, setDraftHourInput] = useState(() =>
    timeFormat === "12h"
      ? toTwoDigit(to12HourParts(currentDate.getHours()).hour12)
      : toTwoDigit(currentDate.getHours()),
  );
  const [draftMinuteInput, setDraftMinuteInput] = useState(() =>
    toTwoDigit(currentDate.getMinutes()),
  );
  const [draftDateObj, setDraftDateObj] = useState<Date>(() => currentDate);
  const [nativePickerMode, setNativePickerMode] = useState<"date" | "time" | null>(
    null,
  );
  const [errorText, setErrorText] = useState<string | null>(null);

  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const timeInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const hourInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const draftPeriod: MeridiemPeriod = useMemo(
    () => to12HourParts(draftHour24).period,
    [draftHour24],
  );
  const draftHour12 = useMemo(
    () => to12HourParts(draftHour24).hour12,
    [draftHour24],
  );

  const syncDraftFromParts = (
    nextHour24: number,
    nextMinute: number,
    formatPref: TimeFormatPreference = timeFormat,
    nextDayStr: string = draftDay,
  ) => {
    const safeH = ((Math.trunc(nextHour24) % 24) + 24) % 24;
    const safeM = ((Math.trunc(nextMinute) % 60) + 60) % 60;
    setDraftHour24(safeH);
    setDraftMinute(safeM);
    setDraftTime(formatDraftTimeFromParts(safeH, safeM, formatPref));
    setDraftHourInput(
      formatPref === "12h"
        ? toTwoDigit(to12HourParts(safeH).hour12)
        : toTwoDigit(safeH),
    );
    setDraftMinuteInput(toTwoDigit(safeM));
    const combined = combineLocalDateAndTime(
      nextDayStr,
      `${toTwoDigit(safeH)}:${toTwoDigit(safeM)}`,
      new Date(),
    );
    if (combined) {
      setDraftDateObj(combined);
    }
    setErrorText(null);
  };

  const handleToggleFormat = () => {
    const nextFormat: TimeFormatPreference = timeFormat === "24h" ? "12h" : "24h";
    toggleTimeFormat();
    if (open) {
      // Re-format draft time inputs seamlessly without losing selected hour/minute
      setDraftTime(formatDraftTimeFromParts(draftHour24, draftMinute, nextFormat));
      setDraftHourInput(
        nextFormat === "12h"
          ? toTwoDigit(to12HourParts(draftHour24).hour12)
          : toTwoDigit(draftHour24),
      );
      setErrorText(null);
    }
  };

  const todayKeyNow = formatLocalDayKey(new Date());
  const isDraftToday = isValidLocalDateInput(draftDay, new Date())
    ? draftDay.trim() === todayKeyNow
    : isCurrentToday;

  const formattedDraftDate = useMemo(() => {
    const now = new Date();
    const yesterdayKey = formatLocalDayKey(subDays(now, 1));
    if (draftDay.trim() === yesterdayKey) {
      return t("consumedAt.yesterday");
    }
    const parsed = combineLocalDateAndTime(draftDay, "12:00", now) ?? draftDateObj;
    return formatShortDate(parsed, draftDay, i18n.language);
  }, [draftDateObj, draftDay, i18n.language, t]);

  const openPicker = () => {
    if (disabled) return;
    const h = currentDate.getHours();
    const m = currentDate.getMinutes();
    setDraftDay(formatLocalDayKey(currentDate));
    setDraftHour24(h);
    setDraftMinute(m);
    setDraftTime(formatDraftTimeFromParts(h, m, timeFormat));
    setDraftHourInput(
      timeFormat === "12h" ? toTwoDigit(to12HourParts(h).hour12) : toTwoDigit(h),
    );
    setDraftMinuteInput(toTwoDigit(m));
    setDraftDateObj(new Date(currentDate.getTime()));
    setNativePickerMode(null);
    setCustomFocused(activePreset === "custom");
    setErrorText(null);
    setOpen(true);
  };

  const commitValue = (nextDate: Date, nextPreset: ConsumedAtPresetId) => {
    const now = new Date();
    const clamped = clampNotInFuture(nextDate, now);
    const effectivePreset: ConsumedAtPresetId =
      !isSameLocalDay(clamped, now) && nextPreset === "now"
        ? "custom"
        : nextPreset;
    if (isControlled) {
      controlledOnChange(clamped, effectivePreset);
    } else {
      ctx.setConsumedAt(clamped, effectivePreset);
    }
    setOpen(false);
  };

  const handleSelectPreset = (presetId: Exclude<ConsumedAtPresetId, "custom">) => {
    const now = new Date();
    const anchorWithTime =
      combineLocalDateAndTime(
        draftDay,
        `${toTwoDigit(draftHour24)}:${toTwoDigit(draftMinute)}`,
        now,
      ) ?? draftDateObj;
    const isAnchorToday = isSameLocalDay(anchorWithTime, now);
    const computed = applyConsumedAtPreset(presetId, anchorWithTime, now, {
      scopeToBaseDay: !isAnchorToday,
    });
    const isComputedToday = isSameLocalDay(computed, now);
    const effectivePreset: ConsumedAtPresetId =
      !isComputedToday &&
      (presetId === "now" ||
        presetId === "minus_15m" ||
        presetId === "minus_30m" ||
        presetId === "minus_1h")
        ? "custom"
        : presetId;

    if (isControlled) {
      controlledOnChange(computed, effectivePreset);
    } else {
      ctx.setConsumedAt(computed, effectivePreset);
    }
    setOpen(false);
  };

  const handleFocusCustomTime = () => {
    setCustomFocused(true);
    setErrorText(null);
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
      if (Platform.OS === "web") {
        timeInputRef.current?.focus();
      } else {
        hourInputRef.current?.focus();
      }
    }, 60);
  };

  const handleApplyCustom = () => {
    const now = new Date();
    if (!isValidLocalDateInput(draftDay, now)) {
      setErrorText(t("consumedAt.invalidDateTime"));
      return;
    }

    const parsedFromText =
      Platform.OS === "web"
        ? parseFlexibleTimeInput(draftTime, {
            timeFormat,
            period: draftPeriod,
          })
        : { hour: draftHour24, minute: draftMinute };

    if (!parsedFromText) {
      setErrorText(t("consumedAt.invalidDateTime"));
      return;
    }

    const hhmm24 = `${toTwoDigit(parsedFromText.hour)}:${toTwoDigit(parsedFromText.minute)}`;
    const combined = combineLocalDateAndTime(draftDay, hhmm24, now);
    if (!combined) {
      setErrorText(t("consumedAt.invalidDateTime"));
      return;
    }
    setErrorText(null);
    commitValue(combined, detectConsumedAtPreset(combined, now));
  };

  const handleSetYesterday = () => {
    const yesterday = subDays(new Date(), 1);
    const nextDay = formatLocalDayKey(yesterday);
    setDraftDay(nextDay);
    const hhmm24 = `${toTwoDigit(draftHour24)}:${toTwoDigit(draftMinute)}`;
    const combined = combineLocalDateAndTime(nextDay, hhmm24, new Date());
    if (combined) {
      setDraftDateObj(combined);
      setErrorText(null);
    }
  };

  const handleStepHour = (delta: number) => {
    syncDraftFromParts(draftHour24 + delta, draftMinute);
  };

  const handleStepMinute = (delta: number) => {
    syncDraftFromParts(draftHour24, draftMinute + delta);
  };

  const handleSelectPeriod = (nextPeriod: MeridiemPeriod) => {
    const nextHour24 = to24Hour(draftHour12, nextPeriod);
    syncDraftFromParts(nextHour24, draftMinute);
  };

  const handleChangeHourInput = (text: string) => {
    const digitsOnly = normalizeDigits(text).replace(/[^0-9]/g, "").slice(0, 2);
    setDraftHourInput(digitsOnly);
    setErrorText(null);
    if (!digitsOnly) return;
    const num = Number(digitsOnly);
    if (!Number.isInteger(num)) return;
    if (timeFormat === "12h") {
      if (num >= 1 && num <= 12) {
        const nextH = to24Hour(num, draftPeriod);
        setDraftHour24(nextH);
        setDraftTime(formatDraftTimeFromParts(nextH, draftMinute, timeFormat));
      }
    } else if (num >= 0 && num <= 23) {
      setDraftHour24(num);
      setDraftTime(formatDraftTimeFromParts(num, draftMinute, timeFormat));
    }
  };

  const handleBlurHourInput = () => {
    const num = Number(normalizeDigits(draftHourInput));
    if (timeFormat === "12h") {
      if (Number.isInteger(num) && num >= 1 && num <= 12) {
        syncDraftFromParts(to24Hour(num, draftPeriod), draftMinute);
        return;
      }
    } else if (Number.isInteger(num) && num >= 0 && num <= 23) {
      syncDraftFromParts(num, draftMinute);
      return;
    }
    syncDraftFromParts(draftHour24, draftMinute);
  };

  const handleChangeMinuteInput = (text: string) => {
    const digitsOnly = normalizeDigits(text).replace(/[^0-9]/g, "").slice(0, 2);
    setDraftMinuteInput(digitsOnly);
    setErrorText(null);
    if (!digitsOnly) return;
    const num = Number(digitsOnly);
    if (Number.isInteger(num) && num >= 0 && num <= 59) {
      setDraftMinute(num);
      setDraftTime(formatDraftTimeFromParts(draftHour24, num, timeFormat));
    }
  };

  const handleBlurMinuteInput = () => {
    const num = Number(normalizeDigits(draftMinuteInput));
    if (Number.isInteger(num) && num >= 0 && num <= 59) {
      syncDraftFromParts(draftHour24, num);
      return;
    }
    syncDraftFromParts(draftHour24, draftMinute);
  };

  const handleChangeTimeText = (text: string) => {
    setDraftTime(text);
    setErrorText(null);
    const parsed = parseFlexibleTimeInput(text, {
      timeFormat,
      period: draftPeriod,
    });
    if (parsed) {
      setDraftHour24(parsed.hour);
      setDraftMinute(parsed.minute);
      setDraftHourInput(
        timeFormat === "12h"
          ? toTwoDigit(to12HourParts(parsed.hour).hour12)
          : toTwoDigit(parsed.hour),
      );
      setDraftMinuteInput(toTwoDigit(parsed.minute));
    }
  };

  const timeLabels = useMemo(
    () => ({ am: t("consumedAt.am"), pm: t("consumedAt.pm") }),
    [t],
  );

  const chipLabel = useMemo(() => {
    const now = new Date();
    const displayTime = formatTimeForDisplay(currentDate, timeFormat, timeLabels);
    const isToday = isSameLocalDay(currentDate, now);

    // Strictly never display literal "Now" / "الآن" when target date is not today
    if (isToday) {
      if (activePreset === "now") {
        return t("consumedAt.now");
      }
      if (
        activePreset === "minus_15m" ||
        activePreset === "minus_30m" ||
        activePreset === "minus_1h"
      ) {
        return t(PRESET_LABEL_KEYS[activePreset]);
      }
      if (
        activePreset === "morning" ||
        activePreset === "midday" ||
        activePreset === "evening"
      ) {
        return t("consumedAt.presetAt", {
          preset: t(PRESET_LABEL_KEYS[activePreset]),
          time: displayTime,
        });
      }
      return t("consumedAt.todayAt", { time: displayTime });
    }

    const dayKey = formatLocalDayKey(currentDate);
    const yesterdayKey = formatLocalDayKey(subDays(now, 1));
    const dateLabel =
      dayKey === yesterdayKey
        ? t("consumedAt.yesterday")
        : formatShortDate(currentDate, dayKey, i18n.language);

    if (
      activePreset === "morning" ||
      activePreset === "midday" ||
      activePreset === "evening"
    ) {
      return t("consumedAt.datePresetAt", {
        date: dateLabel,
        preset: t(PRESET_LABEL_KEYS[activePreset]),
        time: displayTime,
      });
    }

    if (dayKey === yesterdayKey) {
      return t("consumedAt.yesterdayAt", { time: displayTime });
    }
    return `${dateLabel} · ${displayTime}`;
  }, [activePreset, currentDate, i18n.language, t, timeFormat, timeLabels]);

  const formattedDraftDisplayTime = useMemo(() => {
    const temp = new Date(
      draftDateObj.getFullYear(),
      draftDateObj.getMonth(),
      draftDateObj.getDate(),
      draftHour24,
      draftMinute,
      0,
      0,
    );
    return formatTimeForDisplay(temp, timeFormat, timeLabels);
  }, [draftDateObj, draftHour24, draftMinute, timeFormat, timeLabels]);

  const chipMinHeight =
    variant === "form"
      ? responsiveSize(44, { min: 40, max: 50 })
      : responsiveSize(32, { min: 30, max: 38 });
  const chipFontSize =
    variant === "form"
      ? responsiveSize(13, { min: 12, max: 15 })
      : responsiveSize(12, { min: 11, max: 13 });
  const toggleFontSize = responsiveSize(11, { min: 10, max: 12 });
  const iconSize =
    variant === "form"
      ? responsiveSize(16, { min: 14, max: 18 })
      : responsiveSize(14, { min: 12, max: 16 });
  const modalMaxWidth = responsiveSize(420, {
    axis: "width",
    min: 300,
    max: 460,
  });
  const presetMinHeight = responsiveSize(38, { min: 36, max: 44 });
  const inputHeight = responsiveSize(42, { min: 38, max: 48 });
  const stepperBtnSize = responsiveSize(36, { min: 34, max: 42 });

  const chipTextColor = isHighlightedOverride
    ? isDark
      ? "#A7F3D0"
      : "#065F46"
    : isDark
      ? "#E2E8F0"
      : "#334155";
  const chipBorderClass = isHighlightedOverride
    ? "border-emerald-500/70 bg-emerald-50 dark:border-emerald-500/60 dark:bg-emerald-950/50"
    : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900";

  const formatToggleLabel =
    timeFormat === "24h" ? t("consumedAt.format24h") : t("consumedAt.format12h");

  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${t("consumedAt.changeA11y")}: ${chipLabel}`}
        disabled={disabled}
        onPress={openPicker}
        style={{
          minHeight: chipMinHeight,
          direction: isRTL ? "rtl" : "ltr",
        }}
        className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1 active:opacity-80 ${
          variant === "form" ? "w-full justify-between rounded-xl px-3.5" : "shrink-0"
        } ${chipBorderClass} ${disabled ? "opacity-50" : ""}`}
      >
        <View className="flex-row items-center gap-1.5">
          <Ionicons
            name="time-outline"
            size={iconSize}
            color={
              isHighlightedOverride
                ? isDark
                  ? "#34D399"
                  : "#059669"
                : isDark
                  ? "#CBD5E1"
                  : "#475569"
            }
          />
          {variant === "form" ? (
            <Text
              style={{ fontSize: chipFontSize }}
              className="font-medium text-slate-600 dark:text-slate-300"
            >
              {t("consumedAt.chipLabel")}
            </Text>
          ) : null}
        </View>
        <Text
          numberOfLines={1}
          style={{
            fontSize: chipFontSize,
            color: chipTextColor,
            fontVariant: ["tabular-nums"],
          }}
          className="font-semibold"
        >
          {chipLabel}
        </Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ direction: isRTL ? "rtl" : "ltr" }}
          className="flex-1 items-center justify-center bg-black/55 px-4 py-6"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("consumedAt.cancel")}
            onPress={() => setOpen(false)}
            className="absolute inset-0"
          />

          <View
            testID="consumed-at-modal"
            style={{ width: "100%", maxWidth: modalMaxWidth, maxHeight: "90%" }}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
          >
            {/* Header */}
            <View className="flex-row items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
              <View className="flex-1">
                <Text
                  style={{ textAlign: isRTL ? "right" : "left" }}
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  {t("consumedAt.pickerTitle")}
                </Text>
                <Text
                  style={{ textAlign: isRTL ? "right" : "left" }}
                  className="mt-0.5 text-xs text-slate-500 dark:text-slate-400"
                >
                  {t("consumedAt.pickerSubtitle")}
                </Text>
              </View>

              <View className="flex-row items-center gap-1.5">
                <Pressable
                  testID="consumed-at-format-toggle"
                  accessibilityRole="button"
                  accessibilityLabel={t("consumedAt.toggleTimeFormatA11y")}
                  onPress={handleToggleFormat}
                  style={{
                    minHeight: responsiveSize(32, { min: 30, max: 36 }),
                  }}
                  className="flex-row items-center justify-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-50 px-2.5 active:opacity-75 dark:border-emerald-500/50 dark:bg-emerald-950/60"
                >
                  <Ionicons
                    name="swap-horizontal"
                    size={13}
                    color={isDark ? "#6EE7B7" : "#047857"}
                  />
                  <Text
                    style={{
                      fontSize: toggleFontSize,
                      fontVariant: ["tabular-nums"],
                    }}
                    className="font-bold text-emerald-800 dark:text-emerald-200"
                  >
                    {formatToggleLabel}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("consumedAt.cancel")}
                  onPress={() => setOpen(false)}
                  style={{
                    width: responsiveSize(34, { min: 32, max: 40 }),
                    height: responsiveSize(34, { min: 32, max: 40 }),
                  }}
                  className="items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800"
                >
                  <Ionicons
                    name="close"
                    size={18}
                    color={isDark ? "#E2E8F0" : "#334155"}
                  />
                </Pressable>
              </View>
            </View>

            <ScrollView
              ref={scrollViewRef}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, gap: 14 }}
              showsVerticalScrollIndicator={false}
            >
              {/* Non-today context banner */}
              {!isDraftToday ? (
                <View
                  testID="consumed-at-non-today-banner"
                  className="flex-row items-center gap-2 rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 dark:border-amber-700/60 dark:bg-amber-950/40"
                >
                  <Ionicons
                    name="calendar-outline"
                    size={15}
                    color={isDark ? "#FCD34D" : "#B45309"}
                  />
                  <Text
                    style={{ textAlign: isRTL ? "right" : "left" }}
                    className="flex-1 text-xs font-medium text-amber-900 dark:text-amber-200"
                  >
                    {t("consumedAt.nonTodayBanner", { date: formattedDraftDate })}
                  </Text>
                </View>
              ) : null}

              {/* Quick Presets */}
              <View className="gap-2">
                <Text
                  style={{ textAlign: isRTL ? "right" : "left" }}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  {isDraftToday
                    ? t("consumedAt.presetsLabel")
                    : t("consumedAt.presetsForDateLabel", {
                        date: formattedDraftDate,
                      })}
                </Text>
                <View className="gap-2">
                  <View className="flex-row flex-wrap gap-2">
                    {RELATIVE_PRESETS.map((presetId) => {
                      const selected = isDraftToday
                        ? activePreset === presetId
                        : activePreset === presetId && presetId !== "now";
                      const labelKey = isDraftToday
                        ? PRESET_LABEL_KEYS[presetId]
                        : NON_TODAY_PRESET_LABEL_KEYS[presetId];
                      return (
                        <Pressable
                          key={presetId}
                          testID={`consumed-at-preset-${presetId}`}
                          accessibilityRole="button"
                          onPress={() => handleSelectPreset(presetId)}
                          style={{
                            minHeight: presetMinHeight,
                            flexBasis: "47%",
                            flexGrow: 1,
                          }}
                          className={`items-center justify-center rounded-xl border px-2.5 py-2 active:opacity-80 ${
                            selected
                              ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
                              : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
                          }`}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: responsiveSize(12, { min: 11, max: 14 }),
                            }}
                            className={`text-center font-semibold ${
                              selected
                                ? "text-emerald-800 dark:text-emerald-200"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {t(labelKey)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View className="flex-row gap-2">
                    {CLOCK_PRESETS.map((presetId) => {
                      const selected = activePreset === presetId;
                      const labelKey = isDraftToday
                        ? PRESET_LABEL_KEYS[presetId]
                        : NON_TODAY_PRESET_LABEL_KEYS[presetId];
                      return (
                        <Pressable
                          key={presetId}
                          testID={`consumed-at-preset-${presetId}`}
                          accessibilityRole="button"
                          onPress={() => handleSelectPreset(presetId)}
                          style={{ minHeight: presetMinHeight }}
                          className={`flex-1 items-center justify-center rounded-xl border px-2 py-2 active:opacity-80 ${
                            selected
                              ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
                              : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
                          }`}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: responsiveSize(12, { min: 11, max: 14 }),
                            }}
                            className={`text-center font-semibold ${
                              selected
                                ? "text-emerald-800 dark:text-emerald-200"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {t(labelKey)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Explicit, prominent Custom Time button */}
                  <Pressable
                    testID="consumed-at-custom-time-btn"
                    accessibilityRole="button"
                    onPress={handleFocusCustomTime}
                    style={{ minHeight: presetMinHeight }}
                    className={`flex-row items-center justify-center gap-2 rounded-xl border px-3 py-2 active:opacity-80 ${
                      customFocused || activePreset === "custom"
                        ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
                        : "border-sky-300 bg-sky-50/80 dark:border-sky-700 dark:bg-sky-950/40"
                    }`}
                  >
                    <Ionicons
                      name="options-outline"
                      size={16}
                      color={
                        customFocused || activePreset === "custom"
                          ? isDark
                            ? "#6EE7B7"
                            : "#047857"
                          : isDark
                            ? "#7DD3FC"
                            : "#0369A1"
                      }
                    />
                    <Text
                      style={{ fontSize: responsiveSize(13, { min: 12, max: 14 }) }}
                      className={`font-bold ${
                        customFocused || activePreset === "custom"
                          ? "text-emerald-800 dark:text-emerald-200"
                          : "text-sky-800 dark:text-sky-200"
                      }`}
                    >
                      {t("consumedAt.customTimeButton")}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* Custom Date & Time (exact hour and minute) */}
              <View className="gap-2.5 border-t border-slate-100 pt-3 dark:border-zinc-800">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1">
                    <Text
                      style={{ textAlign: isRTL ? "right" : "left" }}
                      className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {t("consumedAt.custom")}
                    </Text>
                    <Text
                      style={{ textAlign: isRTL ? "right" : "left" }}
                      className="text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      {t("consumedAt.customTimeHint")}
                    </Text>
                  </View>
                  <Pressable
                    testID="consumed-at-yesterday-btn"
                    accessibilityRole="button"
                    onPress={handleSetYesterday}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    <Text className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t("consumedAt.yesterday")}
                    </Text>
                  </Pressable>
                </View>

                {Platform.OS === "web" ? (
                  <View className="flex-row gap-2">
                    <View className="flex-1 gap-1">
                      <Text
                        style={{ textAlign: isRTL ? "right" : "left" }}
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t("consumedAt.dateLabel")}
                      </Text>
                      <TextInput
                        testID="consumed-at-date-input"
                        accessibilityLabel={t("consumedAt.dateLabel")}
                        value={draftDay}
                        onChangeText={(text) => {
                          setDraftDay(text);
                          setErrorText(null);
                        }}
                        placeholder={t("consumedAt.datePlaceholder")}
                        placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
                        style={{ height: inputHeight, fontVariant: ["tabular-nums"] }}
                        className="rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                      />
                    </View>
                    <View className="w-[42%] gap-1">
                      <Text
                        style={{ textAlign: isRTL ? "right" : "left" }}
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t("consumedAt.timeLabel")}
                      </Text>
                      <TextInput
                        ref={timeInputRef}
                        testID="consumed-at-time-input"
                        accessibilityLabel={t("consumedAt.timeLabel")}
                        value={draftTime}
                        onChangeText={handleChangeTimeText}
                        onFocus={() => setCustomFocused(true)}
                        placeholder={
                          timeFormat === "12h"
                            ? t("consumedAt.timePlaceholder12h")
                            : t("consumedAt.timePlaceholder")
                        }
                        placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
                        style={{ height: inputHeight, fontVariant: ["tabular-nums"] }}
                        className="rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                      />
                    </View>
                  </View>
                ) : (
                  <View className="gap-2">
                    <View className="flex-row gap-2">
                      <Pressable
                        testID="consumed-at-native-date-btn"
                        accessibilityRole="button"
                        onPress={() => setNativePickerMode("date")}
                        style={{ minHeight: inputHeight }}
                        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 dark:border-zinc-700 dark:bg-zinc-800"
                      >
                        <Ionicons
                          name="calendar-outline"
                          size={16}
                          color={isDark ? "#CBD5E1" : "#475569"}
                        />
                        <Text
                          style={{ fontVariant: ["tabular-nums"] }}
                          className="text-sm font-semibold text-slate-900 dark:text-white"
                        >
                          {draftDay}
                        </Text>
                      </Pressable>
                      <Pressable
                        testID="consumed-at-native-time-btn"
                        accessibilityRole="button"
                        onPress={() => setNativePickerMode("time")}
                        style={{ minHeight: inputHeight }}
                        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 dark:border-zinc-700 dark:bg-zinc-800"
                      >
                        <Ionicons
                          name="time-outline"
                          size={16}
                          color={isDark ? "#CBD5E1" : "#475569"}
                        />
                        <Text
                          style={{ fontVariant: ["tabular-nums"] }}
                          className="text-sm font-semibold text-slate-900 dark:text-white"
                        >
                          {formattedDraftDisplayTime}
                        </Text>
                      </Pressable>
                    </View>

                    {nativePickerMode ? (
                      <DateTimePicker
                        value={draftDateObj}
                        mode={nativePickerMode}
                        is24Hour={timeFormat === "24h"}
                        maximumDate={new Date()}
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        onChange={(_, selected) => {
                          if (Platform.OS === "android") {
                            setNativePickerMode(null);
                          }
                          if (!selected) return;
                          const next =
                            nativePickerMode === "date"
                              ? new Date(
                                  selected.getFullYear(),
                                  selected.getMonth(),
                                  selected.getDate(),
                                  draftHour24,
                                  draftMinute,
                                  0,
                                  0,
                                )
                              : new Date(
                                  draftDateObj.getFullYear(),
                                  draftDateObj.getMonth(),
                                  draftDateObj.getDate(),
                                  selected.getHours(),
                                  selected.getMinutes(),
                                  0,
                                  0,
                                );
                          const clamped = clampNotInFuture(next);
                          const nextDay = formatLocalDayKey(clamped);
                          setDraftDay(nextDay);
                          setDraftDateObj(clamped);
                          syncDraftFromParts(
                            clamped.getHours(),
                            clamped.getMinutes(),
                            timeFormat,
                            nextDay,
                          );
                        }}
                      />
                    ) : null}
                  </View>
                )}

                {/* Universal Exact Hour & Minute Stepper (Android, iOS & Web) */}
                <View
                  style={{ direction: "ltr" }}
                  className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 dark:border-zinc-700 dark:bg-zinc-800/70"
                >
                  <View className="flex-row items-end justify-between gap-2">
                    {/* Hour column */}
                    <View className="flex-1 items-center gap-1">
                      <Text className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {t("consumedAt.hourLabel")}
                      </Text>
                      <View className="w-full flex-row items-center justify-between gap-1">
                        <Pressable
                          testID="consumed-at-hour-dec"
                          accessibilityRole="button"
                          accessibilityLabel={t("consumedAt.decreaseHourA11y")}
                          onPress={() => handleStepHour(-1)}
                          style={{ width: stepperBtnSize, height: stepperBtnSize }}
                          className="items-center justify-center rounded-lg border border-slate-200 bg-white active:opacity-75 dark:border-zinc-600 dark:bg-zinc-900"
                        >
                          <Ionicons
                            name="remove"
                            size={16}
                            color={isDark ? "#E2E8F0" : "#334155"}
                          />
                        </Pressable>
                        <TextInput
                          ref={hourInputRef}
                          testID="consumed-at-hour-input"
                          accessibilityLabel={t("consumedAt.hourLabel")}
                          keyboardType="number-pad"
                          maxLength={2}
                          value={draftHourInput}
                          onChangeText={handleChangeHourInput}
                          onBlur={handleBlurHourInput}
                          style={{
                            height: stepperBtnSize,
                            minWidth: 38,
                            textAlign: "center",
                            fontVariant: ["tabular-nums"],
                          }}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-1 text-base font-bold text-slate-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                        />
                        <Pressable
                          testID="consumed-at-hour-inc"
                          accessibilityRole="button"
                          accessibilityLabel={t("consumedAt.increaseHourA11y")}
                          onPress={() => handleStepHour(1)}
                          style={{ width: stepperBtnSize, height: stepperBtnSize }}
                          className="items-center justify-center rounded-lg border border-slate-200 bg-white active:opacity-75 dark:border-zinc-600 dark:bg-zinc-900"
                        >
                          <Ionicons
                            name="add"
                            size={16}
                            color={isDark ? "#E2E8F0" : "#334155"}
                          />
                        </Pressable>
                      </View>
                    </View>

                    <Text className="pb-1.5 text-lg font-bold text-slate-400 dark:text-slate-500">
                      {t("consumedAt.timeSeparator")}
                    </Text>

                    {/* Minute column */}
                    <View className="flex-1 items-center gap-1">
                      <Text className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {t("consumedAt.minuteLabel")}
                      </Text>
                      <View className="w-full flex-row items-center justify-between gap-1">
                        <Pressable
                          testID="consumed-at-minute-dec"
                          accessibilityRole="button"
                          accessibilityLabel={t("consumedAt.decreaseMinuteA11y")}
                          onPress={() => handleStepMinute(-1)}
                          style={{ width: stepperBtnSize, height: stepperBtnSize }}
                          className="items-center justify-center rounded-lg border border-slate-200 bg-white active:opacity-75 dark:border-zinc-600 dark:bg-zinc-900"
                        >
                          <Ionicons
                            name="remove"
                            size={16}
                            color={isDark ? "#E2E8F0" : "#334155"}
                          />
                        </Pressable>
                        <TextInput
                          testID="consumed-at-minute-input"
                          accessibilityLabel={t("consumedAt.minuteLabel")}
                          keyboardType="number-pad"
                          maxLength={2}
                          value={draftMinuteInput}
                          onChangeText={handleChangeMinuteInput}
                          onBlur={handleBlurMinuteInput}
                          style={{
                            height: stepperBtnSize,
                            minWidth: 38,
                            textAlign: "center",
                            fontVariant: ["tabular-nums"],
                          }}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-1 text-base font-bold text-slate-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                        />
                        <Pressable
                          testID="consumed-at-minute-inc"
                          accessibilityRole="button"
                          accessibilityLabel={t("consumedAt.increaseMinuteA11y")}
                          onPress={() => handleStepMinute(1)}
                          style={{ width: stepperBtnSize, height: stepperBtnSize }}
                          className="items-center justify-center rounded-lg border border-slate-200 bg-white active:opacity-75 dark:border-zinc-600 dark:bg-zinc-900"
                        >
                          <Ionicons
                            name="add"
                            size={16}
                            color={isDark ? "#E2E8F0" : "#334155"}
                          />
                        </Pressable>
                      </View>
                    </View>
                  </View>

                  {/* AM / PM toggle when 12h mode is active */}
                  {timeFormat === "12h" ? (
                    <View className="mt-2.5 flex-row gap-2">
                      {(["AM", "PM"] as MeridiemPeriod[]).map((period) => {
                        const isSelected = draftPeriod === period;
                        return (
                          <Pressable
                            key={period}
                            testID={`consumed-at-period-${period.toLowerCase()}`}
                            accessibilityRole="button"
                            onPress={() => handleSelectPeriod(period)}
                            style={{ minHeight: responsiveSize(34, { min: 32, max: 40 }) }}
                            className={`flex-1 items-center justify-center rounded-lg border active:opacity-80 ${
                              isSelected
                                ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-600"
                                : "border-slate-200 bg-white dark:border-zinc-600 dark:bg-zinc-900"
                            }`}
                          >
                            <Text
                              className={`text-xs font-bold ${
                                isSelected
                                  ? "text-white"
                                  : "text-slate-700 dark:text-slate-200"
                              }`}
                            >
                              {period === "AM"
                                ? t("consumedAt.am")
                                : t("consumedAt.pm")}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                {errorText ? (
                  <Text
                    style={{ textAlign: isRTL ? "right" : "left" }}
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {errorText}
                  </Text>
                ) : null}

                <Text
                  style={{ textAlign: isRTL ? "right" : "left" }}
                  className="text-[11px] text-slate-400 dark:text-slate-500"
                >
                  {t("consumedAt.auditRecordedNote")}
                </Text>
              </View>

              {/* Actions */}
              <View className="flex-row gap-2 pt-1">
                <Pressable
                  testID="consumed-at-reset-btn"
                  accessibilityRole="button"
                  onPress={() => handleSelectPreset("now")}
                  style={{ minHeight: inputHeight }}
                  className="flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <Text className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    {isDraftToday
                      ? t("consumedAt.resetNow")
                      : t("consumedAt.resetAtThisTime")}
                  </Text>
                </Pressable>
                <Pressable
                  testID="consumed-at-apply-btn"
                  accessibilityRole="button"
                  onPress={handleApplyCustom}
                  style={{ minHeight: inputHeight }}
                  className="flex-1 items-center justify-center rounded-xl bg-emerald-600 px-3 active:opacity-90"
                >
                  <Text className="text-sm font-bold text-white">
                    {t("consumedAt.apply")}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
};

export default ConsumedAtChip;
