import { translateText } from "@/src/i18n";
import { Ionicons } from "@expo/vector-icons";
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
} from "react-native-vision-camera";
import type { CameraRef } from "react-native-vision-camera";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";

const CameraScreen = () => {
  const cameraRef = useRef<CameraRef>(null);
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const photoOutput = usePhotoOutput({ containerFormat: "jpeg" });

  useEffect(() => {
    if (!hasPermission) {
      void requestPermission();
    }
  }, [hasPermission, requestPermission]);

  const handleTakePicture = async () => {
    if (!cameraRef.current || !device) {
      Alert.alert("Camera unavailable", "The camera is not ready yet.");
      return;
    }

    try {
      const photo = await photoOutput.capturePhotoToFile(
        { flashMode: "off" },
        {},
      );
      router.replace({
        pathname: "/photoUpload",
        params: { photo: photo.filePath },
      });
    } catch (error) {
      Alert.alert(
        "Unable to take photo",
        error instanceof Error ? error.message : "Please try again.",
      );
    }
  };

  return (
    <View className="flex-1">
      {hasPermission && device ? (
        <Camera
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive
          outputs={[photoOutput]}
        />
      ) : (
        <View className="flex-1 items-center justify-center bg-gray-900">
          <Text className="text-white">
            {hasPermission
              ? translateText("Camera not available")
              : translateText("Camera permission is required")}
          </Text>
        </View>
      )}
      <View className="absolute z-10 h-full w-full items-center justify-center">
        <Svg height="100%" width="100%" viewBox="0 0 120 120">
          <Rect
            x="10"
            y="0"
            width="100"
            height="100"
            fill="transparent"
            strokeWidth={1}
            stroke="#ffffff50"
            rx={10}
          />
        </Svg>
      </View>
      <Pressable
        onPress={handleTakePicture}
        disabled={!hasPermission || !device}
        className="absolute bottom-20 z-20 mb-10 items-center justify-center rounded-2xl bg-lime-400 p-4 dark:bg-lime-500"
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
