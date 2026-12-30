import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

export function CameraWebBackButton({
  isRTL,
  onPress,
}: {
  isRTL: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="camera-back-button"
      accessibilityRole="button"
      accessibilityLabel={t("General.BACK")}
      onPress={onPress}
      className="absolute left-4 top-4 z-30 flex-row items-center gap-1 rounded-full bg-black/60 px-3 py-2"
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
  );
}

export function CameraWebErrorBanner({ message }: { message: string }) {
  return (
    <View className="absolute left-4 right-4 top-16 z-30 rounded-xl bg-red-950/90 px-3 py-2">
      <Text className="text-center text-xs font-semibold text-red-100">
        {message}
      </Text>
    </View>
  );
}

export function CameraWebLoadingOverlay() {
  return (
    <View
      pointerEvents="none"
      className="absolute inset-0 z-20 items-center justify-center"
    >
      <ActivityIndicator size="large" color="#a3e635" />
    </View>
  );
}

export function CameraWebRoiOverlay({
  roi,
}: {
  roi: { x: number; y: number; width: number; height: number };
}) {
  return (
    <View pointerEvents="none" className="absolute inset-0 z-10">
      <View
        style={{
          position: "absolute",
          left: `${roi.x * 100}%`,
          top: `${roi.y * 100}%`,
          width: `${roi.width * 100}%`,
          height: `${roi.height * 100}%`,
        }}
        className="rounded-lg border-2 border-dashed border-lime-400"
      />
    </View>
  );
}
