import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { SectionCard } from "../FormControls";
import type { CalibrationCheckIn } from "@/src/types/nutritionSystem";
import { CalibrationCheckInFields } from "./CalibrationCheckInFields";
import { CalibrationCheckInHistory } from "./CalibrationCheckInHistory";
import { CalibrationCheckInToggles } from "./CalibrationCheckInToggles";
import type { CalibrationCheckInFormModel } from "./useCalibrationCheckInForm";

export function CalibrationCheckInCard({
  form,
  checkIns,
  visibleCheckIns,
  showAllCheckIns,
  onToggleShowAll,
  onRemove,
}: {
  form: CalibrationCheckInFormModel;
  checkIns: readonly CalibrationCheckIn[];
  visibleCheckIns: readonly CalibrationCheckIn[];
  showAllCheckIns: boolean;
  onToggleShowAll: () => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="calibration-checkin">
      <SectionCard title={t("nutritionSystem.calibration.logCheckInTitle")}>
        <CalibrationCheckInFields form={form} />
        <CalibrationCheckInToggles form={form} />
        <CalibrationCheckInHistory
          checkIns={checkIns}
          visibleCheckIns={visibleCheckIns}
          showAllCheckIns={showAllCheckIns}
          onToggleShowAll={onToggleShowAll}
          onRemove={onRemove}
        />
      </SectionCard>
    </FocusHighlight>
  );
}
