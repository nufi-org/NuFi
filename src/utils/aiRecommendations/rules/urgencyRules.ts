import type {
  RecommendationActionItem,
  RecommendationCategory,
  RecommendationPriority,
} from "../types";

export interface UrgencyContext {
  caloriesOver: number;
  isPregnantCut: boolean;
  isPregnant: boolean;
  isTeenCut: boolean;
  isPostpartumCut: boolean;
  isGallbladderAggressiveCut: boolean;
  dizzinessSymptom: boolean;
  isKidney: boolean;
  isHypertension: boolean;
  isDiabetes: boolean;
  isHeartFailure: boolean;
}

export interface UrgencyBand {
  tier: number;
  exactIds?: ReadonlySet<string>;
  categories?: ReadonlySet<RecommendationCategory>;
  idPrefixes?: readonly string[];
  matches?: (rec: RecommendationActionItem, ctx: UrgencyContext) => boolean;
}

export const PRIORITY_ORDER: Record<RecommendationPriority, number> = {
  high: 0,
  medium: 1,
  info: 2,
};

export const URGENCY_DEFAULT_TIER = 5;

export const URGENCY_BANDS: readonly UrgencyBand[] = [
  {
    tier: 0,
    exactIds: new Set([
      "conflict_needs_confirmation",
      "grapefruit_drug_alert",
      "alcohol_pregnant_alert",
      "water_limit_exceeded",
    ]),
    matches: (rec, ctx) => {
      if (rec.id === "teen_growth_safety" && ctx.isTeenCut) return true;
      if (rec.id === "severe_undereating" && ctx.isDiabetes) return true;
      if (rec.id === "clinical_kidney_guard" && ctx.isKidney) return true;
      if (rec.id === "heart_failure_care" && ctx.isHeartFailure) return true;
      if (rec.id === "pregnancy_support" && ctx.isPregnantCut) return true;
      if (rec.id === "stress_symptom_care" && ctx.dizzinessSymptom) return true;
      if (rec.id === "caffeine_timing_limit" && ctx.isPregnant) return true;
      return rec.id.startsWith("micro_high_") && rec.priority === "high";
    },
  },
  {
    tier: 1,
    exactIds: new Set(["severe_undereating", "celiac_gluten_alert"]),
    matches: (rec, ctx) => {
      if (rec.id === "calorie_surplus_alert" && ctx.caloriesOver >= 100) {
        return true;
      }
      if (rec.id === "gallbladder_care" && ctx.isGallbladderAggressiveCut) {
        return true;
      }
      if (rec.id === "postpartum_support" && ctx.isPostpartumCut) return true;
      if (
        rec.id === "sodium_high_balance" &&
        (ctx.isHypertension || ctx.isHeartFailure)
      ) {
        return true;
      }
      return rec.id === "who_free_sugar_limit" && ctx.isDiabetes;
    },
  },
  {
    tier: 2,
    exactIds: new Set([
      "sodium_high_balance",
      "who_free_sugar_limit",
      "caffeine_timing_limit",
      "protein_limit_exceeded",
      "who_fats_quality",
      "calorie_surplus_alert",
      "alcohol_recovery",
      "thyroid_medication_timing",
      "glp1_nutrition_care",
      "warfarin_vitamin_k_consistency",
      "antibiotics_spacing",
      "corticosteroids_care",
      "grapefruit_med_note",
      "late_low_budget_fit",
      "budget_front_loaded",
    ]),
    idPrefixes: ["micro_high_"],
  },
  {
    tier: 3,
    exactIds: new Set([
      "poor_sleep_regulation",
      "late_night_circadian",
      "meal_spacing_clustered",
      "meal_spacing_long_gap",
      "morning_start_fuel",
      "midday_missed_meals",
      "late_empty_log",
      "day_plan_unverified_time",
      "day_plan_past_empty",
      "opening_day_plan",
      "hydration_action",
      "stress_symptom_care",
      "low_energy_care",
      "ramadan_fasting_guide",
      "night_shift_nutrition",
    ]),
  },
  {
    tier: 4,
    exactIds: new Set([
      "early_light_density_need",
      "early_heavy_density_need",
      "food_quality_ultra_processed",
      "teen_growth_safety",
      "older_adult_aging_care",
      "plant_based_checklist",
      "fiber_produce_gap",
    ]),
    categories: new Set(["clinical", "sport", "macros"]),
    idPrefixes: ["micro_gap_"],
  },
];
