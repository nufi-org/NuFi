import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
} from "react-native-vision-camera";
import type { CameraRef } from "react-native-vision-camera";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import {
  CameraBackButton,
  CameraCaptureButton,
  CameraPermissionFallback,
  CameraViewfinderOverlay,
  CameraRoiPresetControl,
} from "./CameraOverlays";
import { DEFAULT_NORMALIZED_ROI, normalizeRoiSelection } from "@/src/utils/nutritionLabel/capture";

const navigateCameraBack = () => {
  const canGoBack =
    typeof router.canGoBack === "function" ? router.canGoBack() : true;
  if (canGoBack) {
    router.back();
    return;
  }
  router.replace("/(auth)/(tabs)/(foods)");
};

type PhotoCaptureRunner = ReturnType<typeof usePhotoOutput>;

const executePhotoCapture = async (
  photoOutput: PhotoCaptureRunner,
  isMountedRef: React.RefObject<boolean>,
  sessionId?: string,
  normalizedRoi?: string,
) => {
  try {
    const photo = await photoOutput.capturePhotoToFile(
      { flashMode: "off" },
      {},
    );
    if (!isMountedRef.current) return;
    router.replace({
      pathname: "/photoUpload",
      params: {
        photo: photo.filePath,
        ...(sessionId ? { sessionId } : {}),
        ...(normalizedRoi ? { normalizedRoi } : {}),
      },
    });
  } catch (error) {
    if (!isMountedRef.current) return;
    Alert.alert(
      "Unable to take photo",
      error instanceof Error ? error.message : "Please try again.",
    );
  }
};

const CameraScreen = () => {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const nutritionLabelMode = getFeatureFlag("nutritionLabelLabEnabled");
  const cameraRef = useRef<CameraRef>(null);
  const isMountedRef = useRef(true);
  const isCapturingRef = useRef(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [roiPreset, setRoiPreset] = useState<"full" | "label" | "tight">("label");
  const normalizedRoi = getNormalizedRoi(roiPreset);
  const normalizedRoiJson = JSON.stringify(normalizedRoi);

  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const photoOutput = usePhotoOutput({ containerFormat: "jpeg" });
  const isCameraReady = hasPermission && Boolean(device);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!hasPermission) {
      void requestPermission();
    }
  }, [hasPermission, requestPermission]);

  const handleTakePicture = useCallback(async () => {
    if (isCapturingRef.current) return;
    if (!cameraRef.current || !device) {
      Alert.alert("Camera unavailable", "The camera is not ready yet.");
      return;
    }

    isCapturingRef.current = true;
    setIsCapturing(true);
    try {
      await executePhotoCapture(photoOutput, isMountedRef, sessionId, normalizedRoiJson);
    } finally {
      isCapturingRef.current = false;
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [device, photoOutput, sessionId, normalizedRoiJson]);

  const handleCapturePress = useCallback(() => {
    void handleTakePicture();
  }, [handleTakePicture]);

  return (
    <View className="flex-1">
      <CameraBackButton
        isRTL={isRTL}
        backLabel={t("General.BACK")}
        onPress={navigateCameraBack}
      />

      {isCameraReady && device ? (
        <Camera
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive
          outputs={[photoOutput]}
        />
      ) : (
        <CameraPermissionFallback hasPermission={hasPermission} />
      )}

      <CameraViewfinderOverlay nutritionLabelMode={nutritionLabelMode} />
      {nutritionLabelMode ? (
        <CameraRoiPresetControl
          preset={roiPreset}
          onPresetChange={setRoiPreset}
          label={t("nutritionLabelLab.roiPreset")}
        />
      ) : null}

      <CameraCaptureButton
        disabled={!isCameraReady || isCapturing}
        isCapturing={isCapturing}
        onPress={handleCapturePress}
      />
    </View>
  );
};

export default CameraScreen;

const getNormalizedRoi = (
  preset: "full" | "label" | "tight",
): { x: number; y: number; width: number; height: number } => {
  if (preset === "full") return { x: 0, y: 0, width: 1, height: 1 };
  if (preset === "tight") return { x: 0.2, y: 0.18, width: 0.6, height: 0.64 };
  return normalizeRoiSelection(DEFAULT_NORMALIZED_ROI);
};
