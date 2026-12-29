import { memo } from "react";
import { View } from "react-native";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { CalibrationAdjustmentCard } from "./calibration/CalibrationAdjustmentCard";
import { CalibrationCheckInCard } from "./calibration/CalibrationCheckInCard";
import { CalibrationStabilityCard } from "./calibration/CalibrationStabilityCard";
import { CalibrationTrueTdeeCard } from "./calibration/CalibrationTrueTdeeCard";
import { CalibrationWeeklyReviewCard } from "./calibration/CalibrationWeeklyReviewCard";
import { useCalibrationCheckInForm } from "./calibration/useCalibrationCheckInForm";
import { useCalibrationDerived } from "./calibration/useCalibrationDerived";

const CalibrationSection = memo(function CalibrationSection() {
  const calSettings = useNutritionSystemStore((s) => s.state.calibration);
  const cal = useNutritionSystemStore((s) => s.plan.calibration);
  const removeCheckIn = useNutritionSystemStore((s) => s.removeCheckIn);
  const updateCalibration = useNutritionSystemStore((s) => s.updateCalibration);
  const applyRecommendedAdjustment = useNutritionSystemStore(
    (s) => s.applyRecommendedAdjustment,
  );
  const markComprehensiveReviewDone = useNutritionSystemStore(
    (s) => s.markComprehensiveReviewDone,
  );
  const {
    checkIns,
    weeklySummary,
    activeSummaryTags,
    visibleCheckIns,
    showAllCheckIns,
    setShowAllCheckIns,
  } = useCalibrationDerived();
  const form = useCalibrationCheckInForm();

  return (
    <View className="gap-4">
      <CalibrationStabilityCard stability={cal.stability} />
      <CalibrationWeeklyReviewCard
        weeklySummary={weeklySummary}
        activeSummaryTags={activeSummaryTags}
      />
      <CalibrationTrueTdeeCard cal={cal} />
      <CalibrationAdjustmentCard
        cal={cal}
        manualCalorieAdjustmentKcal={calSettings.manualCalorieAdjustmentKcal}
        weeksInDeficit={calSettings.weeksInDeficit}
        onApplyRecommendedAdjustment={applyRecommendedAdjustment}
        onUpdateCalibration={updateCalibration}
        onMarkComprehensiveReviewDone={markComprehensiveReviewDone}
      />
      <CalibrationCheckInCard
        form={form}
        checkIns={checkIns}
        visibleCheckIns={visibleCheckIns}
        showAllCheckIns={showAllCheckIns}
        onToggleShowAll={() => setShowAllCheckIns((prev) => !prev)}
        onRemove={removeCheckIn}
      />
    </View>
  );
});

export default CalibrationSection;
