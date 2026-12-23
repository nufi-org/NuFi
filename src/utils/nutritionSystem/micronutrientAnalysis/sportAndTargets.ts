import type {
  IntegratedNutritionPlan,
  NutritionSystemState,
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";
import { resolveActiveDailyTargets } from "../activeTargets";
import type { SportMicronutrientProfile } from "../micronutrientsModel";
import { classifySportTypeSemantic } from "../semanticParser";
import { computeStandardTierSummary } from "../standardTier";

export const STANDARD_SWEAT_MINUTES: Record<StandardActivityLevel, number> = {
  sedentary: 0,
  light: 20,
  moderate: 35,
  very: 55,
  extra: 75,
};

export const TIER2_WORK_SWEAT_MINUTES: Record<Tier2DailyWorkLevel, number> = {
  desk: 8,
  standing: 18,
  light_movement: 28,
  moderate_active: 42,
  heavy_physical: 58,
};

export const TIER2_EXERCISE_SWEAT_MINUTES: Record<Tier2ExerciseIntensity, number> = {
  light: 20,
  moderate: 35,
  heavy: 50,
  very_heavy: 70,
};

export const TIER3_WORK_SWEAT_MINUTES: Record<WorkMovementLevel, number> = {
  sedentary: 6,
  light_standing: 16,
  moderate_active: 32,
  heavy_physical: 50,
};

const EXACT_SPORT_PROFILES: ReadonlySet<string> = new Set<SportMicronutrientProfile>([
  "endurance",
  "resistance",
  "explosive",
  "mixed",
  "mobility",
]);

interface SportKeywordRule {
  readonly profile: SportMicronutrientProfile;
  readonly pattern: RegExp;
}

const SPORT_KEYWORD_RULES: readonly SportKeywordRule[] = [
  {
    profile: "endurance",
    pattern:
      /(run|jog|marathon|cycling|cycle|bike|swim|triathlon|endurance|cardio|row|soccer|football|basketball|tennis|padel|squash|volleyball|running|ركض|جري|ماراثون|سباح|دراج|كارديو|تحمل|كرة|سلة|قدم|تنس|بادل|طائرة)/,
  },
  {
    profile: "explosive",
    pattern:
      /(hiit|sprint|box|kickbox|mma|combat|wrestling|crossfit|plyo|explosive|sprint|martial|ملاكم|قتال|مصارع|انفجار|تقطيع|كروس|فنون)/,
  },
  {
    profile: "resistance",
    pattern:
      /(lift|weight|strength|hypertrophy|powerlift|bodybuild|resistance|gym|calisthenic|upper|lower|push|pull|legs|حديد|مقاوم|أوزان|اوزان|كمال|قوة|أثقال|اثقال|كاليستنكس|جيم)/,
  },
  {
    profile: "mobility",
    pattern: /(yoga|stretch|pilates|mobility|recovery|يوجا|يوغا|مرون|اطال|إطال|استشفاء)/,
  },
];

export const classifySportType = (
  rawSport: string | undefined,
  semanticParsingEnabled = true,
): SportMicronutrientProfile | null => {
  const normalized = (rawSport ?? "").trim().toLowerCase();
  if (!normalized) return null;

  if (EXACT_SPORT_PROFILES.has(normalized)) {
    return normalized as SportMicronutrientProfile;
  }

  const semanticHit = classifySportTypeSemantic(rawSport, semanticParsingEnabled);
  if (semanticHit) {
    return semanticHit;
  }

  const matchedRule = SPORT_KEYWORD_RULES.find((rule) =>
    rule.pattern.test(normalized),
  );
  return matchedRule ? matchedRule.profile : "mixed";
};

export const resolveDailyTargetCalories = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan | undefined,
  isoDate: string,
): number => {
  if (plan) {
    const active = resolveActiveDailyTargets(state, plan, isoDate);
    if (Number.isFinite(active.targetCalories) && active.targetCalories > 0) {
      return Math.round(active.targetCalories);
    }
  }
  const std = computeStandardTierSummary(
    state.profile,
    state.calibration?.manualCalorieAdjustmentKcal ?? 0,
  );
  return Number.isFinite(std.targetCalories) && std.targetCalories > 0
    ? Math.round(std.targetCalories)
    : 0;
};

export const resolveTargetCaloriesMap = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan | undefined,
  dates: readonly string[],
): Map<string, number> => {
  const map = new Map<string, number>();
  for (const date of dates) {
    if (!map.has(date)) {
      map.set(date, resolveDailyTargetCalories(state, plan, date));
    }
  }
  return map;
};
