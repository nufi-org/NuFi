import { resolveModeConfig } from "@/src/modes/resolveMode";
import {
  buildCustomProfileState,
  buildOverrideState,
} from "@/src/modes/transitions";
import type {
  ModeDensity,
  ModeDetailLevel,
  ModeProfileConfig,
  ModeTokenOverrides,
  PersistedModesState,
} from "@/src/modes/types";

export type ModeDraftConfig = Pick<
  ModeProfileConfig,
  | "density"
  | "detailLevel"
  | "targetSize"
  | "fontScale"
  | "lineHeightScale"
  | "quickAdd"
  | "showMacros"
  | "showSecondaryInfo"
  | "reducedMotion"
>;

export const DENSITY_OPTIONS: ModeDensity[] = [
  "compact",
  "comfortable",
  "spacious",
];

export const DETAIL_OPTIONS: ModeDetailLevel[] = [
  "minimal",
  "standard",
  "detailed",
];

const hasNumberChanged = (left: number, right: number) =>
  Math.abs(left - right) > 0.0001;

export function getBaseConfigForActive(state: PersistedModesState): ModeProfileConfig {
  const overrides = { ...state.overrides, perMode: { ...state.overrides.perMode } };
  delete overrides.perMode[state.modeId];
  if (state.modeId === "custom") delete overrides.customProfile;
  return resolveModeConfig({ ...state, overrides }).config;
}

export function getActiveDraft(state: PersistedModesState): ModeDraftConfig {
  const { config } = resolveModeConfig(state);
  return {
    density: config.density,
    detailLevel: config.detailLevel,
    targetSize: config.targetSize,
    fontScale: config.fontScale,
    lineHeightScale: config.lineHeightScale,
    quickAdd: config.quickAdd,
    showMacros: config.showMacros,
    showSecondaryInfo: config.showSecondaryInfo,
    reducedMotion: config.reducedMotion,
  };
}

function buildNumericDraftOverride(
  draft: ModeDraftConfig,
  base: ModeProfileConfig,
): ModeTokenOverrides {
  const override: ModeTokenOverrides = {};
  if (Math.round(draft.targetSize) !== Math.round(base.targetSize)) {
    override.targetSize = Math.round(draft.targetSize);
  }
  if (hasNumberChanged(draft.fontScale, base.fontScale)) {
    override.fontScale = draft.fontScale;
  }
  if (hasNumberChanged(draft.lineHeightScale, base.lineHeightScale)) {
    override.lineHeightScale = draft.lineHeightScale;
  }
  return override;
}

function buildBooleanDraftOverride(
  draft: ModeDraftConfig,
  base: ModeProfileConfig,
): ModeTokenOverrides {
  const override: ModeTokenOverrides = {};
  if (draft.quickAdd !== base.quickAdd) override.quickAdd = draft.quickAdd;
  if (draft.showMacros !== base.showMacros) override.showMacros = draft.showMacros;
  if (draft.showSecondaryInfo !== base.showSecondaryInfo) {
    override.showSecondaryInfo = draft.showSecondaryInfo;
  }
  if (draft.reducedMotion !== base.reducedMotion) {
    override.reducedMotion = draft.reducedMotion;
  }
  return override;
}

export function draftToOverride(
  draft: ModeDraftConfig,
  base: ModeProfileConfig,
): ModeTokenOverrides {
  const override: ModeTokenOverrides = {
    ...buildNumericDraftOverride(draft, base),
    ...buildBooleanDraftOverride(draft, base),
  };
  if (draft.density !== base.density) override.density = draft.density;
  if (draft.detailLevel !== base.detailLevel) override.detailLevel = draft.detailLevel;
  return override;
}

export function buildDraftPreviewState(
  state: PersistedModesState,
  draft: ModeDraftConfig,
): PersistedModesState {
  const base = getBaseConfigForActive(state);
  const override = draftToOverride(draft, base);
  return state.modeId === "custom"
    ? buildCustomProfileState(state, override)
    : buildOverrideState(state, state.modeId, override);
}

export function applyDraftChange(
  previous: ModeDraftConfig,
  key: keyof ModeDraftConfig,
  value: ModeDraftConfig[keyof ModeDraftConfig],
  isMedical: boolean,
): ModeDraftConfig {
  const next = { ...previous, [key]: value } as ModeDraftConfig;
  if (!isMedical) return next;
  return {
    ...next,
    reducedMotion: true,
    targetSize: Math.max(next.targetSize, 44),
    lineHeightScale: Math.max(next.lineHeightScale, 1.5),
  };
}

export function clampTargetDelta(
  draft: ModeDraftConfig,
  delta: number,
  targetMin: number,
): number {
  return Math.min(64, Math.max(targetMin, Math.round(draft.targetSize + delta)));
}

export function clampFontDelta(draft: ModeDraftConfig, delta: number): number {
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return Math.min(1.3, Math.max(0.9, round2(draft.fontScale + delta)));
}

export function clampLineHeightDelta(
  draft: ModeDraftConfig,
  delta: number,
  lineMin: number,
): number {
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return Math.min(1.8, Math.max(lineMin, round2(draft.lineHeightScale + delta)));
}
