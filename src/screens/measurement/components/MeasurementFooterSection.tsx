import { Text, View } from "react-native";
import type { TFunction } from "i18next";
import Button from "@/src/components/Button";

type MeasurementFooterSectionProps = {
  totalWeight: number;
  totalCalories: number;
  t: TFunction;
  onSubmitMeal: () => void;
};

export const MeasurementFooterSection = ({
  totalWeight,
  totalCalories,
  t,
  onSubmitMeal,
}: MeasurementFooterSectionProps) => (
  <View className="mt-4 flex flex-col items-center justify-center gap-2">
    <Text className="text-lg font-bold text-black dark:text-white">
      {t("home.addMeal.MEASUREMENTS.TOTAL_WEIGHT")}
      {totalWeight} {t("foods.units.g")}
    </Text>
    <Text className="text-lg font-bold text-black dark:text-white">
      {t("home.addMeal.MEASUREMENTS.TOTAL_CALORIES")}
      {totalCalories} {t("foods.units.kcal")}
    </Text>
    <Button
      label={t("home.addMeal.MEASUREMENTS.ADD_MEAL")}
      onPress={onSubmitMeal}
    />
  </View>
);
