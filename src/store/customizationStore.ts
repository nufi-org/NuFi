import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import Storage from "@/src/storage";
import { defaultLayouts } from "./customization/layoutItems";
import {
  isGridResolution,
  isRecord,
  migratePersistedCustomizationState,
  normalizePersistedLayouts,
} from "./customization/layoutNormalization";
import {
  isLayoutStorageWriteAllowed,
  withLayoutWriteGate,
  type LayoutWriteReason,
} from "./customization/layoutPersistenceLock";
import { createCustomizationActions } from "./customization/storeActions";
import type { CustomizationState, LayoutItem } from "./customization/types";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  canWidgetBeRemoved,
  getCapabilityFamily,
  resolveSupportedSize,
} from "./customization/widgetCapabilities";

export type {
  AddItemResult,
  ConflictStrategy,
  CustomizationScreenId,
  CustomizationState,
  DraftHistoryEntry,
  LayoutItem,
  WidgetSize,
  WidgetSource,
} from "./customization/types";
export type { LayoutWriteReason } from "./customization/layoutPersistenceLock";

export {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  canWidgetBeRemoved,
  getCapabilityFamily,
  normalizePersistedLayouts,
  resolveSupportedSize,
};

export const CUSTOMIZATION_LAYOUTS_STORAGE_KEY = "CUSTOMIZATION_LAYOUTS";

export const EMPTY_LAYOUT: LayoutItem[] = [];

const isObjectValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const deepFreeze = <T>(value: T): T => {
  if (!isObjectValue(value)) return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const entry of Object.values(value)) deepFreeze(entry);
  return value;
};

const isDevEnvironment = (): boolean =>
  typeof __DEV__ !== "undefined" && __DEV__;

export const createCustomizationStore = () =>
  create<CustomizationState>()(
    persist(
      (set, get) => ({
        layouts: defaultLayouts(),
        gridResolution: "standard",
        draftLayouts: null,
        draftHistory: {},
        measuredSpans: {},
        isEditing: false,
        ...createCustomizationActions(set, get),
      }),
      {
        name: "customization-layouts",
        version: 3,
        storage: createJSONStorage(() => ({
          getItem: () =>
            Storage.getItem(CUSTOMIZATION_LAYOUTS_STORAGE_KEY) ?? null,
          setItem: (_name, value) => {
            if (!isLayoutStorageWriteAllowed()) return;
            Storage.setItem(CUSTOMIZATION_LAYOUTS_STORAGE_KEY, value);
          },
          removeItem: () => {
            if (!isLayoutStorageWriteAllowed()) return;
            Storage.removeItem(CUSTOMIZATION_LAYOUTS_STORAGE_KEY);
          },
        })),
        migrate: migratePersistedCustomizationState,
        merge: (persistedState, currentState) => {
          if (!isRecord(persistedState)) return currentState;
          const gridResolution = isGridResolution(persistedState.gridResolution)
            ? persistedState.gridResolution
            : "standard";
          const layouts = normalizePersistedLayouts(
            persistedState.layouts,
            gridResolution,
          );
          return {
            ...currentState,
            gridResolution,
            layouts: isDevEnvironment() ? deepFreeze(layouts) : layouts,
          };
        },
        partialize: (state) =>
          ({
            layouts: state.layouts,
            gridResolution: state.gridResolution,
          }) as CustomizationState,
      },
    ),
  );

export const useCustomizationStore = createCustomizationStore();

export const CUSTOMIZATION_PERSIST_VERSION = 3;

export const writeCustomizationStateToStorage = (
  layouts: CustomizationState["layouts"],
  gridResolution: CustomizationState["gridResolution"],
  reason: LayoutWriteReason,
): void => {
  withLayoutWriteGate(reason, () => {
    if (!isLayoutStorageWriteAllowed()) return;
    Storage.setItem(
      CUSTOMIZATION_LAYOUTS_STORAGE_KEY,
      JSON.stringify({
        state: { layouts, gridResolution },
        version: CUSTOMIZATION_PERSIST_VERSION,
      }),
    );
  });
};

export const clearCustomizationLayoutStorage = (
  reason: LayoutWriteReason,
): void => {
  withLayoutWriteGate(reason, () => {
    if (!isLayoutStorageWriteAllowed()) return;
    Storage.removeItem(CUSTOMIZATION_LAYOUTS_STORAGE_KEY);
  });
};
