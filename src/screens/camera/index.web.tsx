import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { CameraWebBottomActions } from "./CameraWebBottomActions";
import { CameraWebStage } from "./CameraWebStage";
import { useWebCameraController } from "./useWebCameraController";
import { getNormalizedRoi, type RoiPreset } from "./webCameraMedia";

export default function CameraWeb() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const nutritionLabelMode = getFeatureFlag("nutritionLabelLabEnabled");
  const [roiPreset, setRoiPreset] = useState<RoiPreset>("label");
  const normalizedRoi = getNormalizedRoi(roiPreset);
  const controller = useWebCameraController({
    sessionId,
    normalizedRoi,
    captureFailedMessage: t("camera.captureFailedMessage"),
  });
  const statusMessage =
    controller.status === "denied"
      ? t("camera.permissionDenied")
      : controller.status === "unavailable"
        ? t("camera.permissionUnavailable")
        : controller.status === "error"
          ? t("camera.openFailed")
          : undefined;
  return (
    <View style={{ direction: isRTL ? "rtl" : "ltr" }} className="flex-1 bg-black">
      <CameraWebStage
        photo={controller.photo}
        status={controller.status}
        videoReady={controller.videoReady}
        captureError={controller.captureError}
        isCapturing={controller.isCapturing}
        nutritionLabelMode={nutritionLabelMode}
        isRTL={isRTL}
        roiPreset={roiPreset}
        normalizedRoi={normalizedRoi}
        assignVideoElement={controller.bindVideoElement}
        statusMessage={statusMessage}
        onSelectRoi={setRoiPreset}
        onRequestCamera={controller.requestCamera}
        onVideoReady={() => controller.setVideoReady(true)}
        onCapture={() => void controller.takePhoto()}
        onBack={controller.navigateBack}
      />
      <CameraWebBottomActions
        photo={controller.photo}
        status={controller.status}
        onContinue={controller.continueToPreview}
        onRetake={controller.retake}
        onChoosePhoto={controller.choosePhoto}
      />
    </View>
  );
}
