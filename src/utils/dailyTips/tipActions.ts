import type {
  DayOfWeek,
  NutritionSystemMode,
} from "@/src/types/nutritionSystem";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";

export type DailyTipActionMode =
  | "setup_confirm"
  | "habit_with_location"
  | "standard_habit";

export type DailyTipPrimaryCtaKind =
  | "confirm_now"
  | "review_now"
  | "got_it"
  | "hydrated_done"
  | "logged_done"
  | "weighed_in_done"
  | "planned_done"
  | "reviewed_done"
  | "mark_done";

export type DailyTipLocationCtaKind =
  | "show_location"
  | "open_water"
  | "open_log"
  | "open_coach"
  | "log_now";

export interface DailyTipNavigationTarget {
  pathname:
    | "/(auth)/(tabs)/(home)"
    | "/(auth)/(tabs)/(home)/addMeal"
    | "/(auth)/(tabs)/(home)/addWater"
    | "/(auth)/(tabs)/(home)/aiRecommendation"
    | "/(auth)/(tabs)/(home)/mealHistory"
    | "/(auth)/(tabs)/(home)/micronutrients"
    | "/(auth)/(tabs)/(profile)/nutritionSystem"
    | "/(auth)/(tabs)/(profile)/handCalibration"
    | "/customization";
  params: Record<string, string>;
}

export interface DailyTipActionSpec {
  mode: DailyTipActionMode;
  oneTime: boolean;
  primaryCta: DailyTipPrimaryCtaKind;
  locationCta?: DailyTipLocationCtaKind;
  target?: DailyTipNavigationTarget;
}

export interface ResolveDailyTipActionContext {
  effectiveDate: string;
  systemTier: NutritionSystemMode;
  dayOfWeek?: DayOfWeek;
  focusNonce?: string;
}

const DAY_NAMES: readonly DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

const resolveDayFromIso = (isoDate: string): DayOfWeek => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split("-").map(Number);
    const parsed = new Date(y, m - 1, d);
    if (Number.isFinite(parsed.getTime())) {
      return DAY_NAMES[parsed.getDay()] ?? "saturday";
    }
  }
  return DAY_NAMES[new Date().getDay()] ?? "saturday";
};

const RETURN_TO_HOME = "/(auth)/(tabs)/(home)";

/**
 * Set of one-time daily tip IDs that should be permanently retired once
 * acted upon or acknowledged (setup/detail completion & feature discovery).
 */
export const ONE_TIME_DAILY_TIP_IDS: ReadonlySet<string> = new Set([
  // Detail-completion / profile setup tips
  "completeCoreTargetsSetup",
  "setPersonalBedtimeOverride",
  "confirmHealthSafetyProfile",
  "addWaistOrBodyFatEstimate",
  "chooseDietaryPatternPreferences",
  // One-time feature discovery tips
  "discoverDrinkShortcutHome",
  "discoverConsumedAtTimePicker",
  "discoverCustomMealCountOrder",
  "discoverCoachContextTapEdit",
  "discoverMicronutrientsHubVsToday",
  "discoverCustomizeScreenLayouts",
  "discoverVoiceAndCameraLogging",
  "discoverHandPortionEstimator",
  "discoverNutritionTiersAndSchedule",
]);

export const isOneTimeDailyTip = (tipId: string): boolean =>
  ONE_TIME_DAILY_TIP_IDS.has(tipId);

export const resolveDailyTipNavigationTarget = (
  tipId: string,
  context: ResolveDailyTipActionContext,
): DailyTipNavigationTarget | undefined => {
  const { effectiveDate, systemTier } = context;
  const nonce = context.focusNonce ?? buildFocusNonce();
  const resolvedDay = context.dayOfWeek ?? resolveDayFromIso(effectiveDate);

  const toNutritionSystem = (
    params: Record<string, string>,
  ): DailyTipNavigationTarget => ({
    pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
    params: {
      ...params,
      focusTs: nonce,
      returnTo: RETURN_TO_HOME,
    },
  });

  const toAddWater = (): DailyTipNavigationTarget => ({
    pathname: "/(auth)/(tabs)/(home)/addWater",
    params: {
      date: effectiveDate,
      focusSection: "water_intake",
      focusTs: nonce,
      returnTo: RETURN_TO_HOME,
    },
  });

  const toAddMeal = (
    mealTime: "breakfast" | "dinner" | "drink",
    focusSection: "consumed_at" | "voice_camera" = "consumed_at",
  ): DailyTipNavigationTarget => ({
    pathname: "/(auth)/(tabs)/(home)/addMeal",
    params: {
      mealTime,
      startDate: effectiveDate,
      endDate: effectiveDate,
      focusSection,
      focusTs: nonce,
      returnTo: RETURN_TO_HOME,
    },
  });

  switch (tipId) {
    // ── Detail completion & profile confirmation ────────────────────────────
    case "completeCoreTargetsSetup":
      if (systemTier === "advanced") {
        return toNutritionSystem({
          focusTab: "physiology",
          focusSection: "physiology-core",
        });
      }
      return toNutritionSystem({
        focusSection:
          systemTier === "recommended" ? "recommended-core" : "standard-core",
      });

    case "setPersonalBedtimeOverride":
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

    case "confirmHealthSafetyProfile":
    case "safety_conflict_needs_confirmation":
      if (systemTier === "advanced") {
        return toNutritionSystem({
          focusTab: "physiology",
          focusSection: "physiology-status",
          focusExpand: "physiology_status",
        });
      }
      return toNutritionSystem({
        focusSection:
          systemTier === "recommended"
            ? "recommended-health"
            : "standard-health",
      });

    case "addWaistOrBodyFatEstimate":
      if (systemTier === "advanced") {
        return toNutritionSystem({
          focusTab: "physiology",
          focusSection: "physiology-body-fat",
        });
      }
      if (systemTier === "recommended") {
        return toNutritionSystem({
          focusSection: "recommended-body-fat",
        });
      }
      return toNutritionSystem({
        focusSection: "tier-switcher",
      });

    case "chooseDietaryPatternPreferences":
      if (systemTier === "advanced") {
        return toNutritionSystem({
          focusTab: "physiology",
          focusSection: "physiology-food-sources",
          focusExpand: "food_sources",
        });
      }
      if (systemTier === "recommended") {
        return toNutritionSystem({
          focusSection: "recommended-diet",
        });
      }
      return toNutritionSystem({
        focusSection: "meal-preferences",
        focusExpand: "meal_prefs",
      });

    case "fillTodayStateEnergyTags":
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
            ? "recommended-health"
            : "standard-health",
      });

    // ── Feature discovery (location-showing) ────────────────────────────────
    case "discoverDrinkShortcutHome":
      return {
        pathname: "/(auth)/(tabs)/(home)",
        params: {
          focusSection: "home-drink-shortcut",
          focusTs: nonce,
        },
      };

    case "discoverConsumedAtTimePicker":
      return toAddMeal("breakfast", "consumed_at");

    case "discoverCustomMealCountOrder":
      return toNutritionSystem({
        ...(systemTier === "advanced" ? { focusTab: "physiology" } : {}),
        focusSection: "meal-preferences",
        focusExpand: "meal_prefs",
      });

    case "discoverCoachContextTapEdit":
      return {
        pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
        params: {
          startDate: effectiveDate,
          endDate: effectiveDate,
          focusSection: "context_badges",
          focusTs: nonce,
          returnTo: RETURN_TO_HOME,
        },
      };

    case "discoverMicronutrientsHubVsToday":
      return {
        pathname: "/(auth)/(tabs)/(home)/micronutrients",
        params: {
          focusSection: "status_summary",
          focusTs: nonce,
          returnTo: RETURN_TO_HOME,
        },
      };

    case "discoverCustomizeScreenLayouts":
      return {
        pathname: "/customization",
        params: {
          focusSection: "customize-home",
          focusTs: nonce,
          returnTo: RETURN_TO_HOME,
        },
      };

    case "discoverVoiceAndCameraLogging":
      return {
        pathname: "/(auth)/(tabs)/(home)",
        params: {
          focusSection: "home-voice-input",
          focusTs: nonce,
        },
      };

    case "discoverHandPortionEstimator":
      return {
        pathname: "/(auth)/(tabs)/(profile)/handCalibration",
        params: {
          focusSection: "hand-portion-stage",
          focusTs: nonce,
          returnTo: RETURN_TO_HOME,
        },
      };

    case "discoverNutritionTiersAndSchedule":
      return toNutritionSystem({
        focusSection: "tier-switcher",
      });

    // ── Recurring location-linked tips ──────────────────────────────────────
    case "neglectedZeroWaterReminder":
    case "buildThreeDayWaterStreak":
    case "morningWaterFrontLoad":
    case "spreadWaterEvenly":
    case "overhydrationSodiumGuard":
      return toAddWater();

    case "logWeeklyCalibrationCheckIn":
      if (systemTier === "advanced") {
        return toNutritionSystem({
          focusTab: "calibration",
          focusSection: "calibration-checkin",
        });
      }
      return toNutritionSystem({
        focusSection:
          systemTier === "recommended" ? "recommended-core" : "standard-core",
      });

    case "matadorStructuredDietBreak":
      if (systemTier === "advanced") {
        return toNutritionSystem({
          focusTab: "calibration",
          focusSection: "calibration-adjustment",
        });
      }
      return toNutritionSystem({
        focusSection: "capabilities",
      });

    case "waterOnlyDayAnchorMeal":
    case "middayEmptyLogQuickStart":
    case "supplementOnlyNeedsRealMeal":
      return toAddMeal("breakfast", "voice_camera");

    case "drinksSilentCaloriesCapture":
      return toAddMeal("drink", "voice_camera");

    case "forgottenYesterdayBackdateTip":
      return toAddMeal("dinner", "consumed_at");

    case "eveningUnderloggedBackfillCheck":
      return {
        pathname: "/(auth)/(tabs)/(home)/mealHistory",
        params: {
          date: effectiveDate,
          focusSection: "edit_meals",
          focusTs: nonce,
          returnTo: RETURN_TO_HOME,
        },
      };

    case "coachFocusWeakest":
      return {
        pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
        params: {
          startDate: effectiveDate,
          endDate: effectiveDate,
          focusSection: "score_breakdown",
          focusTs: nonce,
          returnTo: RETURN_TO_HOME,
        },
      };

    default:
      return undefined;
  }
};

export const resolveDailyTipActionSpec = (
  tipId: string,
  context: ResolveDailyTipActionContext,
): DailyTipActionSpec => {
  const target = resolveDailyTipNavigationTarget(tipId, context);
  const oneTime = isOneTimeDailyTip(tipId);

  switch (tipId) {
    // Detail-completion / confirmation tips (replace "Mark done" with "Confirm now" + direct jump)
    case "completeCoreTargetsSetup":
    case "setPersonalBedtimeOverride":
    case "confirmHealthSafetyProfile":
    case "addWaistOrBodyFatEstimate":
    case "chooseDietaryPatternPreferences":
    case "fillTodayStateEnergyTags":
      return {
        mode: "setup_confirm",
        oneTime,
        primaryCta: "confirm_now",
        target,
      };

    case "safety_conflict_needs_confirmation":
      return {
        mode: "setup_confirm",
        oneTime: false,
        primaryCta: "review_now",
        target,
      };

    // One-time feature discovery tips (replace "Mark done" with "Got it" + companion "Show me")
    case "discoverDrinkShortcutHome":
    case "discoverConsumedAtTimePicker":
    case "discoverCustomMealCountOrder":
    case "discoverCoachContextTapEdit":
    case "discoverMicronutrientsHubVsToday":
    case "discoverCustomizeScreenLayouts":
    case "discoverVoiceAndCameraLogging":
    case "discoverHandPortionEstimator":
    case "discoverNutritionTiersAndSchedule":
      return {
        mode: "habit_with_location",
        oneTime: true,
        primaryCta: "got_it",
        locationCta: "show_location",
        target,
      };

    // Recurring hydration location tips
    case "neglectedZeroWaterReminder":
    case "buildThreeDayWaterStreak":
    case "morningWaterFrontLoad":
    case "spreadWaterEvenly":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "hydrated_done",
        locationCta: "open_water",
        target,
      };

    case "overhydrationSodiumGuard":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "reviewed_done",
        locationCta: "open_water",
        target,
      };

    // Recurring check-in & diet break location tips
    case "logWeeklyCalibrationCheckIn":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "weighed_in_done",
        locationCta: "show_location",
        target,
      };

    case "matadorStructuredDietBreak":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "planned_done",
        locationCta: "show_location",
        target,
      };

    // Recurring logging-gap location tips
    case "waterOnlyDayAnchorMeal":
    case "middayEmptyLogQuickStart":
    case "supplementOnlyNeedsRealMeal":
    case "drinksSilentCaloriesCapture":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "logged_done",
        locationCta: "log_now",
        target,
      };

    case "forgottenYesterdayBackdateTip":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "logged_done",
        locationCta: "show_location",
        target,
      };

    case "eveningUnderloggedBackfillCheck":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "reviewed_done",
        locationCta: "open_log",
        target,
      };

    case "coachFocusWeakest":
      return {
        mode: "habit_with_location",
        oneTime: false,
        primaryCta: "reviewed_done",
        locationCta: "open_coach",
        target,
      };

    // All other regular tips keep standard "Mark done" behavior untouched
    default:
      return {
        mode: "standard_habit",
        oneTime: false,
        primaryCta: "mark_done",
      };
  }
};
