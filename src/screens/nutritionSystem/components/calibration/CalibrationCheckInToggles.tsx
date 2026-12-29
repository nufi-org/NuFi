import { useTranslation } from "react-i18next";
import Button from "@/src/components/Button";
import { SwitchRow } from "../FormControls";
import type { CalibrationCheckInFormModel } from "./useCalibrationCheckInForm";

export function CalibrationCheckInToggles({
  form,
}: {
  form: CalibrationCheckInFormModel;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SwitchRow
        label={t("nutritionSystem.calibration.fastedToggle")}
        value={form.fasted}
        onValueChange={form.setFasted}
      />
      <SwitchRow
        label={t("nutritionSystem.calibration.hydrationToggle")}
        value={form.hydrationConsistent}
        onValueChange={form.setHydrationConsistent}
      />
      <SwitchRow
        label={t("nutritionSystem.calibration.symptomsToggle")}
        value={form.hasSymptoms}
        onValueChange={form.setHasSymptoms}
      />
      <Button
        label={t("nutritionSystem.calibration.addCheckInBtn")}
        onPress={form.handleSaveCheckIn}
      />
    </>
  );
}
