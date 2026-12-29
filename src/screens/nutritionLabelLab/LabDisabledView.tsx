import Button from "@/src/components/Button";
import { Text, View } from "react-native";
import type { LabTranslate } from "./labHelpers";

export const LabDisabledView = ({
  t,
  onBack,
}: {
  t: LabTranslate;
  onBack: () => void;
}) => (
  <View className="flex-1 items-center justify-center p-6">
    <Text className="mb-4 text-center">{t("nutritionLabelLab.disabled")}</Text>
    <Button label={t("General.BACK")} onPress={onBack} />
  </View>
);
