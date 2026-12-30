import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
} from "react-native";
import Svg, { Rect } from "react-native-svg";

export const CameraBackButton = ({
  isRTL,
  backLabel,
  onPress,
}: {
  isRTL: boolean;
  backLabel: string;
  onPress: () => void;
}) => (
  <Pressable
    testID="camera-back-button"
    accessibilityRole="button"
    accessibilityLabel={backLabel}
    onPress={onPress}
    className="absolute top-12 left-4 z-30 flex-row items-center gap-1 rounded-full bg-black/60 px-3 py-2"
  >
    <Ionicons
      name={isRTL ? "arrow-forward" : "arrow-back"}
      size={20}
      color="#ffffff"
    />
    <Text className="text-xs font-semibold text-white">{backLabel}</Text>
  </Pressable>
);

export const CameraPermissionFallback = ({
  hasPermission,
  message,
  requesting = false,
  onRequestPermission,
}: {
  hasPermission: boolean;
  message?: string;
  requesting?: boolean;
  onRequestPermission?: () => void;
}) => {
  const { t } = useTranslation();
  const statusMessage =
    message ??
    (hasPermission ? t("camera.notAvailable") : t("camera.permissionRequired"));
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-gray-900 px-6">
      {requesting ? (
        <ActivityIndicator size="large" color="#a3e635" />
      ) : (
        <Ionicons name="camera-outline" size={44} color="#9CA3AF" />
      )}
      <Text className="text-center text-white">
        {requesting ? t("camera.requestingPermission") : statusMessage}
      </Text>
      {!requesting && onRequestPermission && !hasPermission ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRequestPermission}
          className="rounded-xl bg-lime-400 px-4 py-2.5"
        >
          <Text className="text-sm font-semibold text-black">
            {t("camera.requestPermission")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const CameraViewfinderOverlay = ({
  nutritionLabelMode = false,
}: {
  nutritionLabelMode?: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <View
      pointerEvents="none"
      className="absolute z-10 h-full w-full items-center justify-center"
    >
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
        {nutritionLabelMode ? (
          <Rect
            x="22"
            y="18"
            width="76"
            height="72"
            fill="transparent"
            strokeWidth={2}
            stroke="#a3e635"
            strokeDasharray="4 3"
            rx={4}
          />
        ) : null}
      </Svg>
      {nutritionLabelMode ? (
        <Text className="absolute top-[72%] max-w-[90%] rounded-full bg-black/70 px-3 py-2 text-center text-xs text-white">
          {t("nutritionLabelLab.framePrompt")}
        </Text>
      ) : null}
    </View>
  );
};

export const CameraCaptureButton = ({
  disabled,
  isCapturing,
  onPress,
}: {
  disabled: boolean;
  isCapturing: boolean;
  onPress: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        isCapturing ? t("camera.capturing") : t("camera.takePicture")
      }
      onPress={onPress}
      disabled={disabled}
      className={`absolute bottom-20 z-20 mb-10 items-center justify-center rounded-2xl bg-lime-400 p-4 dark:bg-lime-500 ${
        isCapturing ? "opacity-60" : ""
      }`}
    >
      <Ionicons name="camera" size={24} color="black" />
      <Text className="text-black dark:text-white">
        {isCapturing ? t("camera.capturing") : t("camera.takePicture")}
      </Text>
    </Pressable>
  );
};

export const CameraRoiPresetControl = ({
  preset,
  onPresetChange,
  label,
}: {
  preset: "full" | "label" | "tight";
  onPresetChange: (preset: "full" | "label" | "tight") => void;
  label: string;
}) => {
  const { t } = useTranslation();
  return (
    <View
      testID="camera-roi-preset-control"
      className="absolute bottom-36 z-30 w-[80%] flex-row justify-center gap-2"
    >
      {(["full", "label", "tight"] as const).map((option) => {
        const optionLabel = t(`nutritionLabelLab.roi.${option}`);
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${optionLabel}`}
            onPress={() => onPresetChange(option)}
            className={`rounded-full px-3 py-2 ${
              preset === option ? "bg-lime-400" : "bg-black/70"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                preset === option ? "text-black" : "text-white"
              }`}
            >
              {optionLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};
