import { translateText } from "@/src/i18n";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";

const getCameraStatusMessage = (hasPermission: boolean): string =>
  hasPermission
    ? translateText("Camera not available")
    : translateText("Camera permission is required");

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
}: {
  hasPermission: boolean;
}) => (
  <View className="flex-1 items-center justify-center bg-gray-900">
    <Text className="text-white">{getCameraStatusMessage(hasPermission)}</Text>
  </View>
);

export const CameraViewfinderOverlay = ({
  nutritionLabelMode = false,
}: {
  nutritionLabelMode?: boolean;
}) => (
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
      <Text className="absolute top-[72%] rounded-full bg-black/70 px-3 py-2 text-center text-xs text-white">
        {translateText("nutritionLabelLab.framePrompt")}
      </Text>
    ) : null}
  </View>
);

export const CameraCaptureButton = ({
  disabled,
  isCapturing,
  onPress,
}: {
  disabled: boolean;
  isCapturing: boolean;
  onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    className={`absolute bottom-20 z-20 mb-10 items-center justify-center rounded-2xl bg-lime-400 p-4 dark:bg-lime-500 ${
      isCapturing ? "opacity-60" : ""
    }`}
  >
    <Ionicons name="camera" size={24} color="black" />
    <Text className="text-black dark:text-white">
      {translateText("Take Picture")}
    </Text>
  </Pressable>
);

export const CameraRoiPresetControl = ({
  preset,
  onPresetChange,
  label,
}: {
  preset: "full" | "label" | "tight";
  onPresetChange: (preset: "full" | "label" | "tight") => void;
  label: string;
}) => (
  <View
    testID="camera-roi-preset-control"
    className="absolute bottom-36 z-30 w-[80%] flex-row justify-center gap-2"
  >
    {(["full", "label", "tight"] as const).map((option) => (
      <Pressable
        key={option}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${option}`}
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
          {option}
        </Text>
      </Pressable>
    ))}
  </View>
);
