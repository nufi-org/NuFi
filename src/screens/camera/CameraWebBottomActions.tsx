import { useTranslation } from "react-i18next";
import { View } from "react-native";
import Button from "@/src/components/Button";

interface CameraWebBottomActionsProps {
  photo?: string;
  status: "requesting" | "ready" | "denied" | "unavailable" | "error";
  onContinue: () => void;
  onRetake: () => void;
  onChoosePhoto: () => void;
}

export function CameraWebBottomActions(props: CameraWebBottomActionsProps) {
  const { t } = useTranslation();
  if (props.photo) {
    return (
      <View className="w-full gap-2 border-t border-gray-800 bg-gray-950 p-4">
        <Button
          label={t("nutritionLabelLab.continuePreview")}
          onPress={props.onContinue}
        />
        <View className="w-full flex-row gap-2">
          <View className="min-w-0 flex-1">
            <Button label={t("camera.retake")} onPress={props.onRetake} />
          </View>
          <View className="min-w-0 flex-1">
            <Button
              label={t("nutritionLabelLab.chooseAnotherImage")}
              onPress={props.onChoosePhoto}
            />
          </View>
        </View>
      </View>
    );
  }
  if (props.status === "ready" || props.status === "requesting") return null;
  return (
    <View className="w-full gap-2 border-t border-gray-800 bg-gray-950 p-4">
      <Button
        label={t("nutritionLabelLab.chooseImage")}
        onPress={props.onChoosePhoto}
      />
    </View>
  );
}
