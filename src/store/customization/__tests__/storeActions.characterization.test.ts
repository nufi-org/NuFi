import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import { createCustomizationStore } from "../../customizationStore";
import { GRID_RESOLUTIONS } from "@/src/utils/layoutGrid";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: () => undefined,
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

const makeWidget = (
  id: string,
  overrides: Partial<CustomizableWidget> = {},
): CustomizableWidget => {
  const sizing = {
    defaultSize: "compact" as const,
    supportedSizes: ["compact", "half", "full"] as ("compact" | "half" | "full")[],
    resizable: true,
    minHeight: 48,
    ...overrides.sizing,
  };
  return {
    id,
    titleKey: `widgets.${id}`,
    descriptionKey: `widgets.${id}.desc`,
    capabilityPrefix: overrides.capabilityPrefix ?? id,
    source: "addon",
    targetScreens: ["home", "profile"],
    defaultSize: sizing.defaultSize,
    supportedSizes: sizing.supportedSizes,
    resizable: sizing.resizable,
    sizing,
    ...overrides,
  } as CustomizableWidget;
};

const requireAdded = <T extends { status: string }>(
  result: T,
): Extract<T, { status: "added" }> => {
  expect(result.status).toBe("added");
  if (result.status !== "added") throw new Error("expected added status");
  return result as Extract<T, { status: "added" }>;
};

const makeLargeReplacementWidget = () =>
  makeWidget("addon.large", {
    capabilityPrefix: "cap.large",
    defaultSize: "full",
    supportedSizes: ["full"],
    sizing: {
      defaultSize: "full",
      supportedSizes: ["full"],
      resizable: false,
      minHeight: 48,
    },
  });

const seedConflictScenario = (
  store: ReturnType<typeof createCustomizationStore>,
) => {
  const wA = makeWidget("addon.alpha", { capabilityPrefix: "cap.shared" });
  const wB = makeWidget("addon.beta", { capabilityPrefix: "cap.shared" });
  const wBlocker = makeWidget("addon.blocker", { capabilityPrefix: "cap.blocker" });
  const unsupported = makeWidget("addon.nope", { targetScreens: ["profile"] });
  expect(store.getState().addItem("home", unsupported)).toEqual({
    status: "unsupported_screen",
  });
  const addedA = requireAdded(
    store.getState().addItem("home", wA, {
      row: 20,
      col: 0,
      size: "compact",
      checkPrefixConflict: false,
    }),
  );
  requireAdded(
    store.getState().addItem("home", wBlocker, {
      row: 20,
      col: 4,
      size: "compact",
      checkPrefixConflict: false,
    }),
  );
  expect(store.getState().addItem("home", wB).status).toBe("conflict");
  expect(store.getState().resolveConflictAndAdd("home", wB, "cancel")).toEqual({
    status: "cancelled",
  });
  expect(
    store
      .getState()
      .resolveConflictAndAdd("home", wB, "another_screen", undefined, "home"),
  ).toEqual(expect.objectContaining({ status: "added" }));
  return { addedA };
};

describe("storeActions characterization", () => {
  it("handles addItem validation, conflict strategies, replaceItem overlap relocation, and rollback undo/redo parity", () => {
    const store = createCustomizationStore();
    store.getState().beginEditing();
    const { addedA } = seedConflictScenario(store);
    const replaced = requireAdded(
      store
        .getState()
        .replaceItem("home", addedA.item.instanceId, makeLargeReplacementWidget()),
    );
    expect(replaced.item.colSpan).toBe(18);
    expect(replaced.item.row).not.toBe(20);
    const historyBeforeRollback = store.getState().draftHistory.home?.past.length ?? 0;
    store
      .getState()
      .rollbackReplacement("home", replaced.item.instanceId, addedA.item);
    const afterRollback = store.getState().draftLayouts?.home ?? [];
    expect(afterRollback.some((i) => i.instanceId === addedA.item.instanceId)).toBe(true);
    expect(
      afterRollback.some((i) => i.instanceId === replaced.item.instanceId),
    ).toBe(false);
    expect(store.getState().draftHistory.home?.past.length).toBe(
      historyBeforeRollback + 1,
    );
    store.getState().undoDraft("home");
    const afterUndo = store.getState().draftLayouts?.home ?? [];
    expect(afterUndo.some((i) => i.instanceId === replaced.item.instanceId)).toBe(true);
    store.getState().redoDraft("home");
    const afterRedo = store.getState().draftLayouts?.home ?? [];
    expect(afterRedo.some((i) => i.instanceId === addedA.item.instanceId)).toBe(true);
  });

  it("blocks resizeGridItem on overlaps (including measured spans) and clears measured span on success", () => {
    const store = createCustomizationStore();
    store.getState().beginEditing();

    const wLeft = makeWidget("left.card", { capabilityPrefix: "left.widget" });
    const wRight = makeWidget("right.card", { capabilityPrefix: "right.widget" });

    const left = store.getState().addItem("home", wLeft, {
      row: 24,
      col: 0,
      size: "compact",
    });
    const right = store.getState().addItem("home", wRight, {
      row: 24,
      col: 5,
      size: "compact",
    });
    expect(left.status).toBe("added");
    expect(right.status).toBe("added");
    if (left.status !== "added" || right.status !== "added") return;

    store.getState().setMeasuredItemSpan("home", right.item.instanceId, {
      colSpan: 99,
      rowSpan: 2,
    });
    expect(store.getState().measuredSpans.home?.[right.item.instanceId]).toEqual({
      colSpan: GRID_RESOLUTIONS.standard.columns,
      rowSpan: 2,
    });

    // Growing left from compact (4 cols) to half (10 cols) overlaps right at col 5.
    expect(
      store.getState().resizeGridItem("home", left.item.instanceId, "half", wLeft),
    ).toBe(false);

    // Growing right to half (10 cols) succeeds and clears its measured span entry.
    store.getState().setMeasuredItemSpan("home", left.item.instanceId, {
      colSpan: 4,
      rowSpan: 2,
    });
    expect(
      store.getState().resizeGridItem("home", right.item.instanceId, "half", wRight),
    ).toBe(true);
    expect(store.getState().measuredSpans.home?.[right.item.instanceId]).toBeUndefined();
    expect(
      store
        .getState()
        .draftLayouts?.home?.find((i) => i.instanceId === right.item.instanceId)?.size,
    ).toBe("half");
  });

  it("enforces edit mode for moveGridItem/applyGridMove, pushes neighbors, and preserves reset/sanitize parity", () => {
    const store = createCustomizationStore();
    const wA = makeWidget("ma.card", { capabilityPrefix: "ma.widget" });
    const wB = makeWidget("mb.card", { capabilityPrefix: "mb.widget" });

    expect(store.getState().moveGridItem("home", "missing", 0, 0, wA)).toBe(false);
    expect(
      store.getState().applyGridMove("home", "missing", 0, 0, [], undefined, wA),
    ).toBe(false);

    store.getState().beginEditing();
    const a = requireAdded(
      store.getState().addItem("home", wA, { row: 20, col: 0, size: "compact" }),
    );
    const b = requireAdded(
      store.getState().addItem("home", wB, { row: 20, col: 4, size: "compact" }),
    );

    const aRow = a.item.row ?? 0;
    const aCol = a.item.col ?? 0;
    expect(
      store.getState().moveGridItem("home", b.item.instanceId, aRow, aCol, wB),
    ).toBe(true);
    const afterMoveA = store
      .getState()
      .draftLayouts?.home?.find((i) => i.instanceId === a.item.instanceId);
    expect(afterMoveA?.row).toBeGreaterThan(aRow);

    expect(
      store.getState().applyGridMove(
        "home",
        b.item.instanceId,
        aRow + 2,
        aCol,
        [{ instanceId: a.item.instanceId, row: aRow + 6, col: aCol }],
        { colSpan: 4, rowSpan: 2 },
        wB,
      ),
    ).toBe(true);
    expect(
      store
        .getState()
        .draftLayouts?.home?.find((i) => i.instanceId === a.item.instanceId)?.row,
    ).toBe(aRow + 6);

    store.getState().setGridResolution("highPrecision");
    expect(store.getState().gridResolution).toBe("highPrecision");
    expect(store.getState().draftHistory).toEqual({});

    store.getState().sanitizeDraftLayouts();
    expect(store.getState().draftLayouts?.home).toBeDefined();

    store.getState().resetDraftScreen("home");
    expect(store.getState().measuredSpans.home).toBeUndefined();

    store.getState().removeAddonFromLayouts("ma.card");
    store.getState().saveEditing();
    expect(store.getState().isEditing).toBe(false);
    expect(store.getState().draftLayouts).toBeNull();
  });
});
