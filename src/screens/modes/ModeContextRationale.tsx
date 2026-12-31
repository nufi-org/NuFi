import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import type { ModeTokens } from "@/src/modes/types";
import { getModePalette } from "./modeTheme";

export function ModeContextRationale({
  tokens,
  textAlign,
}: {
  tokens: ModeTokens;
  textAlign: "left" | "right";
}) {
  const { t } = useTranslation();
  const palette = getModePalette(tokens.isDark);
  return (
    <View
      testID="modes-context-rationale"
      style={{
        backgroundColor: palette.card,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 12,
        padding: tokens.spacing.md,
        gap: tokens.spacing.xs,
      }}
    >
      <Text
        style={{ color: palette.text, fontWeight: "700", textAlign }}
        accessibilityRole="header"
      >
        {t("modes.context.title")}
      </Text>
      <Text style={{ color: palette.muted, textAlign, fontSize: 12 }}>
        {t("modes.context.anchorsNote")}
      </Text>
      <Text
        testID="modes-context-rationale-text"
        style={{ color: palette.text, textAlign, fontSize: 12 }}
      >
        {t("modes.context.rationaleLine", {
          label: t("modes.context.rationaleLabel"),
          rationale: t(tokens.context.rationaleKey),
        })}
      </Text>
      <Text
        testID="modes-context-order"
        style={{ color: palette.muted, textAlign, fontSize: 11 }}
      >
        {t("modes.context.orderSummary", {
          sections: tokens.context.sectionOrder.join(" > "),
          actions: tokens.context.actionPriority.join(" > "),
        })}
      </Text>
    </View>
  );
}
