import { translateText } from "@/src/i18n";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
} from "react-native-vision-camera";
import type { CameraRef } from "react-native-vision-camera";
import {
  CameraPermissionFallback,
  CameraViewfinderOverlay,
} from "./CameraOverlays";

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

  const handleBackPress = useCallback(() => {
    if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
      router.back();
      return;
    }
    router.replace("/(auth)/(tabs)/(foods)");
  }, []);

  const handleTakePicture = useCallback(async () => {
    if (isCapturingRef.current) {
      return;
    }
    if (!cameraRef.current || !device) {
      Alert.alert("Camera unavailable", "The camera is not ready yet.");
      return;
    }

    isCapturingRef.current = true;
    if (isMountedRef.current) {
      setIsCapturing(true);
    }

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
    } finally {
      isCapturingRef.current = false;
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [device, photoOutput]);

  return (
    <View className="flex-1">
      <Pressable
        testID="camera-back-button"
        accessibilityRole="button"
        accessibilityLabel={t("General.BACK")}
        onPress={handleBackPress}
        className="absolute top-12 left-4 z-30 flex-row items-center gap-1 rounded-full bg-black/60 px-3 py-2"
      >
        <Ionicons
          name={isRTL ? "arrow-forward" : "arrow-back"}
          size={20}
          color="#ffffff"
        />
        <Text className="text-xs font-semibold text-white">
          {t("General.BACK")}
        </Text>
      </Pressable>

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

      <Pressable
        onPress={() => {
          void handleTakePicture();
        }}
        disabled={!isCameraReady || isCapturing}
        className={`absolute bottom-20 z-20 mb-10 items-center justify-center rounded-2xl bg-lime-400 p-4 dark:bg-lime-500 ${
          isCapturing ? "opacity-60" : ""
        }`}
      >
        <Ionicons name="camera" size={24} color="black" />
        <Text className="text-black dark:text-white">
          {translateText("Take Picture")}
        </Text>
      </Pressable>
    </View>
  );
};

export default CameraScreen;
