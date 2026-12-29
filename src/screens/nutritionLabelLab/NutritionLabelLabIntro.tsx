import Button from "@/src/components/Button";
import { Switch, Text, View } from "react-native";
import type { LabTranslate } from "./labHelpers";

export const NutritionLabelLabIntro = ({
  t,
  labMode,
  onToggleLabMode,
  photoReady,
  isRunning,
  onRunScan,
  error,
}: {
  t: LabTranslate;
  labMode: boolean;
  onToggleLabMode: (value: boolean) => void;
  photoReady: boolean;
  isRunning: boolean;
  onRunScan: () => void;
  error: string;
}) => (
  <>
    <Text className="mb-2 text-xl font-bold text-black dark:text-white">
      {t("nutritionLabelLab.title")}
    </Text>
    <Text className="mb-4 text-gray-600 dark:text-gray-300">
      {t("nutritionLabelLab.shadowNotice")}
    </Text>
    <View className="mb-4 flex-row items-center justify-between">
      <Text className="flex-1 text-black dark:text-white">
        {t("nutritionLabelLab.toggle")}
      </Text>
      <Switch
        accessibilityLabel={t("nutritionLabelLab.toggle")}
        value={labMode}
        onValueChange={onToggleLabMode}
      />
    </View>
    <Button
      label={
        isRunning
          ? t("nutritionLabelLab.scanning")
          : t("nutritionLabelLab.runScan")
      }
      disabled={!photoReady || !labMode || isRunning}
      onPress={onRunScan}
    />
    {error ? (
      <Text accessibilityRole="alert" className="my-3 text-red-700">
        {error}
      </Text>
    ) : null}
  </>
);
