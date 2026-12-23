import { translateText } from "@/src/i18n";
import { Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";

const getCameraStatusMessage = (hasPermission: boolean): string =>
  hasPermission
    ? translateText("Camera not available")
    : translateText("Camera permission is required");

export const CameraPermissionFallback = ({
  hasPermission,
}: {
  hasPermission: boolean;
}) => (
  <View className="flex-1 items-center justify-center bg-gray-900">
    <Text className="text-white">{getCameraStatusMessage(hasPermission)}</Text>
  </View>
);

export const CameraViewfinderOverlay = () => (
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
);
