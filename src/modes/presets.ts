import {
  MODE_SCHEMA_VERSION,
  type BasePresetId,
  type ModeProfileConfig,
  type ModeTokenOverrides,
  type ModesOverrides,
  type PersistedModesState,
} from "./types";

export const MODE_PRESETS: Record<BasePresetId, ModeProfileConfig> = {
  fast: {
    density: "compact",
    detailLevel: "minimal",
    targetSize: 36,
    fontScale: 0.98,
    lineHeightScale: 1.25,
    quickAdd: true,
    showMacros: false,
    showSecondaryInfo: false,
    reducedMotion: false,
  },
  balanced: {
    density: "comfortable",
    detailLevel: "standard",
    targetSize: 40,
    fontScale: 1,
    lineHeightScale: 1.33,
    quickAdd: false,
    showMacros: true,
    showSecondaryInfo: true,
    reducedMotion: false,
  },
  precision: {
    density: "comfortable",
    detailLevel: "detailed",
    targetSize: 44,
    fontScale: 1.02,
    lineHeightScale: 1.4,
    quickAdd: false,
    showMacros: true,
    showSecondaryInfo: true,
    reducedMotion: false,
  },
  medical: {
    density: "spacious",
    detailLevel: "standard",
    targetSize: 48,
    fontScale: 1.1,
    lineHeightScale: 1.55,
    quickAdd: false,
    showMacros: true,
    showSecondaryInfo: true,
    reducedMotion: true,
  },
};

export const MEDICAL_FLOOR = {
  minTargetSize: 44,
  minLineHeightScale: 1.5,
} as const;

export function createEmptyOverrides(): ModesOverrides {
  return { perMode: {} };
}

export function createDefaultModesState(
  now: string = new Date().toISOString(),
): PersistedModesState {
  return {
    schemaVersion: MODE_SCHEMA_VERSION,
    modeId: "balanced",
    basePreset: "balanced",
    overrides: createEmptyOverrides(),
    updatedAt: now,
  };
}

export function applyModeOverride(
  base: ModeProfileConfig,
  override: ModeTokenOverrides | undefined,
): ModeProfileConfig {
  if (!override) return { ...base };
  return {
    density: override.density ?? base.density,
    detailLevel: override.detailLevel ?? base.detailLevel,
    targetSize: override.targetSize ?? base.targetSize,
    fontScale: override.fontScale ?? base.fontScale,
    lineHeightScale: override.lineHeightScale ?? base.lineHeightScale,
    quickAdd: override.quickAdd ?? base.quickAdd,
    showMacros: override.showMacros ?? base.showMacros,
    showSecondaryInfo: override.showSecondaryInfo ?? base.showSecondaryInfo,
    reducedMotion: override.reducedMotion ?? base.reducedMotion,
  };
}

export function applyMedicalFloors(config: ModeProfileConfig): ModeProfileConfig {
  return {
    ...config,
    targetSize: Math.max(config.targetSize, MEDICAL_FLOOR.minTargetSize),
    lineHeightScale: Math.max(
      config.lineHeightScale,
      MEDICAL_FLOOR.minLineHeightScale,
    ),
    reducedMotion: true,
  };
}

export function mergeModeConfigs(
  base: ModeProfileConfig,
  override: ModeTokenOverrides | undefined,
): ModeProfileConfig {
  return applyModeOverride(base, override);
}
