import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { resolveFocusRingStyle } from "@/src/modes/safety";
import { useModeTokens } from "@/src/modes/useModeTokens";

export function OverviewQuietToggle({
  hideNumbers,
  isDark,
  onPress,
}: {
  hideNumbers: boolean;
  isDark: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const toggleLabel = hideNumbers
    ? t("Overview.SHOW_NUMBERS")
    : t("Overview.HIDE_NUMBERS");
  return (
    <View className="flex-row items-center justify-end px-3 pt-2">
      <Pressable
        testID="overview-quiet-toggle"
        accessibilityRole="button"
        accessibilityLabel={toggleLabel}
        accessibilityState={{ selected: hideNumbers }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        onPress={onPress}
        className="flex-row items-center gap-1 rounded-lg active:opacity-70"
        style={{
          minHeight: Math.max(36, tokens.targetSize),
          paddingHorizontal: tokens.spacing.sm,
          paddingVertical: tokens.spacing.xs,
          ...resolveFocusRingStyle(tokens),
        }}
      >
        <Ionicons
          name={hideNumbers ? "eye-off-outline" : "eye-outline"}
          size={15}
          color={isDark ? "#9CA3AF" : "#64748B"}
        />
        <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
          {toggleLabel}
        </Text>
      </Pressable>
    </View>
  );
}

export function OverviewMedicalNotice() {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  if (!tokens.showMedicalDisclaimer) return null;
  const textAlign = tokens.isRTL ? "right" : "left";
  return (
    <View
      testID="overview-medical-disclaimer"
      className="border-t border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/40"
    >
      <Text
        style={{
          textAlign,
          fontSize: Math.max(12, Math.round(12 * tokens.fontScale)),
        }}
        className="font-medium text-amber-800 dark:text-amber-200"
      >
        {t("modes.disclaimerShort")}
      </Text>
    </View>
  );
}
