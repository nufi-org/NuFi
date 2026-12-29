import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { MetricRow, SectionCard } from "../FormControls";
import type { CalibrationResult } from "@/src/types/nutritionSystem";
import { formatSigned } from "./calibrationFormatting";

const resolveTrueTdeeValue = ({
  ready,
  kcal,
  kcalUnit,
  pendingLabel,
}: {
  ready: boolean;
  kcal: number | null;
  kcalUnit: string;
  pendingLabel: string;
}): string => {
  if (!ready) return pendingLabel;
  if (kcal === null) return pendingLabel;
  return `${kcal} ${kcalUnit}`;
};

function CalibrationDeltaRow({
  deltaKcal,
  isLast,
}: {
  deltaKcal: number | null;
  isLast: boolean;
}) {
  const { t } = useTranslation();
  if (deltaKcal === null) return null;
  return (
    <MetricRow
      label={t("nutritionSystem.calibration.estimatedDelta", {
        delta: formatSigned(deltaKcal),
      })}
      value=""
      isLast={isLast}
    />
  );
}

function CalibrationTrendRow({
  trendKgPerWeek,
  isLast,
}: {
  trendKgPerWeek: number | null;
  isLast: boolean;
}) {
  const { t } = useTranslation();
  if (trendKgPerWeek === null) return null;
  return (
    <MetricRow
      label={t("nutritionSystem.calibration.weightTrend", {
        trend: formatSigned(trendKgPerWeek),
      })}
      value=""
      isLast={isLast}
    />
  );
}

function CalibrationAvgIntakeRow({
  avgIntakeKcal,
}: {
  avgIntakeKcal: number | null;
}) {
  const { t } = useTranslation();
  if (avgIntakeKcal === null) return null;
  return (
    <MetricRow
      label={t("nutritionSystem.calibration.avgIntake", {
        kcal: avgIntakeKcal,
      })}
      value=""
      isLast
    />
  );
}

export function CalibrationTrueTdeeCard({
  cal,
}: {
  cal: Pick<
    CalibrationResult,
    | "excludedShiftDays"
    | "analyzableDays"
    | "trueTdeeReady"
    | "trueTdeeKcal"
    | "estimatedVsTrueDeltaKcal"
    | "avgIntakeInWindowKcal"
    | "weightTrendKgPerWeek"
  >;
}) {
  const { t } = useTranslation();
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const deltaKcal = cal.estimatedVsTrueDeltaKcal;
  const trend = cal.weightTrendKgPerWeek;
  const avgIntake = cal.avgIntakeInWindowKcal;
  const primaryIsLast =
    deltaKcal === null && trend === null && avgIntake === null;
  const deltaIsLast = trend === null && avgIntake === null;
  const trendIsLast = avgIntake === null;
  return (
    <FocusHighlight id="calibration-true-tdee">
      <SectionCard
        title={t("nutritionSystem.calibration.trueTdeeTitle")}
        subtitle={t("nutritionSystem.calibration.shiftExclusionNote", {
          excluded: cal.excludedShiftDays,
          analyzable: cal.analyzableDays,
        })}
      >
        <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
          <MetricRow
            label={t("nutritionSystem.calibration.trueTdeeTitle")}
            value={resolveTrueTdeeValue({
              ready: cal.trueTdeeReady,
              kcal: cal.trueTdeeKcal,
              kcalUnit,
              pendingLabel: t("nutritionSystem.calibration.trueTdeePending"),
            })}
            highlight={cal.trueTdeeReady}
            isLast={primaryIsLast}
          />
          <CalibrationDeltaRow
            deltaKcal={deltaKcal}
            isLast={deltaIsLast}
          />
          <CalibrationTrendRow
            trendKgPerWeek={trend}
            isLast={trendIsLast}
          />
          <CalibrationAvgIntakeRow avgIntakeKcal={avgIntake} />
        </View>
      </SectionCard>
    </FocusHighlight>
  );
}
