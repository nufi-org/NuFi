import {
  hasContextOverrideKeys,
  sanitizeModeContextOverride,
} from "./ordering";
import { createEmptyOverrides } from "./presets";
import type {
  BasePresetId,
  ModeContextOverride,
  ModeId,
  ModeTokenOverrides,
  ModesOverrides,
  PersistedModesState,
} from "./types";
import {
  hasOverrideKeys,
  isBasePresetId,
  isModeId,
  sanitizeModeOverride,
} from "./validation";

export const cloneOverrides = (overrides: ModesOverrides): ModesOverrides => ({
  ...overrides,
  perMode: { ...overrides.perMode },
  ...(overrides.context ? { context: { ...overrides.context } } : {}),
});

const normalizeBasePreset = (state: PersistedModesState): BasePresetId =>
  state.modeId === "custom"
    ? state.overrides.customBase ?? "balanced"
    : state.modeId;

const buildNextState = (
  state: PersistedModesState,
  overrides: ModesOverrides,
  modeId: ModeId = state.modeId,
): PersistedModesState => {
  const next: PersistedModesState = {
    ...state,
    modeId,
    overrides,
    updatedAt: new Date().toISOString(),
  };
  next.basePreset = normalizeBasePreset(next);
  if (next.modeId === "custom" && !next.overrides.customBase) {
    next.overrides = { ...next.overrides, customBase: "balanced" };
  }
  return next;
};

function cleanTokenOverrideMap(
  source: Partial<Record<ModeId, ModeTokenOverrides>>,
): Partial<Record<ModeId, ModeTokenOverrides>> {
  const result: Partial<Record<ModeId, ModeTokenOverrides>> = {};
  for (const modeId of Object.keys(source) as ModeId[]) {
    const override = sanitizeModeOverride(source[modeId]);
    if (hasOverrideKeys(override)) result[modeId] = override;
  }
  return result;
}

function cleanContextOverrideMap(
  source: Partial<Record<ModeId, ModeContextOverride>> | undefined,
): Partial<Record<ModeId, ModeContextOverride>> | undefined {
  if (!source) return undefined;
  const context: Partial<Record<ModeId, ModeContextOverride>> = {};
  for (const modeId of Object.keys(source) as ModeId[]) {
    const override = sanitizeModeContextOverride(source[modeId]);
    if (hasContextOverrideKeys(override)) context[modeId] = override;
  }
  return Object.keys(context).length > 0 ? context : undefined;
}

export function cleanOverrides(overrides: ModesOverrides): ModesOverrides {
  const cleaned: ModesOverrides = {
    perMode: cleanTokenOverrideMap(overrides.perMode),
  };
  if (overrides.customBase) cleaned.customBase = overrides.customBase;
  const profile = sanitizeModeOverride(overrides.customProfile);
  if (hasOverrideKeys(profile)) cleaned.customProfile = profile;
  const context = cleanContextOverrideMap(overrides.context);
  if (context) cleaned.context = context;
  return cleaned;
}

export function buildModeSwitchState(
  state: PersistedModesState,
  modeId: ModeId,
): PersistedModesState {
  if (!isModeId(modeId)) return state;
  const overrides = cloneOverrides(state.overrides);
  if (modeId === "custom" && !overrides.customBase) {
    overrides.customBase =
      state.modeId === "custom" ? "balanced" : state.basePreset;
  }
  return buildNextState(state, overrides, modeId);
}

export function buildCustomBaseState(
  state: PersistedModesState,
  preset: BasePresetId,
): PersistedModesState {
  if (!isBasePresetId(preset)) return state;
  const overrides = cloneOverrides(state.overrides);
  overrides.customBase = preset;
  return buildNextState(state, overrides);
}

function applySanitizedOverride(
  state: PersistedModesState,
  override: ModeTokenOverrides,
  apply: (overrides: ModesOverrides, value: ModeTokenOverrides | undefined) => void,
): PersistedModesState {
  const overrides = cloneOverrides(state.overrides);
  const sanitized = sanitizeModeOverride(override);
  apply(overrides, hasOverrideKeys(sanitized) ? sanitized : undefined);
  return buildNextState(state, overrides);
}

export function buildOverrideState(
  state: PersistedModesState,
  modeId: ModeId,
  override: ModeTokenOverrides,
): PersistedModesState {
  if (!isModeId(modeId)) return state;
  return applySanitizedOverride(state, override, (overrides, value) => {
    if (value) overrides.perMode[modeId] = value;
    else delete overrides.perMode[modeId];
  });
}

export function buildCustomProfileState(
  state: PersistedModesState,
  override: ModeTokenOverrides,
): PersistedModesState {
  return applySanitizedOverride(state, override, (overrides, value) => {
    if (value) overrides.customProfile = value;
    else delete overrides.customProfile;
  });
}

export function buildContextOverrideState(
  state: PersistedModesState,
  modeId: ModeId,
  override: ModeContextOverride,
): PersistedModesState {
  if (!isModeId(modeId)) return state;
  const overrides = cloneOverrides(state.overrides);
  const sanitized = sanitizeModeContextOverride(override);
  if (hasContextOverrideKeys(sanitized)) {
    overrides.context = { ...(overrides.context ?? {}), [modeId]: sanitized };
  } else if (overrides.context) {
    delete overrides.context[modeId];
    if (Object.keys(overrides.context).length === 0) delete overrides.context;
  }
  return buildNextState(state, overrides);
}

export function buildResetActiveState(
  state: PersistedModesState,
): PersistedModesState {
  const overrides = cloneOverrides(state.overrides);
  delete overrides.perMode[state.modeId];
  if (overrides.context) {
    delete overrides.context[state.modeId];
    if (Object.keys(overrides.context).length === 0) delete overrides.context;
  }
  if (state.modeId === "custom") {
    delete overrides.customProfile;
  }
  return buildNextState(state, overrides);
}

export function buildResetAllState(
  state: PersistedModesState,
): PersistedModesState {
  return buildNextState(state, createEmptyOverrides());
}

export function finalizeState(next: PersistedModesState): PersistedModesState {
  const cleaned: PersistedModesState = {
    ...next,
    overrides: cleanOverrides(next.overrides),
  };
  const finalized: PersistedModesState = {
    ...cleaned,
    basePreset: normalizeBasePreset(cleaned),
  };
  return finalized;
}
