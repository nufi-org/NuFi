import Ionicons from "@expo/vector-icons/Ionicons";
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

function useProfileSectionLayout() {
  const { colorScheme } = useColorScheme();
  const { i18n } = useTranslation();
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;
  const iconColor = colorScheme === "dark" ? "white" : "black";
  return { isRTL, iconColor };
}

function resolveProfileDirection(isRTL: boolean) {
  return { direction: isRTL ? ("rtl" as const) : ("ltr" as const) };
}

function resolveProfileAccessibilityLabel(
  accessibilityLabel: string | undefined,
  text: string | undefined,
): string | undefined {
  return accessibilityLabel ?? text;
}

function resolveProfileContainerClass(disabled: boolean): string {
  return disabled ? "opacity-50" : "active:opacity-80";
}

function ProfileSectionContent({
  leftIcon,
  text,
  subtitle,
  badge,
  rightIcon,
  rightComponent,
  iconColor,
  isRTL,
}: {
  leftIcon?: keyof typeof Ionicons.glyphMap;
  text: string | undefined;
  subtitle?: string;
  badge?: string;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightComponent?: ReactNode;
  iconColor: string;
  isRTL: boolean;
}) {
  const textAlign = isRTL ? "right" : "left";
  return (
    <>
      <View className="flex flex-1 flex-row items-center gap-4">
        {leftIcon ? (
          <Ionicons name={leftIcon} size={20} color={iconColor} />
        ) : null}
        <View className="flex-1">
          <Text style={{ textAlign }} className="text-md dark:text-white">
            {text}
          </Text>
          {subtitle ? (
            <Text
              style={{ textAlign }}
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
}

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
  const { isRTL, iconColor } = useProfileSectionLayout();
  const directionStyle = resolveProfileDirection(isRTL);
  const resolvedLabel = resolveProfileAccessibilityLabel(
    accessibilityLabel,
    text,
  );
  const content = (
    <ProfileSectionContent
      leftIcon={leftIcon}
      text={text}
      subtitle={subtitle}
      badge={badge}
      rightIcon={rightIcon}
      rightComponent={rightComponent}
      iconColor={iconColor}
      isRTL={isRTL}
    />
  );

  if (onPress) {
    return (
      <Pressable
        testID={testID}
        accessible
        accessibilityRole="button"
        accessibilityLabel={resolvedLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={disabled ? undefined : onPress}
        style={directionStyle}
        className={`flex flex-row items-center justify-between py-1 ${resolveProfileContainerClass(disabled)}`}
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
      accessibilityLabel={resolvedLabel}
      accessibilityHint={accessibilityHint}
      style={directionStyle}
      className="flex flex-row items-center justify-between py-1"
    >
      {content}
    </View>
  );
};
