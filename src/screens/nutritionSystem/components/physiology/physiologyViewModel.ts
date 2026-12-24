import type { TFunction } from "i18next";
import type {
  BiologicalSex,
  DietaryPattern,
  GoalPace,
  NutritionGoal,
  SunExposureLevel,
} from "@/src/types/nutritionSystem";
import { buildStatusOptions } from "../../shared/medicalNotice";

export const PROTEIN_SOURCE_KEYS = [
  "chicken",
  "fish",
  "eggs",
  "red_meat",
  "greek_yogurt",
  "legumes",
  "tofu",
  "whey",
] as const;

export const FAT_SOURCE_KEYS = [
  "olive_oil",
  "avocado",
  "nuts",
  "fatty_fish",
  "butter_ghee",
  "coconut",
] as const;

export const FIBER_SOURCE_KEYS = [
  "oats",
  "vegetables",
  "berries",
  "lentils",
  "chia_flax",
] as const;

export function buildPhysiologyOptions(sex: BiologicalSex, t: TFunction) {
  return {
    sexOptions: [
      { value: "male" as BiologicalSex, label: t("nutritionSystem.body.male") },
      {
        value: "female" as BiologicalSex,
        label: t("nutritionSystem.body.female"),
      },
    ],
    goalOptions: (["cut", "maintain", "bulk"] as NutritionGoal[]).map(
      (value) => ({
        value,
        label: t(`nutritionSystem.body.goals.${value}`),
      }),
    ),
    paceOptions: (["conservative", "moderate", "aggressive"] as GoalPace[]).map(
      (value) => ({
        value,
        label: t(`nutritionSystem.body.paces.${value}`),
      }),
    ),
    statusOptions: buildStatusOptions(sex, t),
    dietaryPatternOptions: (
      ["omnivore", "pescatarian", "vegetarian", "vegan"] as DietaryPattern[]
    ).map((value) => ({
      value,
      label: t(`nutritionSystem.body.patterns.${value}`),
    })),
    sunOptions: (["minimal", "moderate", "high"] as SunExposureLevel[]).map(
      (value) => ({
        value,
        label: t(`nutritionSystem.body.sunLevels.${value}`),
      }),
    ),
    proteinOptions: PROTEIN_SOURCE_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.body.sourceOptions.${value}`),
    })),
    fatOptions: FAT_SOURCE_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.body.sourceOptions.${value}`),
    })),
    fiberOptions: FIBER_SOURCE_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.body.sourceOptions.${value}`),
    })),
  };
}

export function buildPhysiologySummary(params: {
  hasReasons: boolean;
  reasonsText: string;
  statusLabel: string;
  t: TFunction;
}): string {
  const { hasReasons, reasonsText, statusLabel, t } = params;
  return hasReasons
    ? `${t("nutritionSystem.body.medicalNoticeTitle")}: ${reasonsText}`
    : t("nutritionSystem.body.physiologySummaryToggle", {
        status: statusLabel,
      });
}

export function buildFoodSourcesSummary(params: {
  dietaryPattern: DietaryPattern;
  loggedMl: number;
  targetMl: number;
  t: TFunction;
}): string {
  return params.t("nutritionSystem.body.foodSourcesSummaryToggle", {
    pattern: params.t(`nutritionSystem.body.patterns.${params.dietaryPattern}`),
    logged: params.loggedMl,
    target: params.targetMl,
  });
}
