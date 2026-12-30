import {
  CUSTOMIZATION_SCREENS,
  createDefaultLayout,
  getBuiltInWidgets,
} from "@/src/screens/customization/builtInRegistry";
import { cloneLayoutItems, defaultLayouts } from "@/src/store/customization/layoutItems";
import {
  withLayoutPersistenceLock,
  type LayoutWriteReason,
} from "@/src/store/customization/layoutPersistenceLock";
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

export const getScreenLayoutUndoKey = (
  ...args: [screenId: string]
): LayoutUndoKey => {
  const [screenId] = args;
  return `undoSnapshot:screen:${screenId}`;
};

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

const buildDefaultScreenItems = ({
  screenId,
  gridResolution,
}: {
  screenId: string;
  gridResolution: CustomizationState["gridResolution"];
}): LayoutItem[] => {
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

const persistCurrentCustomization = (
  reason: LayoutWriteReason,
): { failed: number; error?: string } => {
  try {
    const state = useCustomizationStore.getState();
    writeCustomizationStateToStorage(
      state.layouts,
      state.gridResolution,
      reason,
    );
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error: error instanceof Error ? error.message : "layout_persist_failed",
    };
  }
};

export const isScreenLayoutCustomized = (
  ...args: [
    screenId: string,
    state?: Pick<CustomizationState, "layouts" | "gridResolution">,
  ]
): boolean => {
  const [screenId, state = useCustomizationStore.getState()] = args;
  if (!CUSTOMIZATION_SCREENS.some((screen) => screen.id === screenId)) {
    return false;
  }
  const current = state.layouts[screenId] ?? [];
  const defaults = buildDefaultScreenItems({
    screenId,
    gridResolution: state.gridResolution,
  });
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

const writeUndoSnapshot = ({
  key,
  layouts,
  scope,
  screenId,
}: {
  key: LayoutUndoKey;
  layouts: Record<string, LayoutItem[]>;
  scope: LayoutUndoSnapshot["scope"];
  screenId?: string;
}): { failed: number; error?: string } => {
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

const parseUndoLayouts = (
  rawLayouts: Record<string, unknown>,
):
  | { layouts: Record<string, LayoutItem[]> }
  | { error: string } => {
  const layouts: Record<string, LayoutItem[]> = {};
  for (const [screenId, items] of Object.entries(rawLayouts)) {
    if (!isValidLayoutList(items)) {
      return { error: "invalid_undo_layouts" };
    }
    layouts[screenId] = items;
  }
  return { layouts };
};

const parseUndoSnapshot = (
  parsed: unknown,
):
  | { snapshot: LayoutUndoSnapshot }
  | { error: string } => {
  if (!isRecord(parsed)) return { error: "invalid_undo_snapshot" };
  if (!isRecord(parsed.layouts)) return { error: "invalid_undo_snapshot" };
  const layoutsResult = parseUndoLayouts(parsed.layouts);
  if ("error" in layoutsResult) return layoutsResult;
  const scope: LayoutUndoSnapshot["scope"] =
    parsed.scope === "globalLayout" ? "globalLayout" : "screen";
  const screenId =
    typeof parsed.screenId === "string" ? parsed.screenId : undefined;
  const createdAt =
    typeof parsed.createdAt === "string" ? parsed.createdAt : "";
  return {
    snapshot: {
      version: 1,
      scope,
      screenId,
      createdAt,
      layouts: layoutsResult.layouts,
    },
  };
};

const readUndoSnapshot = ({
  key,
}: {
  key: LayoutUndoKey;
}): {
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
    const result = parseUndoSnapshot(parsed);
    if ("error" in result) {
      return { skipped: 0, failed: 1, error: result.error };
    }
    return { snapshot: result.snapshot, skipped: 0, failed: 0 };
  } catch (error) {
    return {
      skipped: 0,
      failed: 1,
      error: error instanceof Error ? error.message : "invalid_undo_snapshot",
    };
  }
};

const clearUndoSnapshot = ({
  key,
}: {
  key: LayoutUndoKey;
}): { failed: number } => {
  try {
    Storage.removeItem(key);
    return { failed: 0 };
  } catch {
    return { failed: 1 };
  }
};

const outcomeFromFailure = ({
  failed,
  error,
}: {
  failed: number;
  error?: string;
}): DataOperationOutcome =>
  createOutcome({
    failed,
    errors: error ? [error] : undefined,
  });

const createUndoClearedOutcome = (
  cleared: { failed: number },
): DataOperationOutcome =>
  createOutcome({
    undone: true,
    failed: cleared.failed,
    ...(cleared.failed > 0 ? { errors: ["undo_snapshot_clear_failed"] } : {}),
  });

const finalizeUndoRestore = ({
  restoredLayouts,
  undoKey,
  reason,
}: {
  restoredLayouts: Record<string, LayoutItem[]>;
  undoKey: LayoutUndoKey;
  reason: LayoutWriteReason;
}): DataOperationOutcome => {
  const applied = applyLayoutsAndPersist(restoredLayouts, {}, reason);
  if (applied.failed > 0) return outcomeFromFailure(applied);
  return createUndoClearedOutcome(clearUndoSnapshot({ key: undoKey }));
};

const applyLayoutsAndPersist = (
  nextLayouts: Record<string, LayoutItem[]>,
  nextMeasuredSpans: CustomizationState["measuredSpans"] | undefined,
  reason: LayoutWriteReason,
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
  return persistCurrentCustomization(reason);
};

export const resetScreenLayoutToDefault = (
  ...args: [screenId: string]
): DataOperationOutcome => {
  const [screenId] = args;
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
  const undoWrite = writeUndoSnapshot({
    key: getScreenLayoutUndoKey(screenId),
    layouts: { [screenId]: currentScreenLayout },
    scope: "screen",
    screenId,
  });
  if (undoWrite.failed > 0) {
    return outcomeFromFailure(undoWrite);
  }

  const defaultItems = buildDefaultScreenItems({
    screenId,
    gridResolution: state.gridResolution,
  });
  const nextLayouts = {
    ...cloneLayoutsMap(state.layouts),
    [screenId]: defaultItems,
  };
  const nextMeasured = { ...state.measuredSpans };
  delete nextMeasured[screenId];
  const applied = applyLayoutsAndPersist(
    nextLayouts,
    nextMeasured,
    "RESET_SCREEN",
  );
  return createOutcome({
    failed: applied.failed,
    ...(applied.error ? { errors: [applied.error] } : {}),
  });
};

export const resetAllLayoutsWithUndo = (
  reason: LayoutWriteReason = "FACTORY_RESET",
): DataOperationOutcome => {
  prepareForDataMutation();
  const state = useCustomizationStore.getState();
  const undoWrite = writeUndoSnapshot({
    key: GLOBAL_LAYOUT_UNDO_KEY,
    layouts: state.layouts,
    scope: "globalLayout",
  });
  if (undoWrite.failed > 0) {
    return outcomeFromFailure(undoWrite);
  }
  const nextLayouts = defaultLayouts(state.gridResolution);
  const applied = applyLayoutsAndPersist(nextLayouts, {}, reason);
  return createOutcome({
    failed: applied.failed,
    ...(applied.error ? { errors: [applied.error] } : {}),
  });
};

const readGlobalUndoSnapshot = ():
  | { outcome: DataOperationOutcome }
  | { snapshot: LayoutUndoSnapshot } => {
  const read = readUndoSnapshot({ key: GLOBAL_LAYOUT_UNDO_KEY });
  if (read.failed > 0) return { outcome: outcomeFromFailure(read) };
  if (read.skipped > 0) return { outcome: createOutcome({ skipped: 1 }) };
  if (!read.snapshot) return { outcome: createOutcome({ skipped: 1 }) };
  if (read.snapshot.scope !== "globalLayout") {
    return { outcome: createOutcome({ skipped: 1 }) };
  }
  return { snapshot: read.snapshot };
};

export const undoGlobalLayoutReset = (): DataOperationOutcome => {
  prepareForDataMutation();
  const restored = readGlobalUndoSnapshot();
  if ("outcome" in restored) return restored.outcome;
  return finalizeUndoRestore({
    restoredLayouts: cloneLayoutsMap(restored.snapshot.layouts),
    undoKey: GLOBAL_LAYOUT_UNDO_KEY,
    reason: "FACTORY_RESET",
  });
};

const readScreenUndoSnapshot = (
  ...args: [screenId: string]
):
  | { outcome: DataOperationOutcome }
  | { snapshot: LayoutUndoSnapshot } => {
  const [screenId] = args;
  const read = readUndoSnapshot({ key: getScreenLayoutUndoKey(screenId) });
  if (read.failed > 0) return { outcome: outcomeFromFailure(read) };
  if (read.skipped > 0) return { outcome: createOutcome({ skipped: 1 }) };
  if (!read.snapshot) return { outcome: createOutcome({ skipped: 1 }) };
  if (read.snapshot.scope !== "screen") {
    return { outcome: createOutcome({ skipped: 1 }) };
  }
  if (read.snapshot.screenId !== screenId) {
    return { outcome: createOutcome({ skipped: 1 }) };
  }
  return { snapshot: read.snapshot };
};

export const undoLayoutAction = (
  ...args: [screenId?: string]
): DataOperationOutcome => {
  const [screenId] = args;
  prepareForDataMutation();
  if (!screenId) return undoGlobalLayoutReset();
  const restored = readScreenUndoSnapshot(screenId);
  if ("outcome" in restored) return restored.outcome;
  const restoredItems = restored.snapshot.layouts[screenId];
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
  const applied = applyLayoutsAndPersist(
    nextLayouts,
    nextMeasured,
    "RESET_SCREEN",
  );
  if (applied.failed > 0) return outcomeFromFailure(applied);
  const cleared = clearUndoSnapshot({
    key: getScreenLayoutUndoKey(screenId),
  });
  return createUndoClearedOutcome(cleared);
};

export const hasUndoSnapshot = (
  ...args: [screenId?: string]
): boolean => {
  const [screenId] = args;
  const key = screenId ? getScreenLayoutUndoKey(screenId) : GLOBAL_LAYOUT_UNDO_KEY;
  try {
    const raw = Storage.getItem(key);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return matchesUndoSnapshotScope({ parsed, screenId });
  } catch {
    return false;
  }
};

const matchesUndoSnapshotScope = ({
  parsed,
  screenId,
}: {
  parsed: unknown;
  screenId?: string;
}): boolean => {
  if (!isRecord(parsed)) return false;
  if (!isRecord(parsed.layouts)) return false;
  if (!screenId) return parsed.scope === "globalLayout";
  if (parsed.scope !== "screen") return false;
  return parsed.screenId === screenId;
};

const parsePersonalLayoutEntry = (
  entry: unknown,
): { savedAt: string; items: LayoutItem[] } | null => {
  if (!isRecord(entry)) return null;
  if (typeof entry.savedAt !== "string") return null;
  if (!isValidLayoutList(entry.items)) return null;
  return { savedAt: entry.savedAt, items: entry.items };
};

const parsePersonalLayoutSnapshots = (
  parsed: unknown,
): PersonalLayoutSnapshots | null => {
  if (!isRecord(parsed)) return null;
  if (!isRecord(parsed.screens)) return null;
  if (parsed.version !== 1) return null;
  const screens: PersonalLayoutSnapshots["screens"] = {};
  for (const [screenId, entry] of Object.entries(parsed.screens)) {
    const parsedEntry = parsePersonalLayoutEntry(entry);
    if (!parsedEntry) continue;
    screens[screenId] = parsedEntry;
  }
  return { version: 1, screens };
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
    const store = parsePersonalLayoutSnapshots(parsed);
    if (!store) return { store: empty, failed: 1 };
    return { store, failed: 0 };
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
  ...args: [screenId: string]
): DataOperationOutcome => {
  const [screenId] = args;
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
  ...args: [screenId: string]
): DataOperationOutcome => {
  const [screenId] = args;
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
  const applied = applyLayoutsAndPersist(
    nextLayouts,
    nextMeasured,
    "CUSTOMIZE_SAVE",
  );
  return createOutcome({
    failed: applied.failed,
    ...(applied.error ? { errors: [applied.error] } : {}),
  });
};

export const getPersonalLayoutSnapshotInfo = (
  ...args: [screenId: string]
): { savedAt: string } | null => {
  const [screenId] = args;
  const { store } = readPersonalLayoutSnapshots();
  return store.screens[screenId] ?? null;
};

export const getUndoSnapshotOptions = () => ({
  screen: hasUndoSnapshot(),
  global: hasUndoSnapshot(undefined),
});
