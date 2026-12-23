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
import { createCustomizationActions } from "./customization/storeActions";
import type { CustomizationState } from "./customization/types";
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
          getItem: () => Storage.getItem("CUSTOMIZATION_LAYOUTS") ?? null,
          setItem: (_name, value) =>
            Storage.setItem("CUSTOMIZATION_LAYOUTS", value),
          removeItem: () => Storage.removeItem("CUSTOMIZATION_LAYOUTS"),
        })),
        migrate: migratePersistedCustomizationState,
        merge: (persistedState, currentState) => {
          if (!isRecord(persistedState)) return currentState;
          const gridResolution = isGridResolution(persistedState.gridResolution)
            ? persistedState.gridResolution
            : "standard";
          return {
            ...currentState,
            gridResolution,
            layouts: normalizePersistedLayouts(
              persistedState.layouts,
              gridResolution,
            ),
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
