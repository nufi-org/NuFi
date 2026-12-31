import {
  applyMedicalFloors,
  applyModeOverride,
  MODE_PRESETS,
} from "./presets";
import {
  MODE_IDS,
  MODE_SCHEMA_VERSION,
  type BasePresetId,
  type ModeDensity,
  type ModeDiffEntry,
  type ModeEnvironment,
  type ModeId,
  type ModeProfileConfig,
  type ModeSpacingTokens,
  type ModeTokenOverrides,
  type ModeTokens,
  type PersistedModesState,
} from "./types";
import { hasContextOverrideKeys, resolveModeContext } from "./ordering";
import { hasOverrideKeys } from "./validation";

const SPACING_BY_DENSITY: Record<ModeDensity, ModeSpacingTokens> = {
  compact: { xs: 4, sm: 6, md: 8, lg: 12, xl: 20 },
  comfortable: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  spacious: { xs: 6, sm: 12, md: 16, lg: 22, xl: 32 },
};

const DENSITY_SKELETON_FACTOR: Record<ModeDensity, number> = {
  compact: 0.9,
  comfortable: 1,
  spacious: 1.08,
};

const DENSITY_THUMB_SCALE: Record<ModeDensity, number> = {
  compact: 0.9,
  comfortable: 1,
  spacious: 1.1,
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function resolveBasePreset(state: PersistedModesState): BasePresetId {
  if (state.modeId !== "custom") return state.modeId;
  return state.overrides.customBase ?? state.basePreset ?? "balanced";
}

function hasCustomModeState(state: PersistedModesState): boolean {
  return (
    state.modeId === "custom" ||
    hasOverrideKeys(state.overrides.customProfile) ||
    hasOverrideKeys(state.overrides.perMode.custom) ||
    hasContextOverrideKeys(state.overrides.context?.custom)
  );
}

function hasModeCustomization(
  state: PersistedModesState,
  modeId: ModeId,
): boolean {
  return (
    hasOverrideKeys(state.overrides.perMode[modeId]) ||
    hasContextOverrideKeys(state.overrides.context?.[modeId])
  );
}

export function getCustomizedModeIds(state: PersistedModesState): ModeId[] {
  return MODE_IDS.filter((modeId) =>
    modeId === "custom"
      ? hasCustomModeState(state)
      : hasModeCustomization(state, modeId),
  );
}

function resolveActiveOverride(
  state: PersistedModesState,
): ModeTokenOverrides | undefined {
  if (state.modeId === "custom") return state.overrides.customProfile;
  return state.overrides.perMode[state.modeId];
}

export function resolveModeConfig(state: PersistedModesState): {
  config: ModeProfileConfig;
  basePreset: BasePresetId;
  isMedical: boolean;
  isActiveCustomized: boolean;
} {
  const basePreset = resolveBasePreset(state);
  let config: ModeProfileConfig = { ...MODE_PRESETS[basePreset] };
  if (state.modeId === "custom") {
    config = applyModeOverride(config, state.overrides.customProfile);
    config = applyModeOverride(config, state.overrides.perMode.custom);
  } else {
    config = applyModeOverride(config, state.overrides.perMode[state.modeId]);
  }
  const isMedical = basePreset === "medical";
  if (isMedical) config = applyMedicalFloors(config);
  const isActiveCustomized =
    state.modeId === "custom" ||
    hasOverrideKeys(resolveActiveOverride(state)) ||
    hasContextOverrideKeys(state.overrides.context?.[state.modeId]);
  return { config, basePreset, isMedical, isActiveCustomized };
}

function buildNavigationSurface(
  config: ModeProfileConfig,
  tokens: {
    spacing: ModeSpacingTokens;
    lineHeightScale: number;
    isMedical: boolean;
    target: number;
    labelFontSize: number;
  },
) {
  const { spacing, lineHeightScale, isMedical, target, labelFontSize } = tokens;
  const navBase = { compact: 56, comfortable: 64, spacious: 72 }[config.density];
  return {
    barMinHeight: Math.max(navBase, target + 12),
    itemMinHeight: Math.max(44, target),
    iconScale: isMedical ? 1.1 : 1,
    labelFontSize,
    labelLineHeight: Math.max(12, Math.round(9 * lineHeightScale)),
    paddingInline: spacing.xs,
  };
}

function buildSearchSurface(
  config: ModeProfileConfig,
  spacing: ModeSpacingTokens,
  target: number,
) {
  return {
    barMinHeight: Math.max(44, target + 8),
    actionSize: target,
    iconSize: Math.min(24, Math.max(18, Math.round(20 * config.fontScale))),
    fontSize: Math.max(14, Math.round(15 * config.fontScale)),
    gap: spacing.xs,
    inlinePadding: spacing.sm,
  };
}

function buildSurfaces(
  config: ModeProfileConfig,
  tokens: {
    spacing: ModeSpacingTokens;
    lineHeightScale: number;
    direction: "ltr" | "rtl";
    isRTL: boolean;
    isMedical: boolean;
  },
) {
  const { spacing, lineHeightScale, direction, isRTL, isMedical } = tokens;
  const target = Math.round(config.targetSize);
  const thumbScale = DENSITY_THUMB_SCALE[config.density];
  const skeletonFactor = DENSITY_SKELETON_FACTOR[config.density];
  const skeletonFontFactor = 0.75 + 0.25 * config.fontScale;
  const labelFontSize = Math.max(10, Math.round(10 * config.fontScale));
  const stepperSize = isMedical
    ? Math.max(44, target)
    : Math.max(28, Math.round(target * 0.7));

  return {
    navigation: buildNavigationSurface(config, {
      spacing,
      lineHeightScale,
      isMedical,
      target,
      labelFontSize,
    }),
    search: buildSearchSurface(config, spacing, target),
    contentList: {
      listPaddingTop: spacing.xs,
      listPaddingBottom: spacing.xl,
      sectionPaddingTop: spacing.md,
      sectionPaddingBottom: spacing.xs,
      rowGap: spacing.sm,
      skeletonRowHeight: Math.round(
        129 * skeletonFactor * skeletonFontFactor,
      ),
    },
    itemCard: {
      cardPaddingInline: spacing.md,
      cardPaddingBlock: spacing.sm,
      rowGap: spacing.md,
      thumbScale,
      titleFontScale: config.fontScale,
      calorieFontScale: config.fontScale,
      stepperSize,
      macroGap: spacing.xs,
    },
    modal: {
      padding: spacing.lg,
      gap: spacing.md,
      minTargetSize: target,
      closeSize: Math.max(36, target),
      scrollPaddingBottom: spacing.xl,
    },
    shellWidgets: {
      gap: spacing.md,
      sectionGap: spacing.md,
      padding: spacing.lg,
      direction,
      directionalIcons: (isRTL ? "flip" : "normal") as "flip" | "normal",
      density: config.density,
      reducedMotion: config.reducedMotion,
      showDisclaimer: isMedical,
    },
  };
}

export function resolveModeTokens(
  state: PersistedModesState,
  env: ModeEnvironment,
): ModeTokens {
  const { config, basePreset, isMedical, isActiveCustomized } =
    resolveModeConfig(state);
  const spacing = SPACING_BY_DENSITY[config.density];
  const rtlLineHeight = config.lineHeightScale + (env.isRTL ? 0.12 : 0);
  const lineHeightScale = round2(
    isMedical ? Math.max(rtlLineHeight, 1.5) : rtlLineHeight,
  );
  const direction = env.isRTL ? "rtl" : "ltr";
  const surfaces = buildSurfaces(config, {
    spacing,
    lineHeightScale,
    direction,
    isRTL: env.isRTL,
    isMedical,
  });
  const customizedModeIds = getCustomizedModeIds(state);
  const context = resolveModeContext(
    basePreset,
    state.modeId,
    state.overrides.context?.[state.modeId],
  );
  return {
    schemaVersion: MODE_SCHEMA_VERSION,
    modeId: state.modeId,
    basePreset,
    ...config,
    lineHeightScale,
    isCustomized: customizedModeIds.length > 0,
    isActiveCustomized,
    customizedModeIds,
    isMedical,
    isRTL: env.isRTL,
    isDark: env.isDark,
    direction,
    motion: config.reducedMotion ? "reduced" : "standard",
    focusRing: true,
    nonDragAlternatives: true,
    zeroRedundantEntry: true,
    autoConfirmNutrients: false,
    showMedicalDisclaimer: isMedical,
    context,
    spacing,
    surfaces,
  };
}

const DIFF_KEYS = [
  "density",
  "detailLevel",
  "targetSize",
  "fontScale",
  "lineHeightScale",
  "quickAdd",
  "showMacros",
  "showSecondaryInfo",
  "reducedMotion",
] as const;

export function diffModeTokens(
  before: ModeTokens,
  after: ModeTokens,
): ModeDiffEntry[] {
  const entries: ModeDiffEntry[] = [];
  if (before.modeId !== after.modeId) {
    entries.push({
      key: "mode",
      before: before.modeId,
      after: after.modeId,
    });
  }
  for (const key of DIFF_KEYS) {
    if (before[key] !== after[key]) {
      entries.push({ key, before: before[key], after: after[key] });
    }
  }
  return entries;
}

export function resolvePotentialTokens(
  state: PersistedModesState,
  patch: Partial<PersistedModesState>,
  env: ModeEnvironment,
): ModeTokens {
  return resolveModeTokens({ ...state, ...patch }, env);
}
