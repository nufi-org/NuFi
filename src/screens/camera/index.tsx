import { router } from "expo-router";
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
import {
  CameraBackButton,
  CameraCaptureButton,
  CameraPermissionFallback,
  CameraViewfinderOverlay,
} from "./CameraOverlays";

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
) => {
  try {
    const photo = await photoOutput.capturePhotoToFile(
      { flashMode: "off" },
      {},
    );
    if (!isMountedRef.current) return;
    router.replace({
      pathname: "/photoUpload",
      params: { photo: photo.filePath },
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
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const cameraRef = useRef<CameraRef>(null);
  const isMountedRef = useRef(true);
  const isCapturingRef = useRef(false);
  const [isCapturing, setIsCapturing] = useState(false);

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
      await executePhotoCapture(photoOutput, isMountedRef);
    } finally {
      isCapturingRef.current = false;
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [device, photoOutput]);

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

      <CameraViewfinderOverlay />

      <CameraCaptureButton
        disabled={!isCameraReady || isCapturing}
        isCapturing={isCapturing}
        onPress={handleCapturePress}
      />
    </View>
  );
};

export default CameraScreen;
