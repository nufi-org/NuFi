import type { TFunction } from "i18next";
import type {
  BiologicalSex,
  BodyCompositionResult,
  GoalPace,
  NutritionGoal,
  RecommendedTierSummary,
  Tier2DailyWorkLevel,
  Tier2EatingHabit,
  Tier2ExerciseIntensity,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";
import { buildStatusOptions } from "../../shared/medicalNotice";

export type YesNoValue = "yes" | "no";

export interface MetricRowDescriptor {
  key: string;
  label: string;
  value: string;
  highlight?: boolean;
  isLast?: boolean;
}

const EXERCISE_TYPE_KEYS: readonly Tier2ExerciseType[] = [
  "resistance",
  "endurance",
  "explosive",
  "mixed",
  "mobility",
];

const EXERCISE_INTENSITY_KEYS: readonly Tier2ExerciseIntensity[] = [
  "light",
  "moderate",
  "heavy",
  "very_heavy",
];

const WORK_LEVEL_KEYS: readonly Tier2DailyWorkLevel[] = [
  "desk",
  "standing",
  "light_movement",
  "moderate_active",
  "heavy_physical",
];

const EATING_HABIT_KEYS: readonly Tier2EatingHabit[] = [
  "healthy_balanced",
  "high_protein_clean",
  "typical_mixed",
  "frequent_fast_food",
  "vegan_plant",
];

export function buildRecommendedOptions(sex: BiologicalSex, t: TFunction) {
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
        label: t(`nutritionSystem.recommended.paces.${value}`),
      }),
    ),
    statusOptions: buildStatusOptions(sex, t),
    yesNoOptions: [
      { value: "yes" as YesNoValue, label: t("nutritionSystem.recommended.yes") },
      { value: "no" as YesNoValue, label: t("nutritionSystem.recommended.no") },
    ],
    exerciseTypeOptions: EXERCISE_TYPE_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.recommended.exerciseTypes.${value}`),
    })),
    exerciseIntensityOptions: EXERCISE_INTENSITY_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.recommended.intensities.${value}`),
    })),
    workLevelOptions: WORK_LEVEL_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.recommended.workLevels.${value}`),
    })),
    eatingHabitOptions: EATING_HABIT_KEYS.map((value) => ({
      value,
      label: t(`nutritionSystem.recommended.eatingHabits.${value}`),
    })),
  };
}

function buildWeeklyChangeText(
  summary: RecommendedTierSummary,
  t: TFunction,
): string {
  const unit = t("nutritionSystem.recommended.kgPerWeek");
  const prefix = summary.estimatedWeeklyWeightChangeKg > 0 ? "+" : "";
  return `${prefix}${summary.estimatedWeeklyWeightChangeKg} ${unit}`;
}

function buildEnergyRows(
  summary: RecommendedTierSummary,
  t: TFunction,
): MetricRowDescriptor[] {
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const lbmLabel =
    summary.lbmEquationUsed === "cunningham"
      ? t("nutritionSystem.macros.lbmLabelCunningham")
      : t("nutritionSystem.macros.lbmLabelKatch");
  return [
    {
      key: "mifflin",
      label: t("nutritionSystem.macros.mifflinLabel"),
      value: `${summary.mifflinBmrKcal} ${kcalUnit}`,
    },
    {
      key: "lbmBmr",
      label: lbmLabel,
      value: `${summary.lbmBmrKcal} ${kcalUnit}`,
    },
    {
      key: "combinedBmr",
      label: t("nutritionSystem.macros.combinedBmrLabel"),
      value: `${summary.combinedBmrKcal} ${kcalUnit}`,
      highlight: true,
    },
    {
      key: "workNeat",
      label: t("nutritionSystem.recommended.workNeatRow"),
      value: `${summary.workNeatKcal} ${kcalUnit}`,
    },
    {
      key: "exerciseAvg",
      label: t("nutritionSystem.recommended.exerciseAvgRow"),
      value: `${summary.exerciseDailyKcal} ${kcalUnit}`,
    },
    {
      key: "tdee",
      label: t("nutritionSystem.recommended.tdeeRow"),
      value: `${summary.tdeeKcal} ${kcalUnit}`,
      highlight: true,
    },
    {
      key: "dailyTarget",
      label: t("nutritionSystem.summaryStrip.dailyTarget"),
      value: `${summary.targetCalories} ${kcalUnit}`,
      highlight: true,
    },
    {
      key: "weeklyChange",
      label: t("nutritionSystem.recommended.weeklyChangeRow"),
      value: buildWeeklyChangeText(summary, t),
      isLast: true,
    },
  ];
}

function buildMacroRows(
  summary: RecommendedTierSummary,
  t: TFunction,
): MetricRowDescriptor[] {
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  return [
    {
      key: "protein",
      label: t("nutritionSystem.standard.proteinRow"),
      value: `${summary.proteinGrams} ${gramUnit} (${summary.proteinGramsPerKgWeight} ${t("nutritionSystem.recommended.gPerKgUnit")})`,
      highlight: true,
    },
    {
      key: "fat",
      label: t("nutritionSystem.standard.fatRow"),
      value: `${summary.fatGrams} ${gramUnit} (≤ ${summary.saturatedCapGrams} ${gramUnit} ${t("nutritionSystem.recommended.satFatTag")})`,
    },
    {
      key: "carbs",
      label: t("nutritionSystem.standard.carbsRow"),
      value: `${summary.carbsGrams} ${gramUnit}`,
    },
    {
      key: "fiber",
      label: t("nutritionSystem.recommended.fiberRow"),
      value: `${summary.fiberGrams} ${gramUnit} (${summary.fiberRange.min}–${summary.fiberRange.max})`,
    },
    {
      key: "hydration",
      label: t("nutritionSystem.recommended.hydrationRow"),
      value: `${summary.recommendedHydrationMl} ${t("nutritionSystem.recommended.mlUnit")}`,
      isLast: true,
    },
  ];
}

export function buildRecommendedOutputRows(
  summary: RecommendedTierSummary,
  t: TFunction,
): {
  energyRows: MetricRowDescriptor[];
  macroRows: MetricRowDescriptor[];
} {
  return {
    energyRows: buildEnergyRows(summary, t),
    macroRows: buildMacroRows(summary, t),
  };
}

export function buildInsightRows(
  summary: RecommendedTierSummary,
  bodyComp: Pick<
    BodyCompositionResult,
    "lbmKg" | "fmKg" | "waistToHeightRatio"
  >,
  t: TFunction,
): MetricRowDescriptor[] {
  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");
  const hasWaistRisk =
    bodyComp.waistToHeightRatio !== null && Boolean(summary.waistRiskKey);

  const rows: MetricRowDescriptor[] = [
    {
      key: "bmi",
      label: t("nutritionSystem.recommended.bmiRow"),
      value: `${summary.bmi} (${t(`nutritionSystem.recommended.bmiCategories.${summary.bmiCategoryKey}`)})`,
    },
    {
      key: "ffmi",
      label: t("nutritionSystem.recommended.ffmiRow"),
      value: String(summary.ffmi),
    },
    {
      key: "lbm",
      label: t("nutritionSystem.body.resultsLbm"),
      value: `${bodyComp.lbmKg} ${kgUnit}`,
      highlight: true,
    },
    {
      key: "fm",
      label: t("nutritionSystem.body.resultsFm"),
      value: `${bodyComp.fmKg} ${kgUnit}`,
      isLast: !hasWaistRisk,
    },
  ];

  if (hasWaistRisk && summary.waistRiskKey) {
    rows.push({
      key: "waistToHeight",
      label: t("nutritionSystem.body.waistToHeight"),
      value: `${bodyComp.waistToHeightRatio} (${t(`nutritionSystem.recommended.waistRisk.${summary.waistRiskKey}`)})`,
      isLast: true,
    });
  }

  return rows;
}
