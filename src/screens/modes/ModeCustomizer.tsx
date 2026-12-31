import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import type {
  BasePresetId,
  ModeTokenOverrides,
  ModeTokens,
  PersistedModesState,
} from "@/src/modes/types";
import { ModeCustomizerFooter } from "./ModeCustomizerFooter";
import {
  ModeCustomizerParameterRows,
  ModeCustomizerToggleRows,
} from "./ModeCustomizerRows";
import { getModePalette } from "./modeTheme";
import { useModeCustomizer } from "./useModeCustomizer";

export function ModeCustomizer({
  state,
  tokens,
  onApply,
  onReset,
  onBasePresetChange,
}: {
  state: PersistedModesState;
  tokens: ModeTokens;
  onApply: (override: ModeTokenOverrides) => void;
  onReset: () => void;
  onBasePresetChange: (preset: BasePresetId) => void;
}) {
  const { t } = useTranslation();
  const palette = getModePalette(tokens.isDark);
  const textAlign = tokens.isRTL ? "right" : "left";
  const controller = useModeCustomizer(state, tokens);
  const title = state.modeId === "custom"
    ? t("modes.customizer.customProfileTitle")
    : t("modes.customizer.modeOverrideTitle", { mode: controller.modeLabel });

  return (
    <View
      testID="modes-customizer"
      style={{
        backgroundColor: palette.card,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 14,
        padding: 16,
        gap: 16,
      }}
    >
      <Text
        style={{ color: palette.text, fontSize: 18, fontWeight: "700", textAlign }}
        accessibilityRole="header"
      >
        {t("modes.customizer.title")}
      </Text>
      <Text style={{ color: palette.muted, textAlign }}>{title}</Text>
      <ModeCustomizerParameterRows
        state={state}
        tokens={tokens}
        controller={controller}
        onBasePresetChange={onBasePresetChange}
      />
      <ModeCustomizerToggleRows tokens={tokens} controller={controller} />
      <ModeCustomizerFooter
        tokens={tokens}
        diff={controller.diff}
        canApply={controller.canApply}
        savedOverride={controller.savedOverride}
        override={controller.override}
        onApply={onApply}
        onReset={onReset}
      />
    </View>
  );
}
