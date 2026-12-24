import type { TFunction } from "i18next";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";
import { resolveCircadianSchedule } from "@/src/utils/aiRecommendations/circadianProfile";
import type {
  AdherenceStatus,
  BiologicalSex,
  DailyStateTag,
  DayExertionTier,
  DayOfWeek,
  EffortMethod,
  MenstrualCyclePhase,
  WakeFeeling,
  WalkingPace,
  WorkMovementLevel,
  WorkoutTiming,
} from "@/src/types/nutritionSystem";

export const STATE_TAG_KEYS: readonly DailyStateTag[] = [
  "good_sleep",
  "poor_sleep",
  "high_energy",
  "low_energy",
  "headache_gi",
  "late_caffeine",
  "menstrual_shift",
  "high_stress",
];

export const TRAINING_COPY_DAYS: DayOfWeek[] = [
  "saturday",
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
];

export const SCALE_1_TO_5 = ["1", "2", "3", "4", "5"].map((n) => ({
  value: n,
  label: n,
}));

export function getPreviousDay(day: DayOfWeek): DayOfWeek {
  const idx = DAYS_OF_WEEK.indexOf(day);
  const safeIdx = idx < 0 ? 0 : idx;
  return DAYS_OF_WEEK[(safeIdx - 1 + DAYS_OF_WEEK.length) % DAYS_OF_WEEK.length];
}

export function isTrainingTier(tier: DayExertionTier): boolean {
  return tier === "moderate" || tier === "high";
}

export function resolveDeviceTimezone(): string | null {
  try {
    return typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
      : null;
  } catch {
    return null;
  }
}

export function resolveCityDefaultBedtime(timezone: string | null): string {
  try {
    return resolveCircadianSchedule({ timezone }).bedLocalTime;
  } catch {
    return "23:00";
  }
}

export function buildBedtimeBadgeText(params: {
  customBedtime: string | null | undefined;
  profileBedtime: string | null | undefined;
  cityDefaultBedtime: string;
  t: TFunction;
}): { sourceBadgeText: string; resetLabel: string } {
  const { customBedtime, profileBedtime, cityDefaultBedtime, t } = params;
  const sourceBadgeText = customBedtime
    ? t("nutritionSystem.bedtime.customActive", { time: customBedtime })
    : profileBedtime
      ? t("nutritionSystem.bedtime.inheritedFromProfile", {
          time: profileBedtime,
        })
      : t("nutritionSystem.bedtime.inheritedFromCity", {
          time: cityDefaultBedtime,
        });
  const resetLabel = profileBedtime
    ? t("nutritionSystem.bedtime.resetToProfile", { time: profileBedtime })
    : t("nutritionSystem.bedtime.resetToCity", { time: cityDefaultBedtime });
  return { sourceBadgeText, resetLabel };
}

export function buildScheduleOptions(sex: BiologicalSex, t: TFunction) {
  return {
    exertionOptions: (
      ["rest", "light", "moderate", "high"] as DayExertionTier[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.schedule.exertionTiers.${value}`),
    })),
    adherenceOptions: (
      ["as_planned", "adjusted", "missed"] as AdherenceStatus[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.schedule.adherenceOptions.${value}`),
    })),
    workOptions: (
      [
        "sedentary",
        "light_standing",
        "moderate_active",
        "heavy_physical",
      ] as WorkMovementLevel[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.schedule.workLevels.${value}`),
    })),
    walkingOptions: (["easy", "brisk", "incline"] as WalkingPace[]).map(
      (value) => ({
        value,
        label: t(`nutritionSystem.schedule.paces.${value}`),
      }),
    ),
    effortOptions: (
      ["near_failure", "explosive", "controlled_endurance"] as EffortMethod[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.schedule.efforts.${value}`),
    })),
    timingOptions: (
      ["morning", "midday", "afternoon", "evening"] as WorkoutTiming[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.schedule.timings.${value}`),
    })),
    wakeOptions: (["refreshed", "neutral", "fatigued"] as WakeFeeling[]).map(
      (value) => ({
        value,
        label: t(`nutritionSystem.schedule.wakeOptions.${value}`),
      }),
    ),
    phaseOptions: (
      [
        "not_applicable",
        "menstrual",
        "follicular",
        "ovulatory",
        "luteal",
      ] as MenstrualCyclePhase[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.schedule.phases.${value}`),
    })),
    tagOptions: STATE_TAG_KEYS.filter(
      (tag) => tag !== "menstrual_shift" || sex === "female",
    ).map((tag) => ({
      value: tag,
      label: t(`nutritionSystem.schedule.tags.${tag}`),
    })),
  };
}
