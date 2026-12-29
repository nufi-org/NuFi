import { memo } from "react";
import { useTranslation } from "react-i18next";
import type { IntegratedNutritionPlan } from "@/src/types/nutritionSystem";
import { MetricRow } from "./FormControls";

const formatSigned = (val: number): string => (val > 0 ? `+${val}` : `${val}`);

export const UnlockedBodyMetrics = memo(function UnlockedBodyMetrics({
  visible,
  plan,
}: {
  visible: boolean;
  plan: IntegratedNutritionPlan;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");
  return (
    <>
      <MetricRow
        label={t("nutritionSystem.summaryStrip.bodyFat")}
        value={`${plan.bodyComposition.effectiveBodyFatPct ?? "—"}%`}
        highlight
      />
      <MetricRow
        label={t("nutritionSystem.body.resultsLbm")}
        value={`${plan.bodyComposition.lbmKg} ${kgUnit}`}
      />
      <MetricRow
        label={t("nutritionSystem.recommended.ffmiRow")}
        value={String(plan.recommended.ffmi)}
      />
      <MetricRow
        label={t("nutritionSystem.macros.combinedBmrLabel")}
        value={`${plan.recommended.combinedBmrKcal} ${kcalUnit}`}
      />
    </>
  );
});

export const UnlockedWaistMetric = memo(function UnlockedWaistMetric({
  visible,
  plan,
}: {
  visible: boolean;
  plan: IntegratedNutritionPlan;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  if (plan.bodyComposition.waistToHeightRatio === null) return null;
  if (!plan.recommended.waistRiskKey) return null;
  return (
    <MetricRow
      label={t("nutritionSystem.body.waistToHeight")}
      value={`${plan.bodyComposition.waistToHeightRatio} (${t(`nutritionSystem.recommended.waistRisk.${plan.recommended.waistRiskKey}`)})`}
    />
  );
});

export const UnlockedPrecisionMetrics = memo(function UnlockedPrecisionMetrics({
  visible,
  plan,
}: {
  visible: boolean;
  plan: IntegratedNutritionPlan;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  return (
    <>
      <MetricRow
        label={t("nutritionSystem.capabilities.precisionProteinRow")}
        value={`${plan.recommended.proteinGrams} ${gramUnit} (${plan.recommended.proteinGramsPerKgBasis} ${t("nutritionSystem.recommended.gPerKgUnit")})`}
        highlight
      />
      <MetricRow
        label={t("nutritionSystem.capabilities.satFatAndFiberRow")}
        value={`≤${plan.recommended.saturatedCapGrams} ${gramUnit} · ${plan.recommended.fiberGrams} ${gramUnit}`}
      />
    </>
  );
});

export const UnlockedHydrationMetric = memo(function UnlockedHydrationMetric({
  visible,
  plan,
}: {
  visible: boolean;
  plan: IntegratedNutritionPlan;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  const mlUnit = t("nutritionSystem.recommended.mlUnit");
  return (
    <MetricRow
      label={t("nutritionSystem.recommended.hydrationRow")}
      value={`${plan.micronutrients.recommendedHydrationMl} ${mlUnit}`}
    />
  );
});

export const UnlockedCarbRangeMetric = memo(function UnlockedCarbRangeMetric({
  visible,
  minCarbs,
  maxCarbs,
  isLast,
}: {
  visible: boolean;
  minCarbs: number;
  maxCarbs: number;
  isLast: boolean;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  return (
    <MetricRow
      label={t("nutritionSystem.capabilities.carbRangeRow")}
      value={`${minCarbs}–${maxCarbs} ${gramUnit}`}
      isLast={isLast}
    />
  );
});

export const UnlockedTrueTdeeMetric = memo(function UnlockedTrueTdeeMetric({
  visible,
  plan,
}: {
  visible: boolean;
  plan: IntegratedNutritionPlan;
}) {
  const { t } = useTranslation();
  if (!visible) return null;
  if (plan.calibration.trueTdeeKcal === null) return null;
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  return (
    <MetricRow
      label={t("nutritionSystem.calibration.trueTdeeTitle")}
      value={`${plan.calibration.trueTdeeKcal} ${kcalUnit} (${formatSigned(plan.calibration.recommendedAdjustmentKcal)} ${kcalUnit})`}
      highlight
      isLast
    />
  );
});
