import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { CameraWebRoiPicker } from "./CameraWebRoiPicker";
import type { RoiPreset } from "./webCameraMedia";

export function CameraWebCapturePanel({
  nutritionLabelMode,
  roiPreset,
  onSelectRoi,
  isCapturing,
  videoReady,
  onCapture,
}: {
  nutritionLabelMode: boolean;
  roiPreset: RoiPreset;
  onSelectRoi: (preset: RoiPreset) => void;
  isCapturing: boolean;
  videoReady: boolean;
  onCapture: () => void;
}) {
  const { t } = useTranslation();
  const disabled = !videoReady || isCapturing;
  return (
    <View className="absolute bottom-0 left-0 right-0 z-20 items-center gap-3 bg-black/45 px-4 pb-5 pt-4">
      {nutritionLabelMode ? (
        <CameraWebRoiPicker roiPreset={roiPreset} onSelect={onSelectRoi} />
      ) : null}
      <Pressable
        testID="camera-capture-button"
        accessibilityRole="button"
        accessibilityLabel={
          isCapturing ? t("camera.capturing") : t("camera.takePicture")
        }
        onPress={onCapture}
        disabled={disabled}
        style={{ opacity: disabled ? 0.5 : 1 }}
        className="h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-lime-400"
      >
        <Ionicons name="camera" size={26} color="#000000" />
      </Pressable>
      <Text className="text-xs font-semibold text-white">
        {isCapturing ? t("camera.capturing") : t("camera.takePicture")}
      </Text>
    </View>
  );
}
