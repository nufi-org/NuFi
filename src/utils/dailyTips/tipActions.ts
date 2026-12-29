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

interface NavigationBuildArgs {
  effectiveDate: string;
  systemTier: NutritionSystemMode;
  resolvedDay: DayOfWeek;
  nonce: string;
}

interface NavigationBuildContext extends NavigationBuildArgs {
  tipId: string;
}

type NavigationTargetBuilder = (
  args: NavigationBuildContext,
) => DailyTipNavigationTarget | undefined;

const buildNutritionTarget = ({
  params,
  nonce,
}: {
  params: Record<string, string>;
  nonce: string;
}): DailyTipNavigationTarget => ({
  pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
  params: {
    ...params,
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

const buildAddWaterTarget = ({
  effectiveDate,
  nonce,
}: {
  effectiveDate: string;
  nonce: string;
}): DailyTipNavigationTarget => ({
  pathname: "/(auth)/(tabs)/(home)/addWater",
  params: {
    date: effectiveDate,
    focusSection: "water_intake",
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

const buildAddMealTarget = ({
  effectiveDate,
  nonce,
  mealTime,
  focusSection,
}: {
  effectiveDate: string;
  nonce: string;
  mealTime: "breakfast" | "dinner" | "drink";
  focusSection: "consumed_at" | "voice_camera";
}): DailyTipNavigationTarget => ({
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

const buildHomeFocusTarget = ({
  nonce,
  focusSection,
  includeReturnTo,
}: {
  nonce: string;
  focusSection: string;
  includeReturnTo: boolean;
}): DailyTipNavigationTarget => {
  const params: Record<string, string> = {
    focusSection,
    focusTs: nonce,
  };
  if (includeReturnTo) params.returnTo = RETURN_TO_HOME;
  return {
    pathname: "/(auth)/(tabs)/(home)",
    params,
  };
};

const buildDateRouteTarget = ({
  pathname,
  effectiveDate,
  focusSection,
  nonce,
}: {
  pathname:
    | "/(auth)/(tabs)/(home)/aiRecommendation"
    | "/(auth)/(tabs)/(home)/mealHistory";
  effectiveDate: string;
  focusSection: string;
  nonce: string;
}): DailyTipNavigationTarget => ({
  pathname,
  params: {
    date: effectiveDate,
    focusSection,
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

const buildCalendarDateRouteTarget = ({
  effectiveDate,
  focusSection,
  nonce,
}: {
  effectiveDate: string;
  focusSection: string;
  nonce: string;
}): DailyTipNavigationTarget => ({
  pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
  params: {
    startDate: effectiveDate,
    endDate: effectiveDate,
    focusSection,
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

interface TieredNavigationSectionConfig {
  advancedTab: string;
  advancedSection: string;
  advancedExpand?: string;
  advancedUsesDay?: boolean;
  recommendedSection: string;
  recommendedExpand?: string;
  standardSection: string;
  standardExpand?: string;
}

const TIERED_NAVIGATION_SECTIONS: Readonly<
  Record<string, TieredNavigationSectionConfig>
> = {
  completeCoreTargetsSetup: {
    advancedTab: "physiology",
    advancedSection: "physiology-core",
    recommendedSection: "recommended-core",
    standardSection: "standard-core",
  },
  setPersonalBedtimeOverride: {
    advancedTab: "schedule",
    advancedSection: "schedule-bedtime",
    advancedExpand: "sleep_bedtime",
    advancedUsesDay: true,
    recommendedSection: "recommended-bedtime",
    recommendedExpand: "sleep_bedtime",
    standardSection: "standard-bedtime",
    standardExpand: "sleep_bedtime",
  },
  confirmHealthSafetyProfile: {
    advancedTab: "physiology",
    advancedSection: "physiology-status",
    advancedExpand: "physiology_status",
    recommendedSection: "recommended-health",
    standardSection: "standard-health",
  },
  safety_conflict_needs_confirmation: {
    advancedTab: "physiology",
    advancedSection: "physiology-status",
    advancedExpand: "physiology_status",
    recommendedSection: "recommended-health",
    standardSection: "standard-health",
  },
  addWaistOrBodyFatEstimate: {
    advancedTab: "physiology",
    advancedSection: "physiology-body-fat",
    recommendedSection: "recommended-body-fat",
    standardSection: "tier-switcher",
  },
  fillTodayStateEnergyTags: {
    advancedTab: "schedule",
    advancedSection: "schedule-state-tags",
    advancedExpand: "detailed_state",
    advancedUsesDay: true,
    recommendedSection: "recommended-health",
    standardSection: "standard-health",
  },
  logWeeklyCalibrationCheckIn: {
    advancedTab: "calibration",
    advancedSection: "calibration-checkin",
    recommendedSection: "recommended-core",
    standardSection: "standard-core",
  },
};

const buildSectionParams = ({
  section,
  expand,
}: {
  section: string;
  expand?: string;
}): Record<string, string> => {
  const params: Record<string, string> = { focusSection: section };
  if (expand) params.focusExpand = expand;
  return params;
};

const buildTieredNutritionTarget: NavigationTargetBuilder = ({
  tipId,
  systemTier,
  nonce,
  resolvedDay,
}) => {
  const config = TIERED_NAVIGATION_SECTIONS[tipId];
  if (!config) return undefined;
  if (systemTier === "advanced") {
    const params: Record<string, string> = {
      focusTab: config.advancedTab,
      focusSection: config.advancedSection,
    };
    if (config.advancedExpand) params.focusExpand = config.advancedExpand;
    if (config.advancedUsesDay) params.focusDay = resolvedDay;
    return buildNutritionTarget({ nonce, params });
  }
  if (systemTier === "recommended") {
    return buildNutritionTarget({
      nonce,
      params: buildSectionParams({
        section: config.recommendedSection,
        expand: config.recommendedExpand,
      }),
    });
  }
  return buildNutritionTarget({
    nonce,
    params: buildSectionParams({
      section: config.standardSection,
      expand: config.standardExpand,
    }),
  });
};

const buildDietaryPatternTarget: NavigationTargetBuilder = ({
  systemTier,
  nonce,
}) => {
  if (systemTier === "advanced") {
    return buildNutritionTarget({
      nonce,
      params: {
        focusTab: "physiology",
        focusSection: "physiology-food-sources",
        focusExpand: "food_sources",
      },
    });
  }
  if (systemTier === "recommended") {
    return buildNutritionTarget({
      nonce,
      params: { focusSection: "recommended-diet" },
    });
  }
  return buildNutritionTarget({
    nonce,
    params: { focusSection: "meal-preferences", focusExpand: "meal_prefs" },
  });
};

const buildDrinkShortcutTarget: NavigationTargetBuilder = ({ nonce }) =>
  buildHomeFocusTarget({
    nonce,
    focusSection: "home-drink-shortcut",
    includeReturnTo: false,
  });

interface MealTargetConfig {
  mealTime: "breakfast" | "dinner" | "drink";
  focusSection: "consumed_at" | "voice_camera";
}

const MEAL_TARGET_CONFIGS: Readonly<Record<string, MealTargetConfig>> = {
  discoverConsumedAtTimePicker: {
    mealTime: "breakfast",
    focusSection: "consumed_at",
  },
  waterOnlyDayAnchorMeal: {
    mealTime: "breakfast",
    focusSection: "voice_camera",
  },
  middayEmptyLogQuickStart: {
    mealTime: "breakfast",
    focusSection: "voice_camera",
  },
  supplementOnlyNeedsRealMeal: {
    mealTime: "breakfast",
    focusSection: "voice_camera",
  },
  drinksSilentCaloriesCapture: {
    mealTime: "drink",
    focusSection: "voice_camera",
  },
  forgottenYesterdayBackdateTip: {
    mealTime: "dinner",
    focusSection: "consumed_at",
  },
};

const buildConfiguredMealTarget: NavigationTargetBuilder = ({
  tipId,
  effectiveDate,
  nonce,
}) => {
  const config = MEAL_TARGET_CONFIGS[tipId];
  if (!config) return undefined;
  return buildAddMealTarget({
    effectiveDate,
    nonce,
    mealTime: config.mealTime,
    focusSection: config.focusSection,
  });
};

const buildCustomMealCountOrderTarget: NavigationTargetBuilder = ({
  systemTier,
  nonce,
}) => {
  const params: Record<string, string> = {
    focusSection: "meal-preferences",
    focusExpand: "meal_prefs",
  };
  if (systemTier === "advanced") params.focusTab = "physiology";
  return buildNutritionTarget({ nonce, params });
};

const buildCoachContextTarget: NavigationTargetBuilder = ({
  effectiveDate,
  nonce,
}) =>
  buildCalendarDateRouteTarget({
    effectiveDate,
    nonce,
    focusSection: "context_badges",
  });

const buildMicronutrientsTarget: NavigationTargetBuilder = ({ nonce }) => ({
  pathname: "/(auth)/(tabs)/(home)/micronutrients",
  params: {
    focusSection: "status_summary",
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

const buildCustomizationTarget: NavigationTargetBuilder = ({ nonce }) => ({
  pathname: "/customization",
  params: {
    focusSection: "customize-home",
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

const buildVoiceLoggingTarget: NavigationTargetBuilder = ({ nonce }) =>
  buildHomeFocusTarget({
    nonce,
    focusSection: "home-voice-input",
    includeReturnTo: false,
  });

const buildHandPortionTarget: NavigationTargetBuilder = ({ nonce }) => ({
  pathname: "/(auth)/(tabs)/(profile)/handCalibration",
  params: {
    focusSection: "hand-portion-stage",
    focusTs: nonce,
    returnTo: RETURN_TO_HOME,
  },
});

const buildTierSwitcherTarget: NavigationTargetBuilder = ({ nonce }) =>
  buildNutritionTarget({
    nonce,
    params: { focusSection: "tier-switcher" },
  });

const buildWaterTarget: NavigationTargetBuilder = ({
  effectiveDate,
  nonce,
}) => buildAddWaterTarget({ effectiveDate, nonce });

const buildDietBreakTarget: NavigationTargetBuilder = ({
  systemTier,
  nonce,
}) => {
  if (systemTier === "advanced") {
    return buildNutritionTarget({
      nonce,
      params: {
        focusTab: "calibration",
        focusSection: "calibration-adjustment",
      },
    });
  }
  return buildNutritionTarget({
    nonce,
    params: { focusSection: "capabilities" },
  });
};

const buildBackfillHistoryTarget: NavigationTargetBuilder = ({
  effectiveDate,
  nonce,
}) =>
  buildDateRouteTarget({
    pathname: "/(auth)/(tabs)/(home)/mealHistory",
    effectiveDate,
    focusSection: "edit_meals",
    nonce,
  });

const buildCoachWeakestTarget: NavigationTargetBuilder = ({
  effectiveDate,
  nonce,
}) =>
  buildCalendarDateRouteTarget({
    effectiveDate,
    nonce,
    focusSection: "score_breakdown",
  });

const NAVIGATION_TARGET_BUILDERS: Readonly<
  Record<string, NavigationTargetBuilder>
> = {
  completeCoreTargetsSetup: buildTieredNutritionTarget,
  setPersonalBedtimeOverride: buildTieredNutritionTarget,
  confirmHealthSafetyProfile: buildTieredNutritionTarget,
  safety_conflict_needs_confirmation: buildTieredNutritionTarget,
  addWaistOrBodyFatEstimate: buildTieredNutritionTarget,
  chooseDietaryPatternPreferences: buildDietaryPatternTarget,
  fillTodayStateEnergyTags: buildTieredNutritionTarget,
  discoverDrinkShortcutHome: buildDrinkShortcutTarget,
  discoverConsumedAtTimePicker: buildConfiguredMealTarget,
  discoverCustomMealCountOrder: buildCustomMealCountOrderTarget,
  discoverCoachContextTapEdit: buildCoachContextTarget,
  discoverMicronutrientsHubVsToday: buildMicronutrientsTarget,
  discoverCustomizeScreenLayouts: buildCustomizationTarget,
  discoverVoiceAndCameraLogging: buildVoiceLoggingTarget,
  discoverHandPortionEstimator: buildHandPortionTarget,
  discoverNutritionTiersAndSchedule: buildTierSwitcherTarget,
  neglectedZeroWaterReminder: buildWaterTarget,
  buildThreeDayWaterStreak: buildWaterTarget,
  morningWaterFrontLoad: buildWaterTarget,
  spreadWaterEvenly: buildWaterTarget,
  overhydrationSodiumGuard: buildWaterTarget,
  logWeeklyCalibrationCheckIn: buildTieredNutritionTarget,
  matadorStructuredDietBreak: buildDietBreakTarget,
  waterOnlyDayAnchorMeal: buildConfiguredMealTarget,
  middayEmptyLogQuickStart: buildConfiguredMealTarget,
  supplementOnlyNeedsRealMeal: buildConfiguredMealTarget,
  drinksSilentCaloriesCapture: buildConfiguredMealTarget,
  forgottenYesterdayBackdateTip: buildConfiguredMealTarget,
  eveningUnderloggedBackfillCheck: buildBackfillHistoryTarget,
  coachFocusWeakest: buildCoachWeakestTarget,
};

export const resolveDailyTipNavigationTarget = (
  tipId: string,
  context: ResolveDailyTipActionContext,
): DailyTipNavigationTarget | undefined => {
  const builder = NAVIGATION_TARGET_BUILDERS[tipId];
  if (!builder) return undefined;
  return builder({
    tipId,
    effectiveDate: context.effectiveDate,
    systemTier: context.systemTier,
    resolvedDay: context.dayOfWeek ?? resolveDayFromIso(context.effectiveDate),
    nonce: context.focusNonce ?? buildFocusNonce(),
  });
};

interface ActionDescriptor {
  mode: DailyTipActionMode;
  oneTime: boolean | "member";
  primaryCta: DailyTipPrimaryCtaKind;
  locationCta?: DailyTipLocationCtaKind;
}

const ACTION_DESCRIPTORS_BY_TIP_ID: Readonly<
  Record<string, ActionDescriptor>
> = Object.fromEntries(
  (
    [
      [
        [
          "completeCoreTargetsSetup",
          "setPersonalBedtimeOverride",
          "confirmHealthSafetyProfile",
          "addWaistOrBodyFatEstimate",
          "chooseDietaryPatternPreferences",
          "fillTodayStateEnergyTags",
        ],
        {
          mode: "setup_confirm",
          oneTime: "member",
          primaryCta: "confirm_now",
        },
      ],
      [
        ["safety_conflict_needs_confirmation"],
        {
          mode: "setup_confirm",
          oneTime: false,
          primaryCta: "review_now",
        },
      ],
      [
        [
          "discoverDrinkShortcutHome",
          "discoverConsumedAtTimePicker",
          "discoverCustomMealCountOrder",
          "discoverCoachContextTapEdit",
          "discoverMicronutrientsHubVsToday",
          "discoverCustomizeScreenLayouts",
          "discoverVoiceAndCameraLogging",
          "discoverHandPortionEstimator",
          "discoverNutritionTiersAndSchedule",
        ],
        {
          mode: "habit_with_location",
          oneTime: true,
          primaryCta: "got_it",
          locationCta: "show_location",
        },
      ],
      [
        [
          "neglectedZeroWaterReminder",
          "buildThreeDayWaterStreak",
          "morningWaterFrontLoad",
          "spreadWaterEvenly",
        ],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "hydrated_done",
          locationCta: "open_water",
        },
      ],
      [
        ["overhydrationSodiumGuard"],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "reviewed_done",
          locationCta: "open_water",
        },
      ],
      [
        ["logWeeklyCalibrationCheckIn"],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "weighed_in_done",
          locationCta: "show_location",
        },
      ],
      [
        ["matadorStructuredDietBreak"],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "planned_done",
          locationCta: "show_location",
        },
      ],
      [
        [
          "waterOnlyDayAnchorMeal",
          "middayEmptyLogQuickStart",
          "supplementOnlyNeedsRealMeal",
          "drinksSilentCaloriesCapture",
        ],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "logged_done",
          locationCta: "log_now",
        },
      ],
      [
        ["forgottenYesterdayBackdateTip"],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "logged_done",
          locationCta: "show_location",
        },
      ],
      [
        ["eveningUnderloggedBackfillCheck"],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "reviewed_done",
          locationCta: "open_log",
        },
      ],
      [
        ["coachFocusWeakest"],
        {
          mode: "habit_with_location",
          oneTime: false,
          primaryCta: "reviewed_done",
          locationCta: "open_coach",
        },
      ],
    ] as readonly [readonly string[], ActionDescriptor][]
  ).flatMap(([ids, descriptor]) =>
    ids.map((id) => [id, descriptor] as const),
  ),
);

const resolveDescriptorOneTime = ({
  descriptor,
  tipId,
}: {
  descriptor: ActionDescriptor;
  tipId: string;
}): boolean => {
  if (descriptor.oneTime === "member") return isOneTimeDailyTip(tipId);
  return descriptor.oneTime;
};

export const resolveDailyTipActionSpec = (
  tipId: string,
  context: ResolveDailyTipActionContext,
): DailyTipActionSpec => {
  const descriptor = ACTION_DESCRIPTORS_BY_TIP_ID[tipId];
  if (!descriptor) {
    return {
      mode: "standard_habit",
      oneTime: false,
      primaryCta: "mark_done",
    };
  }
  const oneTime = resolveDescriptorOneTime({ descriptor, tipId });
  const spec: DailyTipActionSpec = {
    mode: descriptor.mode,
    oneTime,
    primaryCta: descriptor.primaryCta,
  };
  if (descriptor.locationCta !== undefined) {
    spec.locationCta = descriptor.locationCta;
  }
  const target = resolveDailyTipNavigationTarget(tipId, context);
  if (target !== undefined) spec.target = target;
  return spec;
};
