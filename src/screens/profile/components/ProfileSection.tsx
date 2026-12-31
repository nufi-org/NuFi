import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { I18nManager, Pressable, Text, View } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { ModeTokens } from "@/src/modes/types";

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
  tokens,
}: {
  leftIcon?: keyof typeof Ionicons.glyphMap;
  text: string | undefined;
  subtitle?: string;
  badge?: string;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightComponent?: ReactNode;
  iconColor: string;
  isRTL: boolean;
  tokens: ModeTokens;
}) {
  const textAlign = isRTL ? "right" : "left";
  const iconSize = Math.round(20 * tokens.surfaces.navigation.iconScale);
  const titleSize = Math.round(16 * tokens.fontScale);
  const subtitleSize = Math.round(12 * tokens.fontScale);
  return (
    <>
      <View
        className="flex flex-1 flex-row items-center"
        style={{ gap: tokens.spacing.md }}
      >
        {leftIcon ? (
          <Ionicons name={leftIcon} size={iconSize} color={iconColor} />
        ) : null}
        <View className="flex-1">
          <Text
            style={{ textAlign, fontSize: titleSize }}
            className="dark:text-white"
          >
            {text}
          </Text>
          {subtitle ? (
            <Text
              style={{
                textAlign,
                fontSize: subtitleSize,
                lineHeight: Math.round(subtitleSize * tokens.lineHeightScale),
              }}
              className="mt-0.5 text-gray-500 dark:text-gray-400"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {badge ? (
        <View
          className="rounded-full bg-emerald-100 px-2.5 py-1 dark:bg-emerald-950/60"
          style={{ marginHorizontal: tokens.spacing.sm }}
        >
          <Text style={{ fontSize: Math.max(11, Math.round(11 * tokens.fontScale)) }} className="font-medium text-emerald-800 dark:text-emerald-200">
            {badge}
          </Text>
        </View>
      ) : null}
      {rightIcon ? (
        <Ionicons name={rightIcon} size={iconSize} color={iconColor} />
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
  const tokens = useModeTokens();
  const directionStyle = resolveProfileDirection(isRTL);
  const rowMinHeight = Math.max(44, tokens.surfaces.navigation.itemMinHeight);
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
      tokens={tokens}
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
        style={{ ...directionStyle, minHeight: rowMinHeight }}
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
      style={{ ...directionStyle, minHeight: rowMinHeight }}
      className="flex flex-row items-center justify-between py-1"
    >
      {content}
    </View>
  );
};
