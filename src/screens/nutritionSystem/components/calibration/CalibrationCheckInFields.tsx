import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { NumericField, TextField } from "../FormControls";
import type { CalibrationCheckInFormModel } from "./useCalibrationCheckInForm";

export function CalibrationCheckInFields({
  form,
}: {
  form: CalibrationCheckInFormModel;
}) {
  const { t } = useTranslation();
  return (
    <>
      <TextField
        label={t("nutritionSystem.calibration.dateLabel")}
        value={form.date}
        onChangeText={form.setDate}
        placeholder="YYYY-MM-DD"
        debounceMs={0}
      />
      <View className="flex-row gap-2.5">
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.calibration.morningWeightLabel")}
            value={form.morningWeightKg}
            decimal
            min={25}
            max={350}
            debounceMs={0}
            onChangeNumber={form.setMorningWeightKg}
          />
        </View>
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.calibration.waistLabel")}
            value={form.waistCm}
            decimal
            min={40}
            max={200}
            debounceMs={0}
            onChangeNumber={form.setWaistCm}
          />
        </View>
      </View>
      <View className="flex-row gap-2.5">
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.calibration.caloriesLabel")}
            value={form.caloriesLogged}
            decimal={false}
            min={500}
            max={8000}
            debounceMs={0}
            onChangeNumber={form.setCaloriesLogged}
          />
        </View>
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.calibration.adherenceLabel")}
            value={form.adherencePct}
            decimal={false}
            min={0}
            max={100}
            debounceMs={0}
            onChangeNumber={form.setAdherencePct}
          />
        </View>
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.calibration.sleepLabel")}
            value={form.sleepHours}
            decimal
            min={0}
            max={16}
            placeholder="7.5"
            debounceMs={0}
            onChangeNumber={form.setSleepHours}
          />
        </View>
      </View>
    </>
  );
}
