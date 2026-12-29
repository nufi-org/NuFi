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

interface AdvisorNavContext extends Omit<ResolveAdvisorContextTargetParams, "caffeineMg" | "caffeineLimitMg"> {
  caffeineMg: number;
  caffeineLimitMg: number;
  nonce: string;
  resolvedDay: DayOfWeek;
  returnTo: string;
}

interface AdvisorNavBuilders {
  toNutritionSystem: (params: Record<string, string>) => AdvisorContextNavigationTarget;
  toMealHistory: () => AdvisorContextNavigationTarget;
  toAddWater: () => AdvisorContextNavigationTarget;
}

const createAdvisorNavBuilders = (ctx: AdvisorNavContext): AdvisorNavBuilders => ({
  toNutritionSystem: (params) => ({
    pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
    params: { ...params, focusTs: ctx.nonce, returnTo: ctx.returnTo },
  }),
  toMealHistory: () => ({
    pathname: "/(auth)/(tabs)/(home)/mealHistory",
    params: {
      date: ctx.effectiveDate,
      focusSection: "edit_meals",
      focusTs: ctx.nonce,
      returnTo: ctx.returnTo,
    },
  }),
  toAddWater: () => ({
    pathname: "/(auth)/(tabs)/(home)/addWater",
    params: {
      date: ctx.effectiveDate,
      focusSection: "water_intake",
      focusTs: ctx.nonce,
      returnTo: ctx.returnTo,
    },
  }),
});

interface TierNavParams {
  tab?: string;
  section: string;
  expand?: string;
  day?: boolean;
}

interface TieredScenarioConfig {
  advanced: TierNavParams;
  recommended: TierNavParams;
  standard: TierNavParams;
}

const buildTierNavParams = (
  params: TierNavParams,
  ctx: AdvisorNavContext,
): Record<string, string> => {
  const built: Record<string, string> = { focusSection: params.section };
  if (params.tab) built.focusTab = params.tab;
  if (params.expand) built.focusExpand = params.expand;
  if (params.day) built.focusDay = ctx.resolvedDay;
  return built;
};

export const resolveTieredScenarioTarget = (
  ctx: AdvisorNavContext,
  builders: AdvisorNavBuilders,
  config: TieredScenarioConfig,
): AdvisorContextNavigationTarget => {
  const selected =
    ctx.systemTier === "advanced"
      ? config.advanced
      : ctx.systemTier === "recommended"
        ? config.recommended
        : config.standard;
  return builders.toNutritionSystem(buildTierNavParams(selected, ctx));
};

const SLEEP_BEDTIME_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "schedule", section: "schedule-bedtime", expand: "sleep_bedtime", day: true },
  recommended: { section: "recommended-bedtime", expand: "sleep_bedtime" },
  standard: { section: "standard-bedtime", expand: "sleep_bedtime" },
};

const SLEEP_STATE_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "schedule", section: "schedule-state-tags", expand: "detailed_state", day: true },
  recommended: { section: "recommended-bedtime", expand: "sleep_bedtime" },
  standard: { section: "standard-bedtime", expand: "sleep_bedtime" },
};

const SCHEDULE_STATE_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "schedule", section: "schedule-state-tags", expand: "detailed_state", day: true },
  recommended: { section: "recommended-health" },
  standard: { section: "standard-health" },
};

const SPORT_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "schedule", section: "schedule-workout-details", expand: "workout_details", day: true },
  recommended: { section: "recommended-activity" },
  standard: { section: "standard-activity" },
};

const SCHEDULE_DAY_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "schedule", section: "schedule-day", day: true },
  recommended: { section: "recommended-activity" },
  standard: { section: "standard-activity" },
};

const PLANT_BASED_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "physiology", section: "physiology-food-sources", expand: "food_sources" },
  recommended: { section: "recommended-diet" },
  standard: { section: "standard-core" },
};

const GOAL_CORE_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "physiology", section: "physiology-core" },
  recommended: { section: "recommended-core" },
  standard: { section: "standard-core" },
};

const CLINICAL_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "physiology", section: "physiology-status", expand: "physiology_status" },
  recommended: { section: "recommended-health" },
  standard: { section: "standard-health" },
};

const DIET_BREAK_CONFIG: TieredScenarioConfig = {
  advanced: { tab: "calibration", section: "calibration-adjustment" },
  recommended: { section: "capabilities" },
  standard: { section: "capabilities" },
};

const resolveCaffeineAlertTarget = (ctx: AdvisorNavContext, builders: AdvisorNavBuilders) => {
  if (ctx.caffeineMg > ctx.caffeineLimitMg) return builders.toMealHistory();
  if (ctx.systemTier === "advanced") {
    return resolveTieredScenarioTarget(ctx, builders, SCHEDULE_STATE_CONFIG);
  }
  return builders.toMealHistory();
};

const resolveTiered = (config: TieredScenarioConfig) =>
  (ctx: AdvisorNavContext, builders: AdvisorNavBuilders) =>
    resolveTieredScenarioTarget(ctx, builders, config);

const isScheduleStateScenario = (ctx: AdvisorNavContext) =>
  SCHEDULE_STATE_SCENARIO_IDS.has(ctx.badgeId);

const isGoalOrCoreScenario = (ctx: AdvisorNavContext) =>
  ctx.badgeId.startsWith("goal_") || CORE_PROFILE_SCENARIO_IDS.has(ctx.badgeId);

const isClinicalOrPhysiologyScenario = (ctx: AdvisorNavContext) =>
  ctx.badgeId.startsWith("physiological_") || ctx.badgeId.startsWith("clinical_");

const SCENARIO_HANDLERS: Array<{
  matches: (ctx: AdvisorNavContext) => boolean;
  resolve: (ctx: AdvisorNavContext, builders: AdvisorNavBuilders) => AdvisorContextNavigationTarget;
}> = [
  { matches: (ctx) => WATER_SCENARIO_IDS.has(ctx.badgeId), resolve: (_, b) => b.toAddWater() },
  { matches: (ctx) => FOOD_OR_MEAL_SCENARIO_IDS.has(ctx.badgeId), resolve: (_, b) => b.toMealHistory() },
  { matches: (ctx) => CIRCADIAN_BEDTIME_SCENARIO_IDS.has(ctx.badgeId), resolve: resolveTiered(SLEEP_BEDTIME_CONFIG) },
  { matches: (ctx) => ctx.badgeId === "poor_sleep", resolve: resolveTiered(SLEEP_STATE_CONFIG) },
  { matches: (ctx) => ctx.badgeId === "caffeine_alert", resolve: resolveCaffeineAlertTarget },
  { matches: isScheduleStateScenario, resolve: resolveTiered(SCHEDULE_STATE_CONFIG) },
  { matches: (ctx) => ctx.badgeId.startsWith("sport_"), resolve: resolveTiered(SPORT_CONFIG) },
  { matches: (ctx) => SCHEDULE_DAY_SCENARIO_IDS.has(ctx.badgeId), resolve: resolveTiered(SCHEDULE_DAY_CONFIG) },
  { matches: (ctx) => ctx.badgeId === "plant_based_diet", resolve: resolveTiered(PLANT_BASED_CONFIG) },
  { matches: isGoalOrCoreScenario, resolve: resolveTiered(GOAL_CORE_CONFIG) },
  { matches: isClinicalOrPhysiologyScenario, resolve: resolveTiered(CLINICAL_CONFIG) },
  { matches: (ctx) => ctx.badgeId === "diet_break_recommended", resolve: resolveTiered(DIET_BREAK_CONFIG) },
];

export const resolveAdvisorContextNavigationTarget = (
  params: ResolveAdvisorContextTargetParams,
): AdvisorContextNavigationTarget => {
  const nonce = params.focusNonce ?? buildFocusNonce();
  const resolvedDay = params.dayOfWeek ?? parseIsoDateToDayOfWeek(params.effectiveDate);
  const returnTo = `/(auth)/(tabs)/(home)/aiRecommendation?startDate=${encodeURIComponent(params.effectiveDate)}&endDate=${encodeURIComponent(params.effectiveDate)}`;
  const ctx: AdvisorNavContext = {
    ...params,
    caffeineMg: params.caffeineMg ?? 0,
    caffeineLimitMg: params.caffeineLimitMg ?? 400,
    nonce,
    resolvedDay,
    returnTo,
  };
  const builders = createAdvisorNavBuilders(ctx);
  const handler = SCENARIO_HANDLERS.find((candidate) => candidate.matches(ctx));
  return handler ? handler.resolve(ctx, builders) : builders.toMealHistory();
};
