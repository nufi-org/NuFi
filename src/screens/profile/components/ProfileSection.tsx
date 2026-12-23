import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { I18nManager, Pressable, Text, View } from "react-native";

export type ProfileSectionProps = {
  leftIcon?: keyof typeof Ionicons.glyphMap;
  text: string | undefined;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightComponent?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
};

export const ProfileSection = ({
  leftIcon,
  text,
  rightIcon,
  rightComponent,
  onPress,
  disabled = false,
  testID,
}: ProfileSectionProps) => {
  const { colorScheme } = useColorScheme();
  const { i18n } = useTranslation();
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;
  const iconColor = colorScheme === "dark" ? "white" : "black";

  const content = (
    <>
      <View className="flex flex-1 flex-row items-center gap-4">
        {leftIcon ? (
          <Ionicons name={leftIcon} size={20} color={iconColor} />
        ) : null}
        <Text
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="text-md flex-1 dark:text-white"
        >
          {text}
        </Text>
      </View>
      {rightIcon ? (
        <Ionicons name={rightIcon} size={20} color={iconColor} />
      ) : null}
      {rightComponent ? <View>{rightComponent}</View> : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={disabled ? undefined : onPress}
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className={`flex flex-row items-center justify-between py-1 ${
          disabled ? "opacity-50" : "active:opacity-80"
        }`}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View
      testID={testID}
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="flex flex-row items-center justify-between py-1"
    >
      {content}
    </View>
  );
};
