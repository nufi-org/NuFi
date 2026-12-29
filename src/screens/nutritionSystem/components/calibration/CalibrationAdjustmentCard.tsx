import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import Button from "@/src/components/Button";
import {
  MetricRow,
  NoticeBanner,
  NumericField,
  SectionCard,
} from "../FormControls";
import type {
  CalibrationResult,
  CalibrationSettings,
} from "@/src/types/nutritionSystem";
import { formatSigned } from "./calibrationFormatting";

export function CalibrationAdjustmentCard({
  cal,
  manualCalorieAdjustmentKcal,
  weeksInDeficit,
  onApplyRecommendedAdjustment,
  onUpdateCalibration,
  onMarkComprehensiveReviewDone,
}: {
  cal: Pick<
    CalibrationResult,
    | "adjustmentReasonKey"
    | "recommendedAdjustmentKcal"
    | "comprehensiveReviewDue"
    | "dietBreakRecommended"
  >;
  manualCalorieAdjustmentKcal: number;
  weeksInDeficit: number;
  onApplyRecommendedAdjustment: () => void;
  onUpdateCalibration: (patch: Partial<CalibrationSettings>) => void;
  onMarkComprehensiveReviewDone: () => void;
}) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="calibration-adjustment">
      <SectionCard title={t("nutritionSystem.calibration.adjustmentTitle")}>
        <NoticeBanner tone="info" body={t(cal.adjustmentReasonKey)} />
        <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
          <MetricRow
            label={t("nutritionSystem.calibration.recommendedDelta", {
              delta: formatSigned(cal.recommendedAdjustmentKcal),
            })}
            value=""
            highlight={cal.recommendedAdjustmentKcal !== 0}
          />
          <MetricRow
            label={t("nutritionSystem.calibration.currentManualAdj", {
              delta: formatSigned(manualCalorieAdjustmentKcal),
            })}
            value=""
            isLast
          />
        </View>
        {cal.recommendedAdjustmentKcal !== 0 ? (
          <Button
            label={t("nutritionSystem.calibration.applyAdjustment", {
              delta: formatSigned(cal.recommendedAdjustmentKcal),
            })}
            onPress={onApplyRecommendedAdjustment}
          />
        ) : null}
        <NumericField
          label={t("nutritionSystem.calibration.weeksInDeficit")}
          value={weeksInDeficit}
          decimal={false}
          min={0}
          max={52}
          onChangeNumber={(v) => onUpdateCalibration({ weeksInDeficit: v ?? 0 })}
        />
        {cal.comprehensiveReviewDue ? (
          <NoticeBanner
            tone="warning"
            body={t("nutritionSystem.calibration.reviewDueNotice")}
          />
        ) : null}
        {cal.dietBreakRecommended ? (
          <NoticeBanner
            tone="warning"
            body={t("nutritionSystem.calibration.dietBreakNotice")}
          />
        ) : null}
        <Pressable
          onPress={onMarkComprehensiveReviewDone}
          className="items-center rounded-xl border border-emerald-600 py-2.5 dark:border-lime-500"
        >
          <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
            {t("nutritionSystem.calibration.markReviewDone")}
          </Text>
        </Pressable>
      </SectionCard>
    </FocusHighlight>
  );
}
