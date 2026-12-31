import {
  BASE_PRESET_IDS,
  MODE_IDS,
  MODE_SCHEMA_VERSION,
  type BasePresetId,
  type ModeDensity,
  type ModeDetailLevel,
  type ModeId,
  type ModeTokenOverrides,
  type ModesOverrides,
  type PersistedModesState,
} from "./types";

const DENSITIES: readonly ModeDensity[] = ["compact", "comfortable", "spacious"];
const DETAIL_LEVELS: readonly ModeDetailLevel[] = [
  "minimal",
  "standard",
  "detailed",
];

export const TARGET_SIZE_BOUNDS = { min: 36, max: 64 } as const;
export const FONT_SCALE_BOUNDS = { min: 0.9, max: 1.3 } as const;
export const LINE_HEIGHT_BOUNDS = { min: 1.15, max: 1.8 } as const;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isModeId = (value: unknown): value is ModeId =>
  typeof value === "string" && MODE_IDS.includes(value as ModeId);

export const isBasePresetId = (value: unknown): value is BasePresetId =>
  typeof value === "string" && BASE_PRESET_IDS.includes(value as BasePresetId);

function clampFinite(
  value: unknown,
  bounds: { min: number; max: number },
): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(bounds.max, Math.max(bounds.min, value));
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function readClampedNumber(
  raw: unknown,
  bounds: { min: number; max: number },
): number | undefined {
  return clampFinite(raw, bounds);
}

function readOptionalNumberOverride(
  result: ModeTokenOverrides,
  key: "targetSize" | "fontScale" | "lineHeightScale",
  raw: unknown,
  bounds: { min: number; max: number },
) {
  const value = readClampedNumber(raw, bounds);
  if (value !== undefined) result[key] = value;
}

export function sanitizeModeOverride(raw: unknown): ModeTokenOverrides {
  if (!isRecord(raw)) return {};
  const result: ModeTokenOverrides = {};
  if (DENSITIES.includes(raw.density as ModeDensity)) {
    result.density = raw.density as ModeDensity;
  }
  if (DETAIL_LEVELS.includes(raw.detailLevel as ModeDetailLevel)) {
    result.detailLevel = raw.detailLevel as ModeDetailLevel;
  }
  readOptionalNumberOverride(result, "targetSize", raw.targetSize, TARGET_SIZE_BOUNDS);
  readOptionalNumberOverride(result, "fontScale", raw.fontScale, FONT_SCALE_BOUNDS);
  readOptionalNumberOverride(
    result,
    "lineHeightScale",
    raw.lineHeightScale,
    LINE_HEIGHT_BOUNDS,
  );
  const booleans = [
    "quickAdd",
    "showMacros",
    "showSecondaryInfo",
    "reducedMotion",
  ] as const;
  for (const key of booleans) {
    const value = readBoolean(raw[key]);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

export function hasOverrideKeys(override: ModeTokenOverrides | undefined): boolean {
  return Boolean(override && Object.keys(override).length > 0);
}

export function sanitizeOverrides(raw: unknown): ModesOverrides {
  if (!isRecord(raw)) return { perMode: {} };
  const overrides: ModesOverrides = { perMode: {} };
  if (isBasePresetId(raw.customBase)) overrides.customBase = raw.customBase;
  const customProfile = sanitizeModeOverride(raw.customProfile);
  if (hasOverrideKeys(customProfile)) overrides.customProfile = customProfile;
  if (isRecord(raw.perMode)) {
    for (const modeId of MODE_IDS) {
      const sanitized = sanitizeModeOverride(raw.perMode[modeId]);
      if (hasOverrideKeys(sanitized)) overrides.perMode[modeId] = sanitized;
    }
  }
  return overrides;
}

export function sanitizePersistedModesState(
  raw: Record<string, unknown>,
  fallbackUpdatedAt: string,
): PersistedModesState | null {
  if (!isModeId(raw.modeId)) return null;
  const overrides = sanitizeOverrides(raw.overrides);
  const basePreset: BasePresetId =
    raw.modeId === "custom"
      ? overrides.customBase ?? "balanced"
      : raw.modeId;
  if (raw.modeId === "custom" && !overrides.customBase) {
    overrides.customBase = "balanced";
  }
  return {
    schemaVersion: MODE_SCHEMA_VERSION,
    modeId: raw.modeId,
    basePreset,
    overrides,
    updatedAt:
      typeof raw.updatedAt === "string" && raw.updatedAt.length > 0
        ? raw.updatedAt
        : fallbackUpdatedAt,
  };
}

export function migrateLegacyModesState(
  raw: Record<string, unknown>,
  fallbackUpdatedAt: string,
): PersistedModesState {
  const legacyMode = raw.modeId ?? raw.mode;
  const modeId: ModeId = isModeId(legacyMode) ? legacyMode : "balanced";
  const legacyState: Record<string, unknown> = {
    ...raw,
    modeId,
    overrides: raw.overrides,
    updatedAt: raw.updatedAt,
  };
  return (
    sanitizePersistedModesState(legacyState, fallbackUpdatedAt) ?? {
      schemaVersion: MODE_SCHEMA_VERSION,
      modeId: "balanced",
      basePreset: "balanced",
      overrides: { perMode: {} },
      updatedAt: fallbackUpdatedAt,
    }
  );
}
