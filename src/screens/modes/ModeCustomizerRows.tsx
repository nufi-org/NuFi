import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { BASE_PRESET_IDS, type BasePresetId, type ModeTokens, type PersistedModesState } from "@/src/modes/types";
import {
  DENSITY_OPTIONS,
  DETAIL_OPTIONS,
  type ModeDraftConfig,
} from "./modeCustomizerModel";
import type { ModeCustomizerController } from "./useModeCustomizer";
import { getModePalette } from "./modeTheme";
import { SegmentedRow, StepperRow, ToggleRow } from "./ModeControlRows";

export function ModeCustomizerParameterRows({
  state,
  tokens,
  controller,
  onBasePresetChange,
}: {
  state: PersistedModesState;
  tokens: ModeTokens;
  controller: ModeCustomizerController;
  onBasePresetChange: (preset: BasePresetId) => void;
}) {
  const { t } = useTranslation();
  const { draft, updateDraft } = controller;
  return (
    <>
      {state.modeId === "custom" ? (
        <SegmentedRow
          label={t("modes.customizer.basePresetLabel")}
          options={BASE_PRESET_IDS.map((preset) => ({
            value: preset,
            label: t(`modes.cards.${preset}.title`),
          }))}
          value={state.overrides.customBase ?? state.basePreset}
          onChange={(next) => {
            if (BASE_PRESET_IDS.includes(next as BasePresetId)) {
              onBasePresetChange(next as BasePresetId);
            }
          }}
          tokens={tokens}
          testPrefix="mode-base"
        />
      ) : null}
      <SegmentedRow
        label={t("modes.customizer.densityLabel")}
        options={DENSITY_OPTIONS.map((value) => ({
          value,
          label: t(`modes.tags.density.${value}`),
        }))}
        value={draft.density}
        onChange={(next) => updateDraft("density", next as ModeDraftConfig["density"])}
        tokens={tokens}
        testPrefix="mode-density"
      />
      <SegmentedRow
        label={t("modes.customizer.detailLabel")}
        options={DETAIL_OPTIONS.map((value) => ({
          value,
          label: t(`modes.tags.detail.${value}`),
        }))}
        value={draft.detailLevel}
        onChange={(next) =>
          updateDraft("detailLevel", next as ModeDraftConfig["detailLevel"])
        }
        tokens={tokens}
        testPrefix="mode-detail"
      />
      <StepperRow
        label={t("modes.customizer.targetSizeLabel")}
        value={t("modes.customizer.targetSizeValue", {
          size: Math.round(draft.targetSize),
        })}
        onDecrease={() => controller.adjustTarget(-4)}
        onIncrease={() => controller.adjustTarget(4)}
        canDecrease={draft.targetSize > controller.targetMin}
        canIncrease={draft.targetSize < controller.maxTarget}
        tokens={tokens}
        testPrefix="mode-target"
      />
      <StepperRow
        label={t("modes.customizer.fontScaleLabel")}
        value={t("modes.customizer.fontScaleValue", {
          percent: Math.round(draft.fontScale * 100),
        })}
        onDecrease={() => controller.adjustFont(-0.05)}
        onIncrease={() => controller.adjustFont(0.05)}
        canDecrease={draft.fontScale > controller.minFont}
        canIncrease={draft.fontScale < controller.maxFont}
        tokens={tokens}
        testPrefix="mode-font"
      />
      <StepperRow
        label={t("modes.customizer.lineHeightLabel")}
        value={t("modes.customizer.lineHeightValue", {
          value: Number(draft.lineHeightScale.toFixed(2)),
        })}
        onDecrease={() => controller.adjustLineHeight(-0.05)}
        onIncrease={() => controller.adjustLineHeight(0.05)}
        canDecrease={draft.lineHeightScale > controller.lineMin}
        canIncrease={draft.lineHeightScale < controller.maxLineHeight}
        tokens={tokens}
        testPrefix="mode-line-height"
      />
    </>
  );
}

export function ModeCustomizerToggleRows({
  tokens,
  controller,
}: {
  tokens: ModeTokens;
  controller: ModeCustomizerController;
}) {
  const { t } = useTranslation();
  const { draft, updateDraft } = controller;
  const textAlign = tokens.isRTL ? "right" : "left";
  const palette = getModePalette(tokens.isDark);
  return (
    <>
      <ToggleRow
        label={t("modes.customizer.quickAddLabel")}
        hint={t("modes.customizer.quickAddHint")}
        value={draft.quickAdd}
        onToggle={(next) => updateDraft("quickAdd", next)}
        tokens={tokens}
        testID="mode-quick-add-toggle"
      />
      <ToggleRow
        label={t("modes.customizer.showMacrosLabel")}
        value={draft.showMacros}
        onToggle={(next) => updateDraft("showMacros", next)}
        tokens={tokens}
        testID="mode-macros-toggle"
      />
      <ToggleRow
        label={t("modes.customizer.showSecondaryInfoLabel")}
        value={draft.showSecondaryInfo}
        onToggle={(next) => updateDraft("showSecondaryInfo", next)}
        tokens={tokens}
        testID="mode-secondary-toggle"
      />
      <ToggleRow
        label={t("modes.customizer.reducedMotionLabel")}
        hint={t("modes.customizer.reducedMotionHint")}
        value={draft.reducedMotion}
        onToggle={(next) => {
          if (!tokens.isMedical) updateDraft("reducedMotion", next);
        }}
        disabled={tokens.isMedical}
        tokens={tokens}
        testID="mode-reduced-motion-toggle"
      />
      {tokens.isMedical ? (
        <Text
          testID="modes-locked-floor-hint"
          style={{
            color: palette.muted,
            fontSize: 12,
            textAlign,
          }}
        >
          {t("modes.customizer.lockedControlHint")}
        </Text>
      ) : null}
    </>
  );
}
