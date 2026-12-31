import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useModeActions } from "@/src/modes/hooks";
import {
  diffModeTokens,
  getCustomizedModeIds,
  resolveModeConfig,
  resolveModeTokens,
} from "@/src/modes/resolveMode";
import {
  buildCustomBaseState,
  buildCustomProfileState,
  buildModeSwitchState,
  buildOverrideState,
  buildResetActiveState,
  buildResetAllState,
} from "@/src/modes/transitions";
import type {
  BasePresetId,
  ModeDiffEntry,
  ModeId,
  ModeTokenOverrides,
  PersistedModesState,
} from "@/src/modes/types";
import { useModeTokens, useModesState } from "@/src/modes/useModeTokens";
import { hasContextOverrideKeys } from "@/src/modes/ordering";
import { hasOverrideKeys } from "@/src/modes/validation";
import { getModePalette } from "./modeTheme";

function buildAppliedState(
  state: PersistedModesState,
  override: ModeTokenOverrides,
): PersistedModesState {
  return state.modeId === "custom"
    ? buildCustomProfileState(state, override)
    : buildOverrideState(state, state.modeId, override);
}

function useModeScreenState() {
  const { t } = useTranslation();
  const state = useModesState();
  const tokens = useModeTokens();
  const actions = useModeActions();
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [diffEntries, setDiffEntries] = useState<ModeDiffEntry[]>([]);
  const [statusMessage, setStatusMessage] = useState("");
  const palette = getModePalette(tokens.isDark);
  const textAlign: "left" | "right" = tokens.isRTL ? "right" : "left";
  const env = useMemo(
    () => ({ isRTL: tokens.isRTL, isDark: tokens.isDark }),
    [tokens.isRTL, tokens.isDark],
  );
  const activeConfig = resolveModeConfig(state);
  const customizedIds = getCustomizedModeIds(state);
  const activeModeLabel = t(`modes.cards.${state.modeId}.title`);
  const hasStoredOverrides =
    hasOverrideKeys(state.overrides.customProfile) ||
    Object.values(state.overrides.perMode).some((override) =>
      hasOverrideKeys(override),
    ) ||
    Object.values(state.overrides.context ?? {}).some((override) =>
      hasContextOverrideKeys(override),
    );
  return {
    t,
    state,
    tokens,
    actions,
    showCustomizer,
    setShowCustomizer,
    diffEntries,
    setDiffEntries,
    statusMessage,
    setStatusMessage,
    palette,
    textAlign,
    env,
    activeConfig,
    customizedIds,
    activeModeLabel,
    hasStoredOverrides,
    size: Math.max(44, tokens.targetSize),
  };
}

type ModeScreenStateResult = ReturnType<typeof useModeScreenState>;

function useModeScreenHandlers({
  t,
  state,
  tokens,
  actions,
  env,
  setDiffEntries,
  setStatusMessage,
}: ModeScreenStateResult) {
  const previewDiff = (predicted: PersistedModesState) => {
    setDiffEntries(diffModeTokens(tokens, resolveModeTokens(predicted, env)));
  };
  const handleSelect = (modeId: ModeId) => {
    if (modeId === state.modeId) return;
    previewDiff(buildModeSwitchState(state, modeId));
    actions.switchMode(modeId);
    setStatusMessage(
      t("modes.activeModeValue", { mode: t(`modes.cards.${modeId}.title`) }),
    );
  };
  const handleResetActive = () => {
    previewDiff(buildResetActiveState(state));
    actions.resetActiveMode();
    setStatusMessage(t("modes.actions.cleared"));
  };
  const handleResetAll = () => {
    previewDiff(buildResetAllState(state));
    actions.resetAllOverrides();
    setStatusMessage(t("modes.actions.resetAllDone"));
  };
  const handleApply = (override: ModeTokenOverrides) => {
    previewDiff(buildAppliedState(state, override));
    if (state.modeId === "custom") actions.setCustomProfile(override);
    else actions.setModeOverride(state.modeId, override);
    setStatusMessage(t("modes.actions.applied"));
  };
  const handleBasePresetChange = (preset: BasePresetId) => {
    previewDiff(buildCustomBaseState(state, preset));
    actions.setCustomBasePreset(preset);
  };
  return {
    previewDiff,
    handleSelect,
    handleResetActive,
    handleResetAll,
    handleApply,
    handleBasePresetChange,
  };
}

export function useModeScreenController() {
  const base = useModeScreenState();
  const handlers = useModeScreenHandlers(base);
  return { ...base, ...handlers };
}
