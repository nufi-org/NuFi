import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { I18nManager, Pressable, Text, View } from "react-native";

export type ProfileSectionProps = {
  leftIcon?: keyof typeof Ionicons.glyphMap;
  text: string | undefined;
  subtitle?: string;
  badge?: string;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightComponent?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export const ProfileSection = ({
  leftIcon,
  text,
  subtitle,
  badge,
  rightIcon,
  rightComponent,
  onPress,
  disabled = false,
  testID,
  accessibilityLabel,
  accessibilityHint,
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
        <View className="flex-1">
          <Text
            style={{ textAlign: isRTL ? "right" : "left" }}
            className="text-md dark:text-white"
          >
            {text}
          </Text>
          {subtitle ? (
            <Text
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="mt-0.5 text-xs text-gray-500 dark:text-gray-400"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {badge ? (
        <View className="mx-2 rounded-full bg-emerald-100 px-2.5 py-1 dark:bg-emerald-950/60">
          <Text className="text-[11px] font-medium text-emerald-800 dark:text-emerald-200">
            {badge}
          </Text>
        </View>
      ) : null}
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
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? text}
        accessibilityHint={accessibilityHint}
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
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? text}
      accessibilityHint={accessibilityHint}
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="flex flex-row items-center justify-between py-1"
    >
      {content}
    </View>
  );
};
