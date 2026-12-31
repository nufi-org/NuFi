import { create } from "zustand";
import { createDefaultModesState } from "./presets";
import {
  defaultModesStorageAdapter,
  loadPersistedModesState,
  parsePersistedModesState,
  resolveResumeSync,
  savePersistedModesState,
  type ModesStorageAdapter,
} from "./persistence";
import {
  buildCustomBaseState,
  buildCustomProfileState,
  buildModeSwitchState,
  buildOverrideState,
  buildResetActiveState,
  buildResetAllState,
  finalizeState,
} from "./transitions";
import type {
  BasePresetId,
  ModeId,
  ModeTokenOverrides,
  PersistedModesState,
} from "./types";
import { isBasePresetId, isModeId } from "./validation";
export interface ModesStore {
  state: PersistedModesState;
  hydrated: boolean;
  adapter: ModesStorageAdapter;
  loadFromStorage: () => void;
  syncFromStorage: (rawOverride?: string | null) => void;
  switchMode: (modeId: ModeId) => void;
  setCustomBasePreset: (preset: BasePresetId) => void;
  setModeOverride: (modeId: ModeId, override: ModeTokenOverrides) => void;
  setCustomProfile: (override: ModeTokenOverrides) => void;
  resetActiveMode: () => void;
  resetAllOverrides: () => void;
}


export const createModesStore = (
  adapter: ModesStorageAdapter = defaultModesStorageAdapter,
) =>
  create<ModesStore>()((set, get) => {
    const commit = (next: PersistedModesState) => {
      const finalized = finalizeState(next);
      savePersistedModesState(finalized, get().adapter);
      set({ state: finalized, hydrated: true });
    };

    return {
      state: createDefaultModesState(),
      hydrated: false,
      adapter,
      loadFromStorage: () => {
        const loaded = loadPersistedModesState(get().adapter);
        set({ state: loaded, hydrated: true });
      },
      syncFromStorage: (rawOverride) => {
        const current = get().state;
        const raw =
          rawOverride === undefined
            ? get().adapter.read()
            : (rawOverride ?? "");
        if (!raw) return;
        const parsed = parsePersistedModesState(raw);
        if (parsed.status === "invalid") return;
        const merged = resolveResumeSync(current, parsed.state);
        if (merged !== current) {
          set({ state: merged, hydrated: true });
        }
      },
      switchMode: (modeId) => {
        if (!isModeId(modeId)) return;
        commit(buildModeSwitchState(get().state, modeId));
      },
      setCustomBasePreset: (preset) => {
        if (!isBasePresetId(preset)) return;
        commit(buildCustomBaseState(get().state, preset));
      },
      setModeOverride: (modeId, override) => {
        if (!isModeId(modeId)) return;
        commit(buildOverrideState(get().state, modeId, override));
      },
      setCustomProfile: (override) => {
        commit(buildCustomProfileState(get().state, override));
      },
      resetActiveMode: () => {
        commit(buildResetActiveState(get().state));
      },
      resetAllOverrides: () => {
        commit(buildResetAllState(get().state));
      },
    };
  });

export const useModesStore = createModesStore();
