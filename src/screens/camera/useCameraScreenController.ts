import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import {
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
} from "react-native-vision-camera";
import type { CameraRef } from "react-native-vision-camera";
import { DEFAULT_NORMALIZED_ROI, normalizeRoiSelection } from "@/src/utils/nutritionLabel/capture";

const normalizePhotoUri = (filePath: string): string =>
  /^[a-z][a-z0-9+.-]*:\/\//i.test(filePath) ? filePath : `file://${filePath}`;

type PhotoCaptureRunner = ReturnType<typeof usePhotoOutput>;

const executePhotoCapture = async (params: {
  photoOutput: PhotoCaptureRunner;
  isMountedRef: { current: boolean };
  sessionId: string | undefined;
  normalizedRoi: string | undefined;
  errorTitle: string;
  errorMessage: string;
}) => {
  const { photoOutput, isMountedRef, sessionId, normalizedRoi } = params;
  try {
    const photo = await photoOutput.capturePhotoToFile({ flashMode: "off" }, {});
    if (!isMountedRef.current) return;
    router.replace({
      pathname: "/photoUpload",
      params: {
        photo: normalizePhotoUri(photo.filePath),
        ...(sessionId ? { sessionId } : {}),
        ...(normalizedRoi ? { normalizedRoi } : {}),
      },
    });
  } catch {
    if (!isMountedRef.current) return;
    Alert.alert(params.errorTitle, params.errorMessage);
  }
};

export function useCameraPermissionFlow() {
  const isMountedRef = useRef(true);
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const [isRequestingPermission, setIsRequestingPermission] = useState(
    !hasPermission,
  );
  const isCameraReady = hasPermission && Boolean(device);

  const requestCameraPermission = useCallback(async () => {
    setIsRequestingPermission(true);
    try {
      await requestPermission();
    } finally {
      if (isMountedRef.current) {
        setIsRequestingPermission(false);
      }
    }
  }, [requestPermission]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (hasPermission) return;
    let active = true;
    void requestPermission().finally(() => {
      if (active && isMountedRef.current) {
        setIsRequestingPermission(false);
      }
    });
    return () => {
      active = false;
    };
  }, [hasPermission, requestPermission]);

  return {
    device,
    hasPermission,
    isRequestingPermission,
    isCameraReady,
    requestCameraPermission,
    isMountedRef,
  };
}

export function useCameraCaptureFlow(params: {
  sessionId: string | undefined;
  cameraRef: React.RefObject<CameraRef | null>;
  device: ReturnType<typeof useCameraDevice>;
  isMountedRef: { current: boolean };
  normalizedRoiJson: string;
  errorTitle: string;
  errorMessage: string;
}) {
  const {
    sessionId,
    cameraRef,
    device,
    isMountedRef,
    normalizedRoiJson,
    errorTitle,
    errorMessage,
  } = params;
  const isCapturingRef = useRef(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const photoOutput = usePhotoOutput({ containerFormat: "jpeg" });

  const handleTakePicture = useCallback(async () => {
    if (isCapturingRef.current) return;
    if (!cameraRef.current || !device) {
      Alert.alert(errorTitle, errorMessage);
      return;
    }
    isCapturingRef.current = true;
    setIsCapturing(true);
    try {
      await executePhotoCapture({
        photoOutput,
        isMountedRef,
        sessionId,
        normalizedRoi: normalizedRoiJson,
        errorTitle,
        errorMessage,
      });
    } finally {
      isCapturingRef.current = false;
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [
    cameraRef,
    device,
    errorMessage,
    errorTitle,
    isMountedRef,
    normalizedRoiJson,
    photoOutput,
    sessionId,
  ]);

  const handleCapturePress = useCallback(() => {
    void handleTakePicture();
  }, [handleTakePicture]);
  return { photoOutput, isCapturing, handleCapturePress };
}

export function useCameraRoiPreset() {
  const [roiPreset, setRoiPreset] = useState<"full" | "label" | "tight">("label");
  const normalizedRoi = getNormalizedRoi(roiPreset);
  const normalizedRoiJson = JSON.stringify(normalizedRoi);
  return { roiPreset, setRoiPreset, normalizedRoiJson };
}

function getNormalizedRoi(
  preset: "full" | "label" | "tight",
): { x: number; y: number; width: number; height: number } {
  if (preset === "full") return { x: 0, y: 0, width: 1, height: 1 };
  if (preset === "tight") return { x: 0.2, y: 0.18, width: 0.6, height: 0.64 };
  return normalizeRoiSelection(DEFAULT_NORMALIZED_ROI);
}
