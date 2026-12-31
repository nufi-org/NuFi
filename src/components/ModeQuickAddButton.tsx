import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { resolveFocusRingStyle } from "@/src/modes/safety";

export function ModeQuickAddButton() {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  if (!tokens.quickAdd) return null;
  const textAlign = tokens.isRTL ? "right" : "left";
  return (
    <View testID="home-quick-add-wrap">
      <Pressable
        testID="home-quick-add-button"
        accessibilityRole="button"
        accessibilityLabel={t("modes.customizer.quickAddLabel")}
        accessibilityHint={t("modes.quickAdd.routeHint")}
        onPress={() =>
          router.push({
            pathname: "/(auth)/(tabs)/(home)/addMeal",
            params: { mealTime: "breakfast", quickAdd: "1" },
          } as Parameters<typeof router.push>[0])
        }
        style={{
          minHeight: Math.max(44, tokens.targetSize),
          paddingHorizontal: tokens.spacing.md,
          paddingVertical: tokens.spacing.sm,
          borderRadius: 12,
          direction: tokens.direction,
          ...resolveFocusRingStyle(tokens),
        }}
        className="items-center justify-center bg-emerald-600 active:opacity-80"
      >
        <Text
          style={{
            color: "#FFFFFF",
            fontWeight: "700",
            textAlign,
            fontSize: Math.max(14, Math.round(15 * tokens.fontScale)),
          }}
        >
          {t("modes.customizer.quickAddLabel")}
        </Text>
      </Pressable>
    </View>
  );
}
