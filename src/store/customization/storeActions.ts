import {
  createGridDraftActions,
  type StoreGet,
  type StoreSet,
} from "./gridDraftActions";
import { withLayoutWriteGate } from "./layoutPersistenceLock";
import { createItemLifecycleActions } from "./itemLifecycleActions";
import { cloneLayoutItems } from "./layoutItems";
import {
  MAX_DRAFT_HISTORY,
  sanitizeLayoutsForGrid,
} from "./layoutNormalization";
import type { CustomizationState } from "./types";

const stepDraftHistory = (
  state: CustomizationState,
  screenId: string,
  direction: "undo" | "redo",
): Partial<CustomizationState> | CustomizationState => {
  if (!state.isEditing) return state;
  const history = state.draftHistory[screenId];
  if (!history) return state;
  const sourceStack = direction === "undo" ? history.past : history.future;
  if (!sourceStack) return state;
  if (sourceStack.length === 0) return state;

  const previousLayouts = state.draftLayouts ?? state.layouts;
  const currentItems = previousLayouts[screenId] ?? [];
  const restoredItems = cloneLayoutItems(sourceStack[sourceStack.length - 1]);
  const nextMeasured = { ...state.measuredSpans };
  delete nextMeasured[screenId];

  const nextHistory =
    direction === "undo"
      ? {
          past: history.past.slice(0, -1),
          future: [...history.future, cloneLayoutItems(currentItems)],
        }
      : {
          past: [...history.past, cloneLayoutItems(currentItems)].slice(
            -MAX_DRAFT_HISTORY,
          ),
          future: history.future.slice(0, -1),
        };

  return {
    measuredSpans: nextMeasured,
    draftLayouts: { ...previousLayouts, [screenId]: restoredItems },
    draftHistory: { ...state.draftHistory, [screenId]: nextHistory },
  };
};

export const createCustomizationActions = (
  set: StoreSet,
  get: StoreGet,
): Omit<
  CustomizationState,
  | "layouts"
  | "gridResolution"
  | "draftLayouts"
  | "draftHistory"
  | "measuredSpans"
  | "isEditing"
> => ({
  beginEditing: () =>
    set((state) => ({
      isEditing: true,
      draftHistory: {},
      measuredSpans: {},
      draftLayouts: Object.fromEntries(
        Object.entries(state.layouts).map(([screenId, items]) => [
          screenId,
          cloneLayoutItems(items),
        ]),
      ),
    })),

  cancelEditing: () =>
    set({
      isEditing: false,
      draftLayouts: null,
      draftHistory: {},
      measuredSpans: {},
    }),

  undoDraft: (screenId) =>
    set((state) => stepDraftHistory(state, screenId, "undo")),

  redoDraft: (screenId) =>
    set((state) => stepDraftHistory(state, screenId, "redo")),

  saveEditing: () =>
    withLayoutWriteGate("CUSTOMIZE_SAVE", () =>
      set((state) => {
        const sanitized = state.draftLayouts
          ? sanitizeLayoutsForGrid(state.draftLayouts, state.gridResolution)
          : null;
        return {
          ...(sanitized ? { layouts: sanitized } : {}),
          draftLayouts: null,
          draftHistory: {},
          measuredSpans: {},
          isEditing: false,
        };
      }),
    ),

  resizeItem: (screenId, instanceId, size, widget) => {
    get().resizeGridItem(screenId, instanceId, size, widget);
  },

  ...createGridDraftActions(set, get),
  ...createItemLifecycleActions(set, get),
});
