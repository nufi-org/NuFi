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
  buildContextOverrideState,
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
  ModeContextOverride,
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
  setModeContextOverride: (
    modeId: ModeId,
    override: ModeContextOverride,
  ) => void;
  resetActiveMode: () => void;
  resetAllOverrides: () => void;
}


type StoreSet = (partial: Partial<ModesStore>) => void;
type StoreGet = () => ModesStore;

const createCommit =
  (set: StoreSet, get: StoreGet) =>
  (next: PersistedModesState): void => {
    const finalized = finalizeState(next);
    savePersistedModesState(finalized, get().adapter);
    set({ state: finalized, hydrated: true });
  };

const createLoadFromStorage =
  (set: StoreSet, get: StoreGet) =>
  (): void => {
    const raw = get().adapter.read();
    if (!raw || raw.trim().length === 0) {
      if (!get().hydrated) set({ hydrated: true });
      return;
    }
    const loaded = loadPersistedModesState(get().adapter);
    set({ state: loaded, hydrated: true });
  };

const createSyncFromStorage =
  (set: StoreSet, get: StoreGet) =>
  (rawOverride?: string | null): void => {
    const current = get().state;
    const raw =
      rawOverride === undefined ? get().adapter.read() : (rawOverride ?? "");
    if (!raw) return;
    const parsed = parsePersistedModesState(raw);
    if (parsed.status === "invalid") return;
    const merged = resolveResumeSync(current, parsed.state);
    if (merged !== current) {
      set({ state: merged, hydrated: true });
    }
  };

const createModeActions = (
  commit: (next: PersistedModesState) => void,
  get: StoreGet,
): Pick<
  ModesStore,
  | "switchMode"
  | "setCustomBasePreset"
  | "setModeOverride"
  | "setCustomProfile"
  | "setModeContextOverride"
  | "resetActiveMode"
  | "resetAllOverrides"
> => ({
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
  setModeContextOverride: (modeId, override) => {
    if (!isModeId(modeId)) return;
    commit(buildContextOverrideState(get().state, modeId, override));
  },
  resetActiveMode: () => {
    commit(buildResetActiveState(get().state));
  },
  resetAllOverrides: () => {
    commit(buildResetAllState(get().state));
  },
});

export const createModesStore = (
  adapter: ModesStorageAdapter = defaultModesStorageAdapter,
) =>
  create<ModesStore>()((set, get) => {
    const commit = createCommit(set, get);
    return {
      state: createDefaultModesState(),
      hydrated: false,
      adapter,
      loadFromStorage: createLoadFromStorage(set, get),
      syncFromStorage: createSyncFromStorage(set, get),
      ...createModeActions(commit, get),
    };
  });

export const useModesStore = createModesStore();
