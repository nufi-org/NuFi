import type { DayOfWeek, NutritionSystemMode } from "@/src/types/nutritionSystem";
import { parseIsoDateToDayOfWeek } from "@/src/utils/nutritionSystem";
import { buildFocusNonce } from "./focusTarget";

export type AdvisorContextBadgeId =
  | "ai-circadian-schedule-badge"
  | "ai-time-unverified-badge"
  | string;

export interface AdvisorContextNavigationTarget {
  pathname:
    | "/(auth)/(tabs)/(profile)/nutritionSystem"
    | "/(auth)/(tabs)/(home)/micronutrients"
    | "/(auth)/(tabs)/(home)/mealHistory"
    | "/(auth)/(tabs)/(home)/addWater";
  params: Record<string, string>;
}

export interface ResolveAdvisorContextTargetParams {
  badgeId: AdvisorContextBadgeId;
  effectiveDate: string;
  systemTier: NutritionSystemMode;
  dayOfWeek?: DayOfWeek;
  caffeineMg?: number;
  caffeineLimitMg?: number;
  focusNonce?: string;
}

const FOOD_OR_MEAL_SCENARIO_IDS: ReadonlySet<string> = new Set([
  "ai-time-unverified-badge",
  "phase_past_day",
  "phase_unverified",
  "supplements_only_day",
  "non_meal_partial_day",
  "late_heavy_meal",
  "meal_spacing_clustered",
  "meal_spacing_long_gap",
  "pacing_late_low_budget",
  "pacing_front_loaded",
  "ultra_processed_alert",
  "whole_food_strong",
  "protein_exceeded",
  "calorie_limit_exceeded",
  "severe_undereating",
  "sodium_exceeded",
  "alcohol_alert",
  "grapefruit_drug_alert",
  "clinical_celiac_alert",
]);

const WATER_SCENARIO_IDS: ReadonlySet<string> = new Set([
  "water_only_day",
  "overhydration_alert",
  "hydration_behind",
]);

const SCHEDULE_STATE_SCENARIO_IDS: ReadonlySet<string> = new Set([
  "symptom_or_stress",
  "low_energy_state",
  "menstrual_phase",
  "luteal_phase",
  "ramadan_fasting",
  "night_shift_work",
  "recovery_only_day",
]);

const CORE_PROFILE_SCENARIO_IDS: ReadonlySet<string> = new Set([
  "teen_growth",
  "older_adult",
]);

const CIRCADIAN_BEDTIME_SCENARIO_IDS: ReadonlySet<string> = new Set([
  "ai-circadian-schedule-badge",
  "phase_morning",
  "phase_midday",
  "phase_afternoon",
  "phase_evening",
  "phase_night",
]);

const SCHEDULE_DAY_SCENARIO_IDS: ReadonlySet<string> = new Set([
  "missed_workout",
  "rest_day",
]);

export const resolveAdvisorContextNavigationTarget = ({
  badgeId,
  effectiveDate,
  systemTier,
  dayOfWeek,
  caffeineMg = 0,
  caffeineLimitMg = 400,
  focusNonce,
}: ResolveAdvisorContextTargetParams): AdvisorContextNavigationTarget => {
  const nonce = focusNonce ?? buildFocusNonce();
  const resolvedDay = dayOfWeek ?? parseIsoDateToDayOfWeek(effectiveDate);
  const returnTo = `/(auth)/(tabs)/(home)/aiRecommendation?startDate=${encodeURIComponent(effectiveDate)}&endDate=${encodeURIComponent(effectiveDate)}`;

  const toNutritionSystem = (
    params: Record<string, string>,
  ): AdvisorContextNavigationTarget => ({
    pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
    params: {
      ...params,
      focusTs: nonce,
      returnTo,
    },
  });

  const toMealHistory = (): AdvisorContextNavigationTarget => ({
    pathname: "/(auth)/(tabs)/(home)/mealHistory",
    params: {
      date: effectiveDate,
      focusSection: "edit_meals",
      focusTs: nonce,
      returnTo,
    },
  });

  const toAddWater = (): AdvisorContextNavigationTarget => ({
    pathname: "/(auth)/(tabs)/(home)/addWater",
    params: {
      date: effectiveDate,
      focusSection: "water_intake",
      focusTs: nonce,
      returnTo,
    },
  });

  if (WATER_SCENARIO_IDS.has(badgeId)) {
    return toAddWater();
  }

  if (FOOD_OR_MEAL_SCENARIO_IDS.has(badgeId)) {
    return toMealHistory();
  }

  if (CIRCADIAN_BEDTIME_SCENARIO_IDS.has(badgeId)) {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "schedule",
        focusSection: "schedule-bedtime",
        focusDay: resolvedDay,
        focusExpand: "sleep_bedtime",
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended"
          ? "recommended-bedtime"
          : "standard-bedtime",
      focusExpand: "sleep_bedtime",
    });
  }

  if (badgeId === "poor_sleep") {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "schedule",
        focusSection: "schedule-state-tags",
        focusDay: resolvedDay,
        focusExpand: "detailed_state",
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended"
          ? "recommended-bedtime"
          : "standard-bedtime",
      focusExpand: "sleep_bedtime",
    });
  }

  if (badgeId === "caffeine_alert") {
    if (caffeineMg > caffeineLimitMg) {
      return toMealHistory();
    }
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "schedule",
        focusSection: "schedule-state-tags",
        focusDay: resolvedDay,
        focusExpand: "detailed_state",
      });
    }
    return toMealHistory();
  }

  if (SCHEDULE_STATE_SCENARIO_IDS.has(badgeId)) {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "schedule",
        focusSection: "schedule-state-tags",
        focusDay: resolvedDay,
        focusExpand: "detailed_state",
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended" ? "recommended-health" : "standard-health",
    });
  }

  if (badgeId.startsWith("sport_")) {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "schedule",
        focusSection: "schedule-workout-details",
        focusDay: resolvedDay,
        focusExpand: "workout_details",
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended"
          ? "recommended-activity"
          : "standard-activity",
    });
  }

  if (SCHEDULE_DAY_SCENARIO_IDS.has(badgeId)) {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "schedule",
        focusSection: "schedule-day",
        focusDay: resolvedDay,
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended"
          ? "recommended-activity"
          : "standard-activity",
    });
  }

  if (badgeId === "plant_based_diet") {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "physiology",
        focusSection: "physiology-food-sources",
        focusExpand: "food_sources",
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended" ? "recommended-diet" : "standard-core",
    });
  }

  if (badgeId.startsWith("goal_") || CORE_PROFILE_SCENARIO_IDS.has(badgeId)) {
    return toNutritionSystem({
      ...(systemTier === "advanced" ? { focusTab: "physiology" } : {}),
      focusSection:
        systemTier === "advanced"
          ? "physiology-core"
          : systemTier === "recommended"
            ? "recommended-core"
            : "standard-core",
    });
  }

  if (
    badgeId.startsWith("physiological_") ||
    badgeId.startsWith("clinical_")
  ) {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "physiology",
        focusSection: "physiology-status",
        focusExpand: "physiology_status",
      });
    }
    return toNutritionSystem({
      focusSection:
        systemTier === "recommended" ? "recommended-health" : "standard-health",
    });
  }

  if (badgeId === "diet_break_recommended") {
    if (systemTier === "advanced") {
      return toNutritionSystem({
        focusTab: "calibration",
        focusSection: "calibration-adjustment",
      });
    }
    return toNutritionSystem({
      focusSection: "capabilities",
    });
  }

  // Safe default fallback: edit today's logged meals
  return toMealHistory();
};
