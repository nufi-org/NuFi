import {
  CUSTOMIZATION_SCREENS,
  createDefaultLayout,
  getBuiltInWidgets,
} from "@/src/screens/customization/builtInRegistry";
import { cloneLayoutItems, defaultLayouts } from "@/src/store/customization/layoutItems";
import { withLayoutPersistenceLock } from "@/src/store/customization/layoutPersistenceLock";
import type { CustomizationState, LayoutItem } from "@/src/store/customization/types";
import {
  useCustomizationStore,
  writeCustomizationStateToStorage,
} from "@/src/store/customizationStore";
import Storage from "@/src/storage";
import { getGridDimensions, normalizeGridLayout } from "@/src/utils/layoutGrid";
import type { DataOperationOutcome } from "./types";
import { createOutcome } from "./types";
import { prepareForDataMutation } from "./raceGuard";

export const PERSONAL_LAYOUT_SNAPSHOTS_KEY = "PERSONAL_LAYOUT_SNAPSHOTS" as const;
export const LAYOUT_UNDO_PREFIX = "undoSnapshot:" as const;

export type LayoutUndoKey =
  | `undoSnapshot:screen:${string}`
  | "undoSnapshot:globalLayout";

export const getScreenLayoutUndoKey = (screenId: string): LayoutUndoKey =>
  `undoSnapshot:screen:${screenId}`;

export const GLOBAL_LAYOUT_UNDO_KEY = "undoSnapshot:globalLayout" as const;

interface LayoutUndoSnapshot {
  version: 1;
  scope: "screen" | "globalLayout";
  screenId?: string;
  createdAt: string;
  layouts: Record<string, LayoutItem[]>;
}

interface PersonalLayoutSnapshots {
  version: 1;
  screens: Record<
    string,
    { savedAt: string; items: LayoutItem[] }
  >;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isValidLayoutList = (value: unknown): value is LayoutItem[] =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      isRecord(item) &&
      typeof item.instanceId === "string" &&
      typeof item.widgetId === "string",
  );

const cloneLayoutsMap = (
  layouts: Record<string, LayoutItem[]>,
): Record<string, LayoutItem[]> =>
  Object.fromEntries(
    Object.entries(layouts).map(([screenId, items]) => [
      screenId,
      cloneLayoutItems(items),
    ]),
  );

const buildDefaultScreenItems = (
  screenId: string,
  gridResolution: CustomizationState["gridResolution"],
): LayoutItem[] => {
  const grid = getGridDimensions(gridResolution);
  const widgetMap = new Map(
    getBuiltInWidgets(screenId).map((widget) => [widget.id, widget]),
  );
  return normalizeGridLayout(
    createDefaultLayout(screenId, grid),
    widgetMap,
    grid,
  );
};

const persistCurrentCustomization = (): { failed: number; error?: string } => {
  try {
    const state = useCustomizationStore.getState();
    writeCustomizationStateToStorage(state.layouts, state.gridResolution);
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error: error instanceof Error ? error.message : "layout_persist_failed",
    };
  }
};

export const isScreenLayoutCustomized = (
  screenId: string,
  state: Pick<CustomizationState, "layouts" | "gridResolution"> =
    useCustomizationStore.getState(),
): boolean => {
  if (!CUSTOMIZATION_SCREENS.some((screen) => screen.id === screenId)) {
    return false;
  }
  const current = state.layouts[screenId] ?? [];
  const defaults = buildDefaultScreenItems(screenId, state.gridResolution);
  return JSON.stringify(current) !== JSON.stringify(defaults);
};

export const getLayoutScreenOptions = (
  state: Pick<CustomizationState, "layouts" | "gridResolution"> =
    useCustomizationStore.getState(),
) =>
  CUSTOMIZATION_SCREENS.map((screen) => ({
    id: screen.id,
    titleKey: screen.titleKey,
    overridden: isScreenLayoutCustomized(screen.id, state),
    hasPersonalSnapshot: Boolean(
      readPersonalLayoutSnapshots().store.screens[screen.id],
    ),
  }));

const writeUndoSnapshot = (
  key: LayoutUndoKey,
  layouts: Record<string, LayoutItem[]>,
  scope: LayoutUndoSnapshot["scope"],
  screenId?: string,
): { failed: number; error?: string } => {
  const snapshot: LayoutUndoSnapshot = {
    version: 1,
    scope,
    ...(screenId ? { screenId } : {}),
    createdAt: new Date().toISOString(),
    layouts: cloneLayoutsMap(layouts),
  };
  try {
    Storage.setItem(key, JSON.stringify(snapshot));
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error: error instanceof Error ? error.message : "undo_snapshot_write_failed",
    };
  }
};

const readUndoSnapshot = (
  key: LayoutUndoKey,
): {
  snapshot?: LayoutUndoSnapshot;
  skipped: number;
  failed: number;
  error?: string;
} => {
  let raw: string | undefined;
  try {
    raw = Storage.getItem(key);
  } catch (error) {
    return {
      skipped: 0,
      failed: 1,
      error: error instanceof Error ? error.message : "undo_snapshot_read_failed",
    };
  }
  if (!raw) return { skipped: 1, failed: 0 };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.layouts)) {
      return { skipped: 0, failed: 1, error: "invalid_undo_snapshot" };
    }
    const layouts: Record<string, LayoutItem[]> = {};
    for (const [screenId, items] of Object.entries(parsed.layouts)) {
      if (!isValidLayoutList(items)) {
        return { skipped: 0, failed: 1, error: "invalid_undo_layouts" };
      }
      layouts[screenId] = items;
    }
    return {
      snapshot: {
        version: 1,
        scope: parsed.scope === "globalLayout" ? "globalLayout" : "screen",
        screenId:
          typeof parsed.screenId === "string" ? parsed.screenId : undefined,
        createdAt:
          typeof parsed.createdAt === "string" ? parsed.createdAt : "",
        layouts,
      },
      skipped: 0,
      failed: 0,
    };
  } catch (error) {
    return {
      skipped: 0,
      failed: 1,
      error: error instanceof Error ? error.message : "invalid_undo_snapshot",
    };
  }
};

const clearUndoSnapshot = (key: LayoutUndoKey): { failed: number } => {
  try {
    Storage.removeItem(key);
    return { failed: 0 };
  } catch {
    return { failed: 1 };
  }
};

const applyLayoutsAndPersist = (
  nextLayouts: Record<string, LayoutItem[]>,
  nextMeasuredSpans?: CustomizationState["measuredSpans"],
): { failed: number; error?: string } => {
  try {
    withLayoutPersistenceLock(() => {
      useCustomizationStore.setState({
        layouts: nextLayouts,
        draftLayouts: null,
        draftHistory: {},
        measuredSpans: nextMeasuredSpans ?? {},
        isEditing: false,
      });
    });
  } catch (error) {
    return {
      failed: 1,
      error: error instanceof Error ? error.message : "layout_apply_failed",
    };
  }
  return persistCurrentCustomization();
};

export const resetScreenLayoutToDefault = (
  screenId: string,
): DataOperationOutcome => {
  prepareForDataMutation();
  const screenExists = CUSTOMIZATION_SCREENS.some(
    (screen) => screen.id === screenId,
  );
  if (!screenExists) {
    return createOutcome({ skipped: 1 });
  }
  const state = useCustomizationStore.getState();
  const currentScreenLayout = cloneLayoutItems(
    state.layouts[screenId] ?? [],
  );
  const undoWrite = writeUndoSnapshot(
    getScreenLayoutUndoKey(screenId),
    { [screenId]: currentScreenLayout },
    "screen",
    screenId,
  );
  if (undoWrite.failed > 0) {
    return createOutcome({
      failed: undoWrite.failed,
      errors: undoWrite.error ? [undoWrite.error] : undefined,
    });
  }

  const defaultItems = buildDefaultScreenItems(screenId, state.gridResolution);
  const nextLayouts = {
    ...cloneLayoutsMap(state.layouts),
    [screenId]: defaultItems,
  };
  const nextMeasured = { ...state.measuredSpans };
  delete nextMeasured[screenId];
  const applied = applyLayoutsAndPersist(nextLayouts, nextMeasured);
  return createOutcome({
    failed: applied.failed,
    ...(applied.error ? { errors: [applied.error] } : {}),
  });
};

export const resetAllLayoutsWithUndo = (): DataOperationOutcome => {
  prepareForDataMutation();
  const state = useCustomizationStore.getState();
  const undoWrite = writeUndoSnapshot(
    GLOBAL_LAYOUT_UNDO_KEY,
    state.layouts,
    "globalLayout",
  );
  if (undoWrite.failed > 0) {
    return createOutcome({
      failed: undoWrite.failed,
      errors: undoWrite.error ? [undoWrite.error] : undefined,
    });
  }
  const nextLayouts = defaultLayouts(state.gridResolution);
  const applied = applyLayoutsAndPersist(nextLayouts, {});
  return createOutcome({
    failed: applied.failed,
    ...(applied.error ? { errors: [applied.error] } : {}),
  });
};

export const undoGlobalLayoutReset = (): DataOperationOutcome => {
  prepareForDataMutation();
  const read = readUndoSnapshot(GLOBAL_LAYOUT_UNDO_KEY);
  if (read.failed > 0) {
    return createOutcome({
      failed: read.failed,
      errors: read.error ? [read.error] : undefined,
    });
  }
  if (!read.snapshot || read.skipped > 0) {
    return createOutcome({ skipped: 1 });
  }
  if (read.snapshot.scope !== "globalLayout") {
    return createOutcome({ skipped: 1 });
  }
  const restoredLayouts = cloneLayoutsMap(read.snapshot.layouts);
  const applied = applyLayoutsAndPersist(restoredLayouts, {});
  if (applied.failed > 0) {
    return createOutcome({
      failed: applied.failed,
      errors: applied.error ? [applied.error] : undefined,
    });
  }
  const cleared = clearUndoSnapshot(GLOBAL_LAYOUT_UNDO_KEY);
  return createOutcome({
    undone: true,
    failed: cleared.failed,
    ...(cleared.failed > 0 ? { errors: ["undo_snapshot_clear_failed"] } : {}),
  });
};

export const undoLayoutAction = (
  screenId?: string,
): DataOperationOutcome => {
  prepareForDataMutation();
  if (!screenId) return undoGlobalLayoutReset();
  const key = getScreenLayoutUndoKey(screenId);
  const read = readUndoSnapshot(key);
  if (read.failed > 0) {
    return createOutcome({
      failed: read.failed,
      errors: read.error ? [read.error] : undefined,
    });
  }
  if (!read.snapshot || read.skipped > 0) {
    return createOutcome({ skipped: 1 });
  }
  if (
    read.snapshot.scope !== "screen" ||
    read.snapshot.screenId !== screenId
  ) {
    return createOutcome({ skipped: 1 });
  }
  const restoredItems = read.snapshot.layouts[screenId];
  if (!Array.isArray(restoredItems)) {
    return createOutcome({ skipped: 1 });
  }

  const state = useCustomizationStore.getState();
  const nextLayouts = {
    ...cloneLayoutsMap(state.layouts),
    [screenId]: cloneLayoutItems(restoredItems),
  };
  const nextMeasured = { ...state.measuredSpans };
  delete nextMeasured[screenId];
  const applied = applyLayoutsAndPersist(nextLayouts, nextMeasured);
  if (applied.failed > 0) {
    return createOutcome({
      failed: applied.failed,
      errors: applied.error ? [applied.error] : undefined,
    });
  }
  const cleared = clearUndoSnapshot(key);
  return createOutcome({
    undone: true,
    failed: cleared.failed,
    ...(cleared.failed > 0 ? { errors: ["undo_snapshot_clear_failed"] } : {}),
  });
};

export const hasUndoSnapshot = (screenId?: string): boolean => {
  const key = screenId ? getScreenLayoutUndoKey(screenId) : GLOBAL_LAYOUT_UNDO_KEY;
  try {
    const raw = Storage.getItem(key);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return (
      isRecord(parsed) &&
      isRecord(parsed.layouts) &&
      (screenId
        ? parsed.scope === "screen" && parsed.screenId === screenId
        : parsed.scope === "globalLayout")
    );
  } catch {
    return false;
  }
};

const readPersonalLayoutSnapshots = (): {
  store: PersonalLayoutSnapshots;
  failed: number;
} => {
  const empty: PersonalLayoutSnapshots = { version: 1, screens: {} };
  try {
    const raw = Storage.getItem(PERSONAL_LAYOUT_SNAPSHOTS_KEY);
    if (!raw) return { store: empty, failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      !isRecord(parsed.screens) ||
      parsed.version !== 1
    ) {
      return { store: empty, failed: 1 };
    }
    const screens: PersonalLayoutSnapshots["screens"] = {};
    for (const [screenId, entry] of Object.entries(parsed.screens)) {
      if (
        !isRecord(entry) ||
        typeof entry.savedAt !== "string" ||
        !isValidLayoutList(entry.items)
      ) {
        continue;
      }
      screens[screenId] = {
        savedAt: entry.savedAt,
        items: entry.items,
      };
    }
    return { store: { version: 1, screens }, failed: 0 };
  } catch {
    return { store: empty, failed: 1 };
  }
};

const writePersonalLayoutSnapshots = (
  store: PersonalLayoutSnapshots,
): { failed: number; error?: string } => {
  try {
    Storage.setItem(PERSONAL_LAYOUT_SNAPSHOTS_KEY, JSON.stringify(store));
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error:
        error instanceof Error
          ? error.message
          : "personal_layout_snapshot_write_failed",
    };
  }
};

export const savePersonalLayoutSnapshot = (
  screenId: string,
): DataOperationOutcome => {
  if (!CUSTOMIZATION_SCREENS.some((screen) => screen.id === screenId)) {
    return createOutcome({ skipped: 1 });
  }
  const state = useCustomizationStore.getState();
  const items = state.layouts[screenId] ?? [];
  const { store, failed: readFailed } = readPersonalLayoutSnapshots();
  if (readFailed > 0) {
    return createOutcome({ failed: readFailed });
  }
  const nextStore: PersonalLayoutSnapshots = {
    version: 1,
    screens: {
      ...store.screens,
      [screenId]: {
        savedAt: new Date().toISOString(),
        items: cloneLayoutItems(items),
      },
    },
  };
  const write = writePersonalLayoutSnapshots(nextStore);
  return createOutcome({
    failed: write.failed,
    ...(write.error ? { errors: [write.error] } : {}),
  });
};

export const restorePersonalLayoutSnapshot = (
  screenId: string,
): DataOperationOutcome => {
  prepareForDataMutation();
  const { store, failed: readFailed } = readPersonalLayoutSnapshots();
  if (readFailed > 0) {
    return createOutcome({ failed: readFailed });
  }
  const snapshot = store.screens[screenId];
  if (!snapshot) return createOutcome({ skipped: 1 });

  const state = useCustomizationStore.getState();
  const nextLayouts = {
    ...cloneLayoutsMap(state.layouts),
    [screenId]: cloneLayoutItems(snapshot.items),
  };
  const nextMeasured = { ...state.measuredSpans };
  delete nextMeasured[screenId];
  const applied = applyLayoutsAndPersist(nextLayouts, nextMeasured);
  return createOutcome({
    failed: applied.failed,
    ...(applied.error ? { errors: [applied.error] } : {}),
  });
};

export const getPersonalLayoutSnapshotInfo = (
  screenId: string,
): { savedAt: string } | null => {
  const { store } = readPersonalLayoutSnapshots();
  return store.screens[screenId] ?? null;
};

export const getUndoSnapshotOptions = () => ({
  screen: hasUndoSnapshot(),
  global: hasUndoSnapshot(undefined),
});
