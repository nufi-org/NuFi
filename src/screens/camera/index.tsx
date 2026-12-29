import { router, useLocalSearchParams } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Camera } from "react-native-vision-camera";
import type { CameraRef } from "react-native-vision-camera";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import {
  CameraBackButton,
  CameraCaptureButton,
  CameraPermissionFallback,
  CameraViewfinderOverlay,
  CameraRoiPresetControl,
} from "./CameraOverlays";
import {
  useCameraCaptureFlow,
  useCameraPermissionFlow,
  useCameraRoiPreset,
} from "./useCameraScreenController";

const navigateCameraBack = () => {
  const canGoBack =
    typeof router.canGoBack === "function" ? router.canGoBack() : true;
  if (canGoBack) {
    router.back();
    return;
  }
  router.replace("/(auth)/(tabs)/(foods)");
};

const CameraScreen = () => {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const nutritionLabelMode = getFeatureFlag("nutritionLabelLabEnabled");
  const cameraRef = useRef<CameraRef>(null);
  const permissionFlow = useCameraPermissionFlow();
  const roiFlow = useCameraRoiPreset();
  const captureFlow = useCameraCaptureFlow({
    sessionId,
    cameraRef,
    device: permissionFlow.device,
    isMountedRef: permissionFlow.isMountedRef,
    normalizedRoiJson: roiFlow.normalizedRoiJson,
    errorTitle: t("camera.captureFailedTitle"),
    errorMessage: t("camera.captureFailedFallback"),
  });

  return (
    <View className="flex-1">
      <CameraBackButton
        isRTL={isRTL}
        backLabel={t("General.BACK")}
        onPress={navigateCameraBack}
      />
      {permissionFlow.isCameraReady && permissionFlow.device ? (
        <Camera
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          device={permissionFlow.device}
          isActive
          outputs={[captureFlow.photoOutput]}
        />
      ) : (
        <CameraPermissionFallback
          hasPermission={permissionFlow.hasPermission}
          requesting={
            !permissionFlow.hasPermission &&
            permissionFlow.isRequestingPermission
          }
          onRequestPermission={() =>
            void permissionFlow.requestCameraPermission()
          }
        />
      )}
      <CameraViewfinderOverlay nutritionLabelMode={nutritionLabelMode} />
      {nutritionLabelMode ? (
        <CameraRoiPresetControl
          preset={roiFlow.roiPreset}
          onPresetChange={roiFlow.setRoiPreset}
          label={t("nutritionLabelLab.roiPreset")}
        />
      ) : null}
      <CameraCaptureButton
        disabled={!permissionFlow.isCameraReady || captureFlow.isCapturing}
        isCapturing={captureFlow.isCapturing}
        onPress={captureFlow.handleCapturePress}
      />
    </View>
  );
};

export default CameraScreen;
