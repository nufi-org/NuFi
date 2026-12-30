import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { Pressable, type ColorValue } from "react-native";
import { useTranslation } from "react-i18next";

export interface StackHeaderBackButtonProps {
  tintColor?: ColorValue;
  canGoBack?: boolean;
  onPress?: () => void;
  preferCustomOnPress?: boolean;
}

function resolveHeaderColor(
  tintColor: ColorValue | undefined,
  colorScheme: string | undefined,
): string {
  if (typeof tintColor === "string") return tintColor;
  return colorScheme === "dark" ? "#ffffff" : "#000000";
}

function createBackPressHandler(params: {
  preferCustomOnPress: boolean;
  onPress?: () => void;
}) {
  const { preferCustomOnPress, onPress } = params;
  return () => {
    if (preferCustomOnPress && onPress) {
      onPress();
      return;
    }
    const canGoBack = typeof router.canGoBack === "function" ? router.canGoBack() : true;
    if (canGoBack) {
      router.back();
      return;
    }
    if (onPress) onPress();
    else router.back();
  };
}

const StackHeaderBackButton = ({
  tintColor,
  canGoBack = true,
  onPress,
  preferCustomOnPress = false,
}: StackHeaderBackButtonProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();

  if (!canGoBack) return null;

  const isRTL = i18n.dir() === "rtl";
  const color = resolveHeaderColor(tintColor, colorScheme);
  const handlePress = createBackPressHandler({ preferCustomOnPress, onPress });

  return (
    <Pressable
      testID="stack-header-back-button"
      accessibilityRole="button"
      accessibilityLabel={t("General.BACK")}
      hitSlop={8}
      onPress={handlePress}
      className="flex-row items-center justify-center p-1.5"
    >
      <Ionicons
        name={isRTL ? "arrow-forward" : "arrow-back"}
        size={22}
        color={color}
      />
    </Pressable>
  );
};

export default StackHeaderBackButton;
