import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Keyboard,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import {
  formatDecimalHourHHMM,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
} from "@/src/utils/aiRecommendations/circadianProfile";
import { useProportionalScale } from "@/src/utils/scaling";

const BEDTIME_PRESETS = ["21:30", "22:30", "23:30", "00:30", "01:30", "02:30"] as const;

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

export const normalizeBedtimeInput = (raw: string): string | null => {
  const converted = raw
    .trim()
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_DIGIT_MAP[ch] ?? ch)
    .replace(/[：.]/g, ":");

  if (!converted) return null;

  const hhmm = converted.match(/^(\d{1,2}):(\d{1,2})$/);
  if (hhmm) {
    const h = Number(hhmm[1]);
    const m = Number(hhmm[2]);
    if (
      Number.isInteger(h) &&
      Number.isInteger(m) &&
      h >= 0 &&
      h <= 23 &&
      m >= 0 &&
      m <= 59
    ) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
    return null;
  }

  const hourOnly = converted.match(/^(\d{1,2})$/);
  if (hourOnly) {
    const h = Number(hourOnly[1]);
    if (Number.isInteger(h) && h >= 0 && h <= 23) {
      return `${String(h).padStart(2, "0")}:00`;
    }
  }

  return null;
};

interface BedtimePickerFieldProps {
  title: string;
  subtitle?: string;
  value?: string | null;
  fallbackValue?: string | null;
  resetLabel?: string;
  sourceBadgeText: string;
  hasCustomValue: boolean;
  onChangeBedtime: (next: string | null) => void;
  testIDPrefix?: string;
}

const BedtimePickerField = memo(function BedtimePickerField({
  title,
  subtitle,
  value,
  fallbackValue,
  resetLabel,
  sourceBadgeText,
  hasCustomValue,
  onChangeBedtime,
  testIDPrefix = "bedtime-picker",
}: BedtimePickerFieldProps) {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();

  const deviceTimezone = useMemo(() => {
    try {
      return typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
        : null;
    } catch {
      return null;
    }
  }, []);

  const effectiveCandidate = value ?? fallbackValue ?? null;
  const resolvedSchedule = useMemo(
    () =>
      resolveCircadianSchedule({
        timezone: deviceTimezone,
        usualBedtime: effectiveCandidate,
      }),
    [deviceTimezone, effectiveCandidate],
  );

  const displayedHHMM = resolvedSchedule.bedLocalTime;
  const [draftText, setDraftText] = useState(displayedHHMM);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setDraftText(displayedHHMM);
    }
  }, [displayedHHMM, isEditing]);

  const stepperSize = responsiveSize(36, { min: 34, max: 42 });

  const commitDraft = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        if (hasCustomValue) {
          onChangeBedtime(null);
        }
        setDraftText(displayedHHMM);
        return;
      }
      const normalized = normalizeBedtimeInput(trimmed);
      if (normalized) {
        onChangeBedtime(normalized);
        setDraftText(normalized);
      } else {
        setDraftText(displayedHHMM);
      }
    },
    [displayedHHMM, hasCustomValue, onChangeBedtime],
  );

  const handleStepMinutes = useCallback(
    (deltaMinutes: number) => {
      Keyboard.dismiss();
      const currentHour =
        parseHHMMToDecimalHour(displayedHHMM) ?? resolvedSchedule.bedHour;
      const nextHHMM = formatDecimalHourHHMM(currentHour + deltaMinutes / 60);
      onChangeBedtime(nextHHMM);
      setDraftText(nextHHMM);
    },
    [displayedHHMM, onChangeBedtime, resolvedSchedule.bedHour],
  );

  return (
    <View
      testID={`${testIDPrefix}-card`}
      className="w-full gap-3 overflow-hidden rounded-2xl border border-indigo-200 bg-white p-4 dark:border-indigo-900/60 dark:bg-zinc-900"
    >
      <View className="w-full flex-row items-start justify-between gap-2">
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-center gap-1.5">
            <Ionicons
              name="moon-outline"
              size={16}
              color={isDark ? "#A5B4FC" : "#4338CA"}
            />
            <Text className="min-w-0 flex-1 text-sm font-extrabold text-gray-900 dark:text-white">
              {title}
            </Text>
          </View>
          {subtitle ? (
            <Text className="text-xs leading-4 text-gray-500 dark:text-gray-400">
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View
          className={`max-w-[46%] shrink rounded-lg px-2 py-1 ${
            hasCustomValue
              ? "bg-indigo-100 dark:bg-indigo-950/70"
              : "bg-gray-100 dark:bg-zinc-800"
          }`}
        >
          <Text
            className={`text-[11px] font-bold ${
              hasCustomValue
                ? "text-indigo-800 dark:text-indigo-200"
                : "text-gray-600 dark:text-gray-300"
            }`}
          >
            {sourceBadgeText}
          </Text>
        </View>
      </View>

      {/* Stepper + Direct HH:MM Input Row */}
      <View className="w-full flex-row items-center gap-2">
        <Pressable
          testID={`${testIDPrefix}-minus-30`}
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.bedtime.minus30")}
          onPress={() => handleStepMinutes(-30)}
          style={{ minWidth: stepperSize, height: stepperSize }}
          className="shrink-0 flex-row items-center justify-center rounded-xl border border-gray-300 bg-gray-50 px-2.5 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-extrabold text-gray-800 dark:text-gray-100"
          >
            {t("nutritionSystem.bedtime.minus30Short")}
          </Text>
        </Pressable>

        <TextInput
          testID={`${testIDPrefix}-input`}
          value={isEditing ? draftText : displayedHHMM}
          onFocus={() => {
            setDraftText(displayedHHMM);
            setIsEditing(true);
          }}
          onBlur={() => {
            setIsEditing(false);
            commitDraft(draftText);
          }}
          onChangeText={(text) => {
            setDraftText(text);
            const maybeFull = normalizeBedtimeInput(text);
            if (maybeFull && text.includes(":")) {
              onChangeBedtime(maybeFull);
            }
          }}
          onSubmitEditing={() => {
            setIsEditing(false);
            commitDraft(draftText);
          }}
          placeholder={t("nutritionSystem.bedtime.inputPlaceholder")}
          placeholderTextColor={isDark ? "#71717A" : "#9CA3AF"}
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          style={{
            fontVariant: ["tabular-nums"],
            height: stepperSize,
            minWidth: 0,
            flexShrink: 1,
          }}
          className="min-w-0 flex-1 shrink rounded-xl border border-indigo-300 bg-indigo-50/50 px-2 text-center text-base font-black text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/35 dark:text-indigo-100"
        />

        <Pressable
          testID={`${testIDPrefix}-plus-30`}
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.bedtime.plus30")}
          onPress={() => handleStepMinutes(30)}
          style={{ minWidth: stepperSize, height: stepperSize }}
          className="shrink-0 flex-row items-center justify-center rounded-xl border border-gray-300 bg-gray-50 px-2.5 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-extrabold text-gray-800 dark:text-gray-100"
          >
            {t("nutritionSystem.bedtime.plus30Short")}
          </Text>
        </Pressable>
      </View>

      {/* Quick Chronotype Presets */}
      <View className="gap-1.5">
        <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
          {t("nutritionSystem.bedtime.presetsLabel")}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {BEDTIME_PRESETS.map((preset) => {
            const isSelected = displayedHHMM === preset;
            return (
              <Pressable
                key={preset}
                testID={`${testIDPrefix}-preset-${preset.replace(":", "")}`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => {
                  Keyboard.dismiss();
                  onChangeBedtime(preset);
                  setDraftText(preset);
                }}
                className={`rounded-lg border px-2.5 py-1.5 ${
                  isSelected
                    ? "border-indigo-600 bg-indigo-600 dark:border-indigo-500 dark:bg-indigo-500"
                    : "border-gray-200 bg-gray-50 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
                }`}
              >
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className={`text-xs font-bold ${
                    isSelected
                      ? "text-white"
                      : "text-gray-700 dark:text-gray-200"
                  }`}
                >
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Live Circadian Schedule Summary & Reset Action */}
      <View className="w-full flex-row flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50/70 px-3 py-2 dark:bg-indigo-950/30">
        <Text className="min-w-0 flex-1 text-[11px] font-semibold leading-4 text-indigo-900 dark:text-indigo-200">
          {t("nutritionSystem.bedtime.resolvedPreview", {
            bedtime: resolvedSchedule.bedLocalTime,
            eveningStart: resolvedSchedule.eveningStartLocalTime,
            lastMeal: resolvedSchedule.lastMealCutoffLocalTime,
            tier: t(
              `aiRecommendation.scenarios.circadianTier.${resolvedSchedule.tier}`,
            ),
          })}
        </Text>

        {hasCustomValue && resetLabel ? (
          <Pressable
            testID={`${testIDPrefix}-reset`}
            accessibilityRole="button"
            onPress={() => {
              Keyboard.dismiss();
              onChangeBedtime(null);
            }}
            className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 active:opacity-80 dark:border-indigo-800 dark:bg-zinc-900"
          >
            <Text className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
              {resetLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

export default BedtimePickerField;
