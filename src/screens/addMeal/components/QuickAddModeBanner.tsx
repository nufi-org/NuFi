import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";

export function QuickAddModeBanner({ visible }: { visible: boolean }) {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  if (!visible) return null;
  const textAlign = tokens.isRTL ? "right" : "left";
  return (
    <View
      testID="add-meal-quick-add-banner"
      style={{
        direction: tokens.direction,
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.sm,
        gap: tokens.spacing.xs,
      }}
      className="border-b border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
    >
      <Text
        style={{
          color: tokens.isDark ? "#A7F3D0" : "#065F46",
          fontWeight: "700",
          textAlign,
          fontSize: Math.max(13, Math.round(14 * tokens.fontScale)),
        }}
      >
        {t("modes.quickAdd.banner")}
      </Text>
      <Text
        style={{
          color: tokens.isDark ? "#6EE7B7" : "#047857",
          textAlign,
          fontSize: Math.max(11, Math.round(12 * tokens.fontScale)),
        }}
      >
        {t("modes.quickAdd.routeHint")}
      </Text>
    </View>
  );
}
