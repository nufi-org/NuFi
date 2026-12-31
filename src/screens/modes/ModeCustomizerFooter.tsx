import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { ModeDiffEntry, ModeTokenOverrides, ModeTokens } from "@/src/modes/types";
import { hasOverrideKeys } from "@/src/modes/validation";
import { ModeDiffPreview } from "./ModeDiffPreview";
import { getModePalette } from "./modeTheme";

export function ModeCustomizerFooter({
  tokens,
  diff,
  canApply,
  savedOverride,
  override,
  onApply,
  onReset,
}: {
  tokens: ModeTokens;
  diff: ModeDiffEntry[];
  canApply: boolean;
  savedOverride: ModeTokenOverrides;
  override: ModeTokenOverrides;
  onApply: (override: ModeTokenOverrides) => void;
  onReset: () => void;
}) {
  const { t } = useTranslation();
  const palette = getModePalette(tokens.isDark);
  const textAlign = tokens.isRTL ? "right" : "left";
  const size = Math.max(44, tokens.targetSize);
  const canReset = hasOverrideKeys(savedOverride);
  return (
    <>
      <ModeDiffPreview
        entries={diff}
        isDark={tokens.isDark}
        isRTL={tokens.isRTL}
        testID="modes-draft-diff"
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Pressable
          testID="modes-apply-button"
          accessible
          accessibilityRole="button"
          accessibilityLabel={t("modes.actions.applyOverrides")}
          accessibilityState={{ disabled: !canApply }}
          disabled={!canApply}
          onPress={() => onApply(override)}
          style={{
            minHeight: size,
            paddingHorizontal: 18,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: canApply ? palette.accent : palette.border,
            opacity: canApply ? 1 : 0.6,
          }}
        >
          <Text style={{ color: palette.accentText, fontWeight: "700" }}>
            {t("modes.actions.applyOverrides")}
          </Text>
        </Pressable>
        <Pressable
          testID="modes-reset-customizer"
          accessible
          accessibilityRole="button"
          accessibilityLabel={t("modes.actions.resetMode")}
          accessibilityState={{ disabled: !canReset }}
          disabled={!canReset}
          onPress={onReset}
          style={{
            minHeight: size,
            paddingHorizontal: 18,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.card,
            opacity: canReset ? 1 : 0.5,
          }}
        >
          <Text style={{ color: palette.text, fontWeight: "600" }}>
            {t("modes.actions.resetMode")}
          </Text>
        </Pressable>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={{ color: palette.text, fontWeight: "600", textAlign }}>
          {t("modes.customizer.surfacesTitle")}
        </Text>
        <Text style={{ color: palette.muted, fontSize: 12, textAlign }}>
          {t("modes.customizer.surfacesSummary")}
        </Text>
        <Text style={{ color: palette.muted, fontSize: 12, textAlign }}>
          {[
            t("modes.surfaces.navigation"),
            t("modes.surfaces.search"),
            t("modes.surfaces.contentList"),
            t("modes.surfaces.itemCard"),
            t("modes.surfaces.modal"),
            t("modes.surfaces.shellWidgets"),
          ].join(" · ")}
        </Text>
      </View>
    </>
  );
}
