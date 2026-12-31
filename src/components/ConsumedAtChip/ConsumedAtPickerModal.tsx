import {
  type ConsumedAtPresetId,
  type MeridiemPeriod,
  type TimeFormatPreference,
} from "@/src/utils/consumedAt";
import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";
import React from "react";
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
import {
  CLOCK_PRESETS,
  NON_TODAY_PRESET_LABEL_KEYS,
  PRESET_LABEL_KEYS,
  RELATIVE_PRESETS,
  type NonCustomPresetId,
  type TranslationFn,
} from "./timeDraftModel";
import type { ConsumedAtChipViewModel } from "./useConsumedAtChipState";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";

interface PickerHeaderProps {
  t: TranslationFn;
  isDark: boolean;
  isRTL: boolean;
  timeFormat: TimeFormatPreference;
  toggleFontSize: number;
  toggleMinHeight: number;
  closeBtnSize: number;
  onToggleFormat: () => void;
  onClose: () => void;
}

const PickerHeader: React.FC<PickerHeaderProps> = ({
  t,
  isDark,
  isRTL,
  timeFormat,
  toggleFontSize,
  toggleMinHeight,
  closeBtnSize,
  onToggleFormat,
  onClose,
}) => {
  const formatToggleLabel =
    timeFormat === "24h"
      ? t("consumedAt.format24h")
      : t("consumedAt.format12h");

  return (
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
          onPress={onToggleFormat}
          style={{ minHeight: toggleMinHeight }}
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
          onPress={onClose}
          style={{ width: closeBtnSize, height: closeBtnSize }}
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
  );
};

interface PresetButtonProps {
  t: TranslationFn;
  presetId: NonCustomPresetId;
  labelKey: string;
  selected: boolean;
  isRelativeRow: boolean;
  presetMinHeight: number;
  presetFontSize: number;
  onSelectPreset: (id: NonCustomPresetId) => void;
}

const resolvePresetButtonClass = ({
  isRelativeRow,
  selected,
}: {
  isRelativeRow: boolean;
  selected: boolean;
}): string => {
  const baseFlex = isRelativeRow ? "" : "flex-1 ";
  const horizontalPadding = isRelativeRow ? "px-2.5" : "px-2";
  const selectedClass = selected
    ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
    : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800";
  return `${baseFlex}items-center justify-center rounded-xl border ${horizontalPadding} py-2 active:opacity-80 ${selectedClass}`;
};

const resolvePresetLabelClass = (selected: boolean): string =>
  selected
    ? "text-center font-semibold text-emerald-800 dark:text-emerald-200"
    : "text-center font-semibold text-slate-700 dark:text-slate-200";

const PresetButton: React.FC<PresetButtonProps> = ({
  t,
  presetId,
  labelKey,
  selected,
  isRelativeRow,
  presetMinHeight,
  presetFontSize,
  onSelectPreset,
}) => (
  <Pressable
    key={presetId}
    testID={`consumed-at-preset-${presetId}`}
    accessibilityRole="button"
    onPress={() => onSelectPreset(presetId)}
    style={
      isRelativeRow
        ? { minHeight: presetMinHeight, flexBasis: "47%", flexGrow: 1 }
        : { minHeight: presetMinHeight }
    }
    className={resolvePresetButtonClass({ isRelativeRow, selected })}
  >
    <Text
      numberOfLines={1}
      style={{ fontSize: presetFontSize }}
      className={resolvePresetLabelClass(selected)}
    >
      {t(labelKey)}
    </Text>
  </Pressable>
);

interface CustomTimeButtonProps {
  t: TranslationFn;
  isDark: boolean;
  isCustomHighlighted: boolean;
  presetMinHeight: number;
  customBtnFontSize: number;
  onFocusCustom: () => void;
}

const resolveCustomIconColor = ({
  isCustomHighlighted,
  isDark,
}: {
  isCustomHighlighted: boolean;
  isDark: boolean;
}): string => {
  if (isCustomHighlighted) return isDark ? "#6EE7B7" : "#047857";
  return isDark ? "#7DD3FC" : "#0369A1";
};

const resolveCustomButtonClass = (isCustomHighlighted: boolean): string => {
  if (isCustomHighlighted) {
    return "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60";
  }
  return "border-sky-300 bg-sky-50/80 dark:border-sky-700 dark:bg-sky-950/40";
};

const CustomTimeButton: React.FC<CustomTimeButtonProps> = ({
  t,
  isDark,
  isCustomHighlighted,
  presetMinHeight,
  customBtnFontSize,
  onFocusCustom,
}) => (
  <Pressable
    testID="consumed-at-custom-time-btn"
    accessibilityRole="button"
    onPress={onFocusCustom}
    style={{ minHeight: presetMinHeight }}
    className={`flex-row items-center justify-center gap-2 rounded-xl border px-3 py-2 active:opacity-80 ${resolveCustomButtonClass(isCustomHighlighted)}`}
  >
    <Ionicons
      name="options-outline"
      size={16}
      color={resolveCustomIconColor({ isCustomHighlighted, isDark })}
    />
    <Text
      style={{ fontSize: customBtnFontSize }}
      className={`font-bold ${
        isCustomHighlighted
          ? "text-emerald-800 dark:text-emerald-200"
          : "text-sky-800 dark:text-sky-200"
      }`}
    >
      {t("consumedAt.customTimeButton")}
    </Text>
  </Pressable>
);

const resolvePresetLabelKey = ({
  isDraftToday,
  presetId,
}: {
  isDraftToday: boolean;
  presetId: NonCustomPresetId;
}): string =>
  isDraftToday
    ? PRESET_LABEL_KEYS[presetId]
    : NON_TODAY_PRESET_LABEL_KEYS[presetId];

const resolvePresetSelected = ({
  isDraftToday,
  activePreset,
  presetId,
}: {
  isDraftToday: boolean;
  activePreset: ConsumedAtPresetId;
  presetId: NonCustomPresetId;
}): boolean => {
  if (activePreset !== presetId) return false;
  if (isDraftToday) return true;
  return presetId !== "now";
};

interface PresetButtonsSectionProps {
  t: TranslationFn;
  isDark: boolean;
  isRTL: boolean;
  isDraftToday: boolean;
  formattedDraftDate: string;
  activePreset: ConsumedAtPresetId;
  customFocused: boolean;
  presetMinHeight: number;
  presetFontSize: number;
  customBtnFontSize: number;
  onSelectPreset: (id: NonCustomPresetId) => void;
  onFocusCustom: () => void;
}

const PresetButtonsSection: React.FC<PresetButtonsSectionProps> = ({
  t,
  isDark,
  isRTL,
  isDraftToday,
  formattedDraftDate,
  activePreset,
  customFocused,
  presetMinHeight,
  presetFontSize,
  customBtnFontSize,
  onSelectPreset,
  onFocusCustom,
}) => {
  const isCustomHighlighted = customFocused || activePreset === "custom";
  return (
    <View className="gap-2">
      <Text
        style={{ textAlign: isRTL ? "right" : "left" }}
        className="text-xs font-semibold text-slate-600 dark:text-slate-300"
      >
        {isDraftToday
          ? t("consumedAt.presetsLabel")
          : t("consumedAt.presetsForDateLabel", { date: formattedDraftDate })}
      </Text>
      <View className="gap-2">
        <View className="flex-row flex-wrap gap-2">
          {RELATIVE_PRESETS.map((presetId) => (
            <PresetButton
              key={presetId}
              t={t}
              presetId={presetId}
              labelKey={resolvePresetLabelKey({ isDraftToday, presetId })}
              selected={resolvePresetSelected({
                isDraftToday,
                activePreset,
                presetId,
              })}
              isRelativeRow
              presetMinHeight={presetMinHeight}
              presetFontSize={presetFontSize}
              onSelectPreset={onSelectPreset}
            />
          ))}
        </View>

        <View className="flex-row gap-2">
          {CLOCK_PRESETS.map((presetId) => (
            <PresetButton
              key={presetId}
              t={t}
              presetId={presetId}
              labelKey={resolvePresetLabelKey({ isDraftToday, presetId })}
              selected={activePreset === presetId}
              isRelativeRow={false}
              presetMinHeight={presetMinHeight}
              presetFontSize={presetFontSize}
              onSelectPreset={onSelectPreset}
            />
          ))}
        </View>

        <CustomTimeButton
          t={t}
          isDark={isDark}
          isCustomHighlighted={isCustomHighlighted}
          presetMinHeight={presetMinHeight}
          customBtnFontSize={customBtnFontSize}
          onFocusCustom={onFocusCustom}
        />
      </View>
    </View>
  );
};

interface StepperColumnProps {
  label: string;
  decTestId: string;
  decA11yLabel: string;
  incTestId: string;
  incA11yLabel: string;
  inputTestId: string;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  value: string;
  stepperBtnSize: number;
  isDark: boolean;
  onDec: () => void;
  onInc: () => void;
  onChangeText: (text: string) => void;
  onBlur: () => void;
}

const StepperColumn: React.FC<StepperColumnProps> = ({
  label,
  decTestId,
  decA11yLabel,
  incTestId,
  incA11yLabel,
  inputTestId,
  inputRef,
  value,
  stepperBtnSize,
  isDark,
  onDec,
  onInc,
  onChangeText,
  onBlur,
}) => (
  <View className="flex-1 items-center gap-1">
    <Text className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
      {label}
    </Text>
    <View className="w-full flex-row items-center justify-between gap-1">
      <Pressable
        testID={decTestId}
        accessibilityRole="button"
        accessibilityLabel={decA11yLabel}
        onPress={onDec}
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
        ref={inputRef}
        testID={inputTestId}
        accessibilityLabel={label}
        keyboardType="number-pad"
        maxLength={2}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        style={{
          height: stepperBtnSize,
          minWidth: 38,
          textAlign: "center",
          fontVariant: ["tabular-nums"],
        }}
        className="flex-1 rounded-lg border border-slate-300 bg-white px-1 text-base font-bold text-slate-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
      />
      <Pressable
        testID={incTestId}
        accessibilityRole="button"
        accessibilityLabel={incA11yLabel}
        onPress={onInc}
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
);

const HourMinuteStepper: React.FC<{ vm: ConsumedAtChipViewModel }> = ({ vm }) => {
  const {
    t,
    isDark,
    timeFormat,
    draft,
    draftPeriod,
    metrics,
    hourInputRef,
    actions,
  } = vm;
  const { stepperBtnSize, periodMinHeight } = metrics;

  return (
    <View
      style={{ direction: "ltr" }}
      className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 dark:border-zinc-700 dark:bg-zinc-800/70"
    >
      <View className="flex-row items-end justify-between gap-2">
        <StepperColumn
          label={t("consumedAt.hourLabel")}
          decTestId="consumed-at-hour-dec"
          decA11yLabel={t("consumedAt.decreaseHourA11y")}
          incTestId="consumed-at-hour-inc"
          incA11yLabel={t("consumedAt.increaseHourA11y")}
          inputTestId="consumed-at-hour-input"
          inputRef={hourInputRef}
          value={draft.draftHourInput}
          stepperBtnSize={stepperBtnSize}
          isDark={isDark}
          onDec={() => actions.handleStepHour(-1)}
          onInc={() => actions.handleStepHour(1)}
          onChangeText={actions.handleChangeHourInput}
          onBlur={actions.handleBlurHourInput}
        />

        <Text className="pb-1.5 text-lg font-bold text-slate-400 dark:text-slate-500">
          {t("consumedAt.timeSeparator")}
        </Text>

        <StepperColumn
          label={t("consumedAt.minuteLabel")}
          decTestId="consumed-at-minute-dec"
          decA11yLabel={t("consumedAt.decreaseMinuteA11y")}
          incTestId="consumed-at-minute-inc"
          incA11yLabel={t("consumedAt.increaseMinuteA11y")}
          inputTestId="consumed-at-minute-input"
          value={draft.draftMinuteInput}
          stepperBtnSize={stepperBtnSize}
          isDark={isDark}
          onDec={() => actions.handleStepMinute(-1)}
          onInc={() => actions.handleStepMinute(1)}
          onChangeText={actions.handleChangeMinuteInput}
          onBlur={actions.handleBlurMinuteInput}
        />
      </View>

      {timeFormat === "12h" ? (
        <View className="mt-2.5 flex-row gap-2">
          {(["AM", "PM"] as MeridiemPeriod[]).map((period) => {
            const isSelected = draftPeriod === period;
            return (
              <Pressable
                key={period}
                testID={`consumed-at-period-${period.toLowerCase()}`}
                accessibilityRole="button"
                onPress={() => actions.handleSelectPeriod(period)}
                style={{ minHeight: periodMinHeight }}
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
                  {period === "AM" ? t("consumedAt.am") : t("consumedAt.pm")}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
};

const WebDateTimeInputs: React.FC<{ vm: ConsumedAtChipViewModel }> = ({
  vm,
}) => {
  const { t, isDark, isRTL, timeFormat, draft, metrics, timeInputRef, actions } =
    vm;
  return (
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
          value={draft.draftDay}
          onChangeText={actions.handleChangeDay}
          placeholder={t("consumedAt.datePlaceholder")}
          placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
          style={{ height: metrics.inputHeight, fontVariant: ["tabular-nums"] }}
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
          value={draft.draftTime}
          onChangeText={actions.handleChangeTimeText}
          onFocus={actions.handleMarkCustomFocused}
          placeholder={
            timeFormat === "12h"
              ? t("consumedAt.timePlaceholder12h")
              : t("consumedAt.timePlaceholder")
          }
          placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
          style={{ height: metrics.inputHeight, fontVariant: ["tabular-nums"] }}
          className="rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
        />
      </View>
    </View>
  );
};

const NativeDateTimeInputs: React.FC<{ vm: ConsumedAtChipViewModel }> = ({
  vm,
}) => {
  const {
    isDark,
    timeFormat,
    nativePickerMode,
    setNativePickerMode,
    draft,
    formattedDraftDisplayTime,
    metrics,
    actions,
  } = vm;
  return (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <Pressable
          testID="consumed-at-native-date-btn"
          accessibilityRole="button"
          onPress={() => setNativePickerMode("date")}
          style={{ minHeight: metrics.inputHeight }}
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
            {draft.draftDay}
          </Text>
        </Pressable>
        <Pressable
          testID="consumed-at-native-time-btn"
          accessibilityRole="button"
          onPress={() => setNativePickerMode("time")}
          style={{ minHeight: metrics.inputHeight }}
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
          value={draft.draftDateObj}
          mode={nativePickerMode}
          is24Hour={timeFormat === "24h"}
          maximumDate={new Date()}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_, selected) => actions.handleNativePickerChange(selected)}
        />
      ) : null}
    </View>
  );
};

const CustomDateTimeSection: React.FC<{ vm: ConsumedAtChipViewModel }> = ({
  vm,
}) => {
  const { t, isRTL, draft, actions } = vm;

  return (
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
          onPress={actions.handleSetYesterday}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t("consumedAt.yesterday")}
          </Text>
        </Pressable>
      </View>

      {Platform.OS === "web" ? (
        <WebDateTimeInputs vm={vm} />
      ) : (
        <NativeDateTimeInputs vm={vm} />
      )}

      <HourMinuteStepper vm={vm} />

      {draft.errorText ? (
        <Text
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {draft.errorText}
        </Text>
      ) : null}

      <Text
        style={{ textAlign: isRTL ? "right" : "left" }}
        className="text-[11px] text-slate-400 dark:text-slate-500"
      >
        {t("consumedAt.auditRecordedNote")}
      </Text>
    </View>
  );
};

const NonTodayBanner: React.FC<{
  t: TranslationFn;
  isDark: boolean;
  isRTL: boolean;
  formattedDraftDate: string;
}> = ({ t, isDark, isRTL, formattedDraftDate }) => (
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
);

interface ConsumedAtFooterActionsProps {
  t: TranslationFn;
  isDraftToday: boolean;
  inputHeight: number;
  onReset: () => void;
  onApply: () => void;
}

const ConsumedAtFooterActions: React.FC<ConsumedAtFooterActionsProps> = ({
  t,
  isDraftToday,
  inputHeight,
  onReset,
  onApply,
}) => (
  <View className="flex-row gap-2 pt-1">
    <Pressable
      testID="consumed-at-reset-btn"
      accessibilityRole="button"
      onPress={onReset}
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
      onPress={onApply}
      style={{ minHeight: inputHeight }}
      className="flex-1 items-center justify-center rounded-xl bg-emerald-600 px-3 active:opacity-90"
    >
      <Text className="text-sm font-bold text-white">{t("consumedAt.apply")}</Text>
    </Pressable>
  </View>
);

export interface ConsumedAtPickerModalProps {
  readonly vm: ConsumedAtChipViewModel;
}

export const ConsumedAtPickerModal: React.FC<ConsumedAtPickerModalProps> = ({
  vm,
}) => {
  const {
    t,
    isDark,
    isRTL,
    timeFormat,
    activePreset,
    open,
    draft,
    isDraftToday,
    formattedDraftDate,
    metrics,
    scrollViewRef,
    actions,
  } = vm;
  const tokens = useModeTokens();
  useModalFocusContainment(open, "consumed-at-modal", actions.closePicker);

  return (
    <Modal
      visible={open}
      transparent
      animationType={tokens.reducedMotion ? "none" : "fade"}
      onRequestClose={actions.closePicker}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="flex-1 items-center justify-center bg-black/55 px-4 py-6"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("consumedAt.cancel")}
          onPress={actions.closePicker}
          className="absolute inset-0"
        />

        <View
          testID="consumed-at-modal"
          style={{
            width: "100%",
            maxWidth: metrics.modalMaxWidth,
            maxHeight: "90%",
          }}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
        >
          <PickerHeader
            t={t}
            isDark={isDark}
            isRTL={isRTL}
            timeFormat={timeFormat}
            toggleFontSize={metrics.toggleFontSize}
            toggleMinHeight={metrics.toggleMinHeight}
            closeBtnSize={metrics.closeBtnSize}
            onToggleFormat={actions.handleToggleFormat}
            onClose={actions.closePicker}
          />

          <ScrollView
            ref={scrollViewRef}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: tokens.surfaces.modal.padding,
              gap: tokens.surfaces.modal.gap,
            }}
            showsVerticalScrollIndicator={false}
          >
            {!isDraftToday ? (
              <NonTodayBanner
                t={t}
                isDark={isDark}
                isRTL={isRTL}
                formattedDraftDate={formattedDraftDate}
              />
            ) : null}

            <PresetButtonsSection
              t={t}
              isDark={isDark}
              isRTL={isRTL}
              isDraftToday={isDraftToday}
              formattedDraftDate={formattedDraftDate}
              activePreset={activePreset}
              customFocused={draft.customFocused}
              presetMinHeight={metrics.presetMinHeight}
              presetFontSize={metrics.presetFontSize}
              customBtnFontSize={metrics.customBtnFontSize}
              onSelectPreset={actions.handleSelectPreset}
              onFocusCustom={actions.handleFocusCustomTime}
            />

            <CustomDateTimeSection vm={vm} />

            <ConsumedAtFooterActions
              t={t}
              isDraftToday={isDraftToday}
              inputHeight={metrics.inputHeight}
              onReset={() => actions.handleSelectPreset("now")}
              onApply={actions.handleApplyCustom}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
