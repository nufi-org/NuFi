import { useState } from "react";
import { useTranslation } from "react-i18next";
import { diffModeTokens, resolveModeTokens } from "@/src/modes/resolveMode";
import type {
  ModeTokenOverrides,
  ModeTokens,
  PersistedModesState,
} from "@/src/modes/types";
import {
  FONT_SCALE_BOUNDS,
  LINE_HEIGHT_BOUNDS,
  TARGET_SIZE_BOUNDS,
} from "@/src/modes/validation";
import {
  applyDraftChange,
  buildDraftPreviewState,
  clampFontDelta,
  clampLineHeightDelta,
  clampTargetDelta,
  draftToOverride,
  getActiveDraft,
  getBaseConfigForActive,
  type ModeDraftConfig,
} from "./modeCustomizerModel";

function getSavedOverride(state: PersistedModesState): ModeTokenOverrides {
  return state.modeId === "custom"
    ? state.overrides.customProfile ?? {}
    : state.overrides.perMode[state.modeId] ?? {};
}

export function useModeCustomizer(
  state: PersistedModesState,
  tokens: ModeTokens,
) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<ModeDraftConfig>(() => getActiveDraft(state));
  const baseConfig = getBaseConfigForActive(state);
  const savedOverride = getSavedOverride(state);
  const override = draftToOverride(draft, baseConfig);
  const previewState = buildDraftPreviewState(state, draft);
  const previewTokens = resolveModeTokens(previewState, {
    isRTL: tokens.isRTL,
    isDark: tokens.isDark,
  });
  const diff = diffModeTokens(tokens, previewTokens);
  const targetMin = tokens.isMedical
    ? Math.max(TARGET_SIZE_BOUNDS.min, 44)
    : TARGET_SIZE_BOUNDS.min;
  const lineMin = tokens.isMedical
    ? Math.max(LINE_HEIGHT_BOUNDS.min, 1.5)
    : LINE_HEIGHT_BOUNDS.min;
  const updateDraft = <K extends keyof ModeDraftConfig>(
    key: K,
    value: ModeDraftConfig[K],
  ) => setDraft((previous) =>
    applyDraftChange(previous, key, value, tokens.isMedical),
  );
  const adjustTarget = (delta: number) =>
    updateDraft("targetSize", clampTargetDelta(draft, delta, targetMin));
  const adjustFont = (delta: number) =>
    updateDraft("fontScale", clampFontDelta(draft, delta));
  const adjustLineHeight = (delta: number) =>
    updateDraft("lineHeightScale", clampLineHeightDelta(draft, delta, lineMin));
  const modeLabel = t(`modes.cards.${state.modeId}.title`);
  return {
    t,
    draft,
    updateDraft,
    adjustTarget,
    adjustFont,
    adjustLineHeight,
    targetMin,
    lineMin,
    modeLabel,
    savedOverride,
    override,
    diff,
    canApply: diff.length > 0,
    maxTarget: TARGET_SIZE_BOUNDS.max,
    minFont: FONT_SCALE_BOUNDS.min,
    maxFont: FONT_SCALE_BOUNDS.max,
    maxLineHeight: LINE_HEIGHT_BOUNDS.max,
  };
}

export type ModeCustomizerController = ReturnType<typeof useModeCustomizer>;
