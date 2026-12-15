import {
  createCustomizationStore,
  getCapabilityFamily,
  normalizePersistedLayouts,
} from "./customizationStore";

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

jest.mock("@/src/screens/customization/builtInRegistry", () => ({
  CUSTOMIZATION_SCREENS: [{ id: "home" }],
  canonicalizeBuiltinWidgetId: (id: string) =>
    id === "home.dailyTargets" ? "builtin.protected" : id,
  normalizeCustomizationScreen: (id: string) => id,
  createDefaultLayout: () => [
    {
      instanceId: "home-default",
      widgetId: "builtin.home.default",
      capabilityPrefix: "home.default",
      source: "builtin",
      size: "full",
      visible: true,
      order: 0,
      locked: false,
    },
  ],
  getBuiltInWidgets: () => [
    {
      id: "builtin.protected",
      capabilityPrefix: "settings.protected",
      source: "builtin",
      defaultSize: "full",
      supportedSizes: ["full"],
      locked: true,
    },
  ],
  getWidgetSize: (
    widget: { defaultSize: string; supportedSizes: string[] },
    requested: string,
  ) =>
    widget.supportedSizes.includes(requested)
      ? requested
      : widget.supportedSizes.includes(widget.defaultSize)
        ? widget.defaultSize
        : widget.supportedSizes[0],
}));

const makeWidget = (
  id: string,
  capabilityPrefix: string,
  options: {
    defaultSize?: "compact" | "half" | "full";
    supportedSizes?: ("compact" | "half" | "full")[];
    allowMultipleInstances?: boolean;
    locked?: boolean;
    screenId?: string;
    targetScreens?: string[];
  } = {},
) => ({
  id,
  titleKey: id,
  screenId: options.screenId ?? "home",
  capabilityPrefix,
  source: "addon" as const,
  deliveryTarget: "standalone_widget" as const,
  renderKind: "static_widget" as const,
  sizing: {
    defaultSize: options.defaultSize ?? "full",
    supportedSizes: options.supportedSizes ?? ["compact", "half", "full"],
    resizable:
      (options.supportedSizes ?? ["compact", "half", "full"]).length > 1,
  },
  defaultSize: options.defaultSize ?? "full",
  supportedSizes: options.supportedSizes ?? ["compact", "half", "full"],
  capabilities: [],
  dataSources: [],
  allowMultipleInstances: options.allowMultipleInstances ?? false,
  locked: options.locked ?? false,
  ...(options.targetScreens ? { targetScreens: options.targetScreens } : {}),
});

describe("customization layouts", () => {
  let store: ReturnType<typeof createCustomizationStore>;

  beforeEach(() => {
    store = createCustomizationStore();
    store.setState({ layouts: { home: [] } });
  });

  it("matches the capability family before the first dot", () => {
    expect(getCapabilityFamily("nutrition.summary.v2")).toBe("nutrition");
    expect(getCapabilityFamily("local")).toBe("local");
  });

  it("supports replacement or keeping both on a prefix conflict", () => {
    const original = makeWidget("nutrition.old", "legacy.summary", {
      defaultSize: "half",
    });
    const replacement = makeWidget("nutrition.new", "different.capability", {
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });

    const first = store.getState().addItem("home", original);
    expect(first.status).toBe("added");
    if (first.status !== "added") return;
    store
      .getState()
      .resizeItem("home", first.item.instanceId, "half", original);

    expect(store.getState().addItem("home", replacement)).toMatchObject({
      status: "conflict",
      item: { widgetId: "nutrition.old" },
    });
    const replaced = store
      .getState()
      .resolveConflictAndAdd(
        "home",
        replacement,
        "replace",
        first.item.instanceId,
      );
    expect(replaced).toMatchObject({
      status: "added",
      item: { widgetId: "nutrition.new", order: 0, size: "compact" },
    });

    store.setState({ layouts: { home: [] } });
    const existing = store.getState().addItem("home", original);
    expect(existing.status).toBe("added");
    if (existing.status !== "added") return;
    const both = store.getState().resolveConflictAndAdd(
      "home",
      replacement,
      "keep_both",
      existing.item.instanceId,
    );
    expect(both.status).toBe("added");
    expect(store.getState().layouts.home).toHaveLength(2);
    if (both.status === "added") expect(both.item.col).toBe(10);
  });

  it("checks ID prefixes only against visible items on the target screen", () => {
    const original = makeWidget("quotes.daily", "quotes.cards", {
      screenId: "home",
    });
    const candidate = makeWidget("quotes.weekly", "quotes.weekly", {
      screenId: "foods",
      targetScreens: ["home", "foods"],
    });
    const first = store.getState().addItem("home", original);
    expect(first.status).toBe("added");
    expect(store.getState().addItem("foods", candidate).status).toBe("added");
    expect(store.getState().layouts.home).toHaveLength(1);
    expect(store.getState().layouts.foods).toHaveLength(1);

    if (first.status !== "added") return;
    store.getState().toggleVisibility("home", first.item.instanceId);
    const sameScreen = makeWidget("quotes.monthly", "unrelated.capability", {
      screenId: "home",
    });
    expect(store.getState().addItem("home", sameScreen).status).toBe("added");
  });

  it("hydrates already-persisted widgets without showing user conflict prompts", () => {
    const first = makeWidget("weather.current", "weather.current");
    const second = makeWidget("weather.forecast", "weather.forecast");
    expect(store.getState().addItem("home", first).status).toBe("added");
    expect(
      store.getState().addItem("home", second, {
        checkPrefixConflict: false,
      }).status,
    ).toBe("added");
    expect(store.getState().layouts.home).toHaveLength(2);
  });

  it("moves a replacement to the nearest free slot when its size no longer fits", () => {
    const original = makeWidget("wellness.week", "legacy.week", {
      defaultSize: "half",
      supportedSizes: ["half"],
    });
    const blocker = makeWidget("nutrition.meals", "meals.list", {
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });
    const replacement = makeWidget("wellness.day", "another.capability", {
      defaultSize: "full",
      supportedSizes: ["full"],
    });
    const first = store.getState().addItem("home", original);
    store.getState().addItem("home", blocker);
    if (first.status !== "added") return;
    const conflict = store.getState().addItem("home", replacement);
    expect(conflict.status).toBe("conflict");
    if (conflict.status !== "conflict") return;
    const replaced = store.getState().resolveConflictAndAdd(
      "home",
      replacement,
      "replace",
      conflict.item.instanceId,
    );
    expect(replaced.status).toBe("added");
    if (replaced.status === "added") {
      expect(replaced.item).toMatchObject({ row: 1, col: 0, size: "full" });
    }
  });

  it("leaves all layouts unchanged when a prefix conflict is cancelled", () => {
    const original = makeWidget("activity.old", "activity.week", {
      screenId: "home",
    });
    const candidate = makeWidget("activity.new", "activity.day", {
      screenId: "home",
    });
    store.getState().addItem("home", original);
    const before = store.getState().layouts;

    expect(
      store.getState().resolveConflictAndAdd("home", candidate, "cancel"),
    ).toEqual({ status: "cancelled" });
    expect(store.getState().layouts).toEqual(before);
  });

  it("allows repeated instances while enforcing supported sizes and default restoration", () => {
    const onlyFull = makeWidget("layout.wide", "layout.wide", {
      defaultSize: "full",
      supportedSizes: ["full"],
    });
    const added = store.getState().addItem("home", onlyFull);
    expect(added.status).toBe("added");
    if (added.status !== "added") return;

    const repeatedConflict = store.getState().addItem("home", onlyFull);
    expect(repeatedConflict.status).toBe("conflict");
    const repeated = store.getState().resolveConflictAndAdd(
      "home",
      onlyFull,
      "keep_both",
      added.item.instanceId,
    );
    expect(repeated.status).toBe("added");
    if (repeated.status !== "added") return;
    expect(repeated.item.instanceId).not.toBe(added.item.instanceId);
    store
      .getState()
      .resizeItem("home", added.item.instanceId, "compact", onlyFull);
    expect(store.getState().layouts.home[0].size).toBe("full");

    store.getState().removeItem("home", added.item.instanceId);
    store.getState().resetScreenToDefault("home");
    expect(store.getState().layouts.home).toEqual([
      expect.objectContaining({ widgetId: "builtin.home.default", order: 0 }),
    ]);

    const repeatable = makeWidget("quotes.daily", "quotes.daily", {
      allowMultipleInstances: true,
    });
    expect(store.getState().addItem("home", repeatable).status).toBe("added");
    expect(store.getState().addItem("home", repeatable).status).toBe("conflict");
    expect(
      store.getState().resolveConflictAndAdd(
        "home",
        repeatable,
        "keep_both",
      ).status,
    ).toBe("added");
  });

  it("does not allow protected built-ins to be hidden or removed", () => {
    const protectedItem = {
      instanceId: "protected",
      widgetId: "builtin.protected",
      capabilityPrefix: "settings.protected",
      source: "builtin" as const,
      size: "full" as const,
      visible: true,
      order: 0,
    };
    store.setState({ layouts: { home: [protectedItem] } });

    store.getState().removeItem("home", protectedItem.instanceId);
    store.getState().toggleVisibility("home", protectedItem.instanceId);
    expect(store.getState().layouts.home).toEqual([protectedItem]);
  });

  it("normalizes legacy widget ids and restores locked settings during hydration", () => {
    const layouts = normalizePersistedLayouts({
      home: [
        {
          instanceId: "legacy-settings",
          widgetId: "home.dailyTargets",
          capabilityPrefix: "old.settings",
          source: "builtin",
          size: "compact",
          visible: false,
          order: 0,
        },
        {
          instanceId: "old-removed",
          widgetId: "old.removed",
          source: "builtin",
          size: "full",
          visible: true,
          order: 1,
        },
      ],
    });

    expect(layouts.home).toEqual([
      expect.objectContaining({
        widgetId: "builtin.protected",
        capabilityPrefix: "settings.protected",
        size: "full",
        visible: true,
        locked: true,
      }),
    ]);
  });

  it("migrates persisted 4-column spans to the expanded grid", () => {
    const layouts = normalizePersistedLayouts({
      home: [
        {
          instanceId: "legacy-full",
          widgetId: "weather.current",
          source: "addon",
          size: "full",
          visible: true,
          order: 0,
          row: 0,
          col: 0,
          colSpan: 4,
          rowSpan: 1,
        },
        {
          instanceId: "protected",
          widgetId: "builtin.protected",
          source: "builtin",
          size: "full",
          visible: true,
          order: 1,
        },
      ],
    });

    expect(layouts.home[0]).toMatchObject({
      widgetId: "weather.current",
      size: "full",
      colSpan: 18,
    });
  });

  it("keeps edits in draft until save and supports discard", () => {
    const original = {
      instanceId: "draft-item",
      widgetId: "quotes.daily",
      capabilityPrefix: "quotes.daily",
      source: "addon" as const,
      size: "full" as const,
      visible: true,
      order: 0,
      row: 0,
      col: 0,
      colSpan: 4,
      rowSpan: 1,
    };
    store.setState({ layouts: { home: [original] } });

    store.getState().beginEditing();
    store.getState().removeItem("home", original.instanceId);
    expect(store.getState().layouts.home).toEqual([original]);
    expect(store.getState().draftLayouts?.home).toEqual([]);

    store.getState().cancelEditing();
    expect(store.getState().layouts.home).toEqual([original]);

    store.getState().beginEditing();
    store.getState().removeItem("home", original.instanceId);
    store.getState().saveEditing();
    expect(store.getState().layouts.home).toEqual([]);
  });

  it("resets only the selected screen in the draft until save", () => {
    const savedItem = {
      instanceId: "saved-item",
      widgetId: "quotes.daily",
      capabilityPrefix: "quotes.daily",
      source: "addon" as const,
      size: "full" as const,
      visible: true,
      order: 0,
    };
    const otherScreenItem = {
      ...savedItem,
      instanceId: "other-screen-item",
      widgetId: "foods.item",
    };
    store.setState({
      layouts: { home: [savedItem], foods: [otherScreenItem] },
    });

    store.getState().beginEditing();
    store.getState().resetDraftScreen("home");

    expect(store.getState().layouts.home).toEqual([savedItem]);
    expect(store.getState().draftLayouts?.home).toEqual([
      expect.objectContaining({ widgetId: "builtin.home.default" }),
    ]);
    expect(store.getState().draftLayouts?.foods).toEqual([otherScreenItem]);
  });

  it("removes an uninstalled add-on from saved and draft layouts on every screen", () => {
    const addonItem = {
      instanceId: "addon-instance",
      widgetId: "weather.current",
      capabilityPrefix: "weather.current",
      source: "addon" as const,
      size: "full" as const,
      visible: true,
      order: 0,
    };
    const hiddenAddonItem = {
      ...addonItem,
      instanceId: "hidden-addon-instance",
      visible: false,
    };
    const builtinItem = {
      ...addonItem,
      instanceId: "builtin-instance",
      widgetId: "builtin.home.default",
      source: "builtin" as const,
    };
    store.setState({
      layouts: {
        home: [addonItem, builtinItem],
        foods: [hiddenAddonItem],
      },
    });
    store.getState().beginEditing();
    store.getState().removeAddonFromLayouts("weather.current");

    expect(store.getState().layouts).toEqual({
      home: [builtinItem],
      foods: [],
    });
    expect(store.getState().draftLayouts).toEqual({
      home: [builtinItem],
      foods: [],
    });
  });

  it("allows adjacent placement and gives a dragged item priority by pushing overlaps down", () => {
    const first = makeWidget("quotes.daily", "quotes.daily", {
      defaultSize: "compact",
      supportedSizes: ["compact", "half", "full"],
    });
    const second = makeWidget("hydration.daily", "hydration.daily", {
      defaultSize: "compact",
      supportedSizes: ["compact", "half", "full"],
    });
    store.getState().beginEditing();
    const one = store.getState().addItem("home", first);
    const two = store.getState().addItem("home", second);
    expect(one.status).toBe("added");
    expect(two.status).toBe("added");
    if (one.status !== "added" || two.status !== "added") return;

    // Move second directly adjacent to first along col=4 boundary (first occupies col 0..4)
    expect(
      store.getState().moveGridItem("home", two.item.instanceId, 0, 4, second),
    ).toBe(true);
    expect(
      store
        .getState()
        .draftLayouts?.home.find(
          (item) => item.instanceId === two.item.instanceId,
        ),
    ).toEqual(expect.objectContaining({ row: 0, col: 4, colSpan: 4 }));

    // Dropping second directly onto (0, 0) keeps it there and pushes the first item down.
    expect(
      store.getState().moveGridItem("home", two.item.instanceId, 0, 0, second),
    ).toBe(true);
    expect(
      store
        .getState()
        .draftLayouts?.home.find(
          (item) => item.instanceId === two.item.instanceId,
        ),
    ).toEqual(expect.objectContaining({ row: 0, col: 0, colSpan: 4 }));
    expect(
      store
        .getState()
        .draftLayouts?.home.find(
          (item) => item.instanceId === one.item.instanceId,
        ),
    ).toEqual(
      expect.objectContaining({
        row: (one.item.row ?? 0) + (one.item.rowSpan ?? 1),
        col: 0,
      }),
    );

    // The dragged item can also be placed at an overlapping column without being deflected.
    expect(
      store.getState().moveGridItem("home", two.item.instanceId, 0, 3, second),
    ).toBe(true);
    expect(
      store
        .getState()
        .draftLayouts?.home.find(
          (item) => item.instanceId === two.item.instanceId,
        ),
    ).toEqual(expect.objectContaining({ row: 0, col: 3, colSpan: 4 }));
  });

  it("sanitizes draft layouts before committing them", () => {
    const item = makeWidget("sanitize.item", "sanitize.item", {
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });
    const added = store.getState().addItem("home", item);
    expect(added.status).toBe("added");
    if (added.status !== "added") return;
    store.getState().beginEditing();
    store.setState({
      draftLayouts: {
        home: [
          { ...added.item, row: -4, col: 99, colSpan: 4, rowSpan: 1 },
          {
            ...added.item,
            instanceId: "overlap",
            row: -2,
            col: 99,
            colSpan: 4,
            rowSpan: 2,
            order: 1,
          },
        ],
      },
    });

    store.getState().sanitizeDraftLayouts();
    const sanitized = store.getState().draftLayouts?.home ?? [];
    expect(sanitized[0]).toEqual(
      expect.objectContaining({ row: 0, col: 14, colSpan: 4, rowSpan: 1 }),
    );
    expect(sanitized[1]).toEqual(
      expect.objectContaining({ row: 1, col: 14, colSpan: 4, rowSpan: 2 }),
    );

    store.getState().saveEditing();
    expect(store.getState().layouts.home).toEqual(sanitized);
    expect(store.getState().isEditing).toBe(false);
  });

  it("persists grid resolution changes and proportionally rescales then sanitizes layouts", () => {
    const compact = makeWidget("resone.item", "resone.item", {
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });
    const first = store.getState().addItem("home", compact);
    const second = store.getState().addItem(
      "home",
      makeWidget("restwo.item", "restwo.item", {
        defaultSize: "compact",
        supportedSizes: ["compact"],
      }),
    );
    expect(first.status).toBe("added");
    expect(second.status).toBe("added");
    if (first.status !== "added" || second.status !== "added") return;
    store.setState({
      layouts: {
        home: [
          { ...first.item, sizing: undefined, row: 2, col: 3, rowSpan: 2, colSpan: 4 },
          { ...second.item, sizing: undefined, row: 2, col: 4, rowSpan: 2, colSpan: 4 },
        ],
      },
    });

    store.getState().setGridResolution("highPrecision");
    expect(store.getState().gridResolution).toBe("highPrecision");
    expect(store.getState().layouts.home).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          instanceId: first.item.instanceId,
          row: 4,
          col: 6,
          rowSpan: 4,
          colSpan: 8,
        }),
        expect.objectContaining({
          instanceId: second.item.instanceId,
          row: 8,
          col: 8,
          rowSpan: 4,
          colSpan: 8,
        }),
      ]),
    );

    store.getState().setGridResolution("standard");
    expect(store.getState().gridResolution).toBe("standard");
    const [rescaledFirst, rescaledSecond] = store.getState().layouts.home;
    expect(rescaledFirst).toEqual(
      expect.objectContaining({ row: 2, col: 3, rowSpan: 2, colSpan: 4 }),
    );
    expect(rescaledSecond.row).toBeGreaterThan(rescaledFirst.row!);
  });

  it("uses measured rendered spans in moveGridItem so open space does not shift other items", () => {
    const oversized = {
      ...makeWidget("oversized.banner", "oversized.banner", {
        defaultSize: "full",
        supportedSizes: ["full"],
      }),
      sizing: {
        defaultSize: "full" as const,
        supportedSizes: ["full" as const],
        resizable: false,
        minHeight: 120,
      },
    };
    const compact = makeWidget("compact.card", "compact.card", {
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });
    const first = store.getState().addItem("home", oversized);
    const second = store.getState().addItem("home", compact);
    expect(first.status).toBe("added");
    expect(second.status).toBe("added");
    if (first.status !== "added" || second.status !== "added") return;

    store.getState().beginEditing();
    const draftBefore = store.getState().draftLayouts?.home;

    // Actual rendered banner is only 2 rows tall (instead of manual minHeight 5 rows)
    store.getState().setMeasuredItemSpan("home", first.item.instanceId, {
      colSpan: 18,
      rowSpan: 2,
    });
    // Updating measured spans must not dirty draftLayouts before an actual edit
    expect(store.getState().draftLayouts?.home).toEqual(draftBefore);

    // Moving compact card directly below the rendered 2-row banner (at row 2) leaves banner untouched at row 0
    expect(
      store.getState().moveGridItem("home", second.item.instanceId, 2, 0, compact),
    ).toBe(true);
    const updatedBanner = store
      .getState()
      .draftLayouts?.home.find((entry) => entry.instanceId === first.item.instanceId);
    const updatedCompact = store
      .getState()
      .draftLayouts?.home.find((entry) => entry.instanceId === second.item.instanceId);
    expect(updatedBanner?.row).toBe(0);
    expect(updatedCompact?.row).toBe(2);
  });

  it("tracks draft undo/redo history, ignores no-ops, and clears redo when editing after undo", () => {
    const first = makeWidget("alpha.one", "alpha.one", {
      defaultSize: "compact",
      supportedSizes: ["compact", "half"],
    });
    const second = makeWidget("beta.two", "beta.two", {
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });
    const addedFirst = store.getState().addItem("home", first);
    const addedSecond = store.getState().addItem("home", second);
    expect(addedFirst.status).toBe("added");
    expect(addedSecond.status).toBe("added");
    if (addedFirst.status !== "added" || addedSecond.status !== "added") return;

    store.getState().beginEditing();
    expect(store.getState().draftHistory.home).toBeUndefined();

    // No-op move at boundary (already at 0,0) does not create undo/redo steps
    store.getState().moveGridItem("home", addedFirst.item.instanceId, 0, 0, first);
    expect(store.getState().draftHistory.home).toBeUndefined();

    // Step 1: move second item
    store.getState().moveGridItem("home", addedSecond.item.instanceId, 1, 2, second);
    expect(store.getState().draftHistory.home.past).toHaveLength(1);
    expect(store.getState().draftHistory.home.future).toHaveLength(0);

    // Step 2: resize first item
    store.getState().resizeGridItem("home", addedFirst.item.instanceId, "half", first);
    expect(store.getState().draftHistory.home.past).toHaveLength(2);
    expect(store.getState().draftHistory.home.future).toHaveLength(0);

    // Undo Step 2
    store.getState().undoDraft("home");
    expect(store.getState().draftHistory.home.past).toHaveLength(1);
    expect(store.getState().draftHistory.home.future).toHaveLength(1);
    expect(
      store
        .getState()
        .draftLayouts?.home.find((e) => e.instanceId === addedFirst.item.instanceId)
        ?.size,
    ).toBe("compact");

    // Redo Step 2 restores it
    store.getState().redoDraft("home");
    expect(store.getState().draftHistory.home.past).toHaveLength(2);
    expect(store.getState().draftHistory.home.future).toHaveLength(0);
    expect(
      store
        .getState()
        .draftLayouts?.home.find((e) => e.instanceId === addedFirst.item.instanceId)
        ?.size,
    ).toBe("half");

    // Undo Step 2 again, then make a new edit -> future (redo stack) must clear
    store.getState().undoDraft("home");
    expect(store.getState().draftHistory.home.future).toHaveLength(1);

    store.getState().moveGridItem("home", addedSecond.item.instanceId, 2, 4, second);
    expect(store.getState().draftHistory.home.future).toHaveLength(0);
    expect(store.getState().draftHistory.home.past).toHaveLength(2);

    // Undo all steps back to initial state
    store.getState().undoDraft("home");
    store.getState().undoDraft("home");
    expect(store.getState().draftHistory.home.past).toHaveLength(0);
    expect(store.getState().draftHistory.home.future).toHaveLength(2);

    // Resetting draft screen is also undoable, and exiting clears history
    store.getState().resetDraftScreen("home");
    expect(store.getState().draftHistory.home.past).toHaveLength(1);
    expect(store.getState().draftHistory.home.future).toHaveLength(0);
    store.getState().undoDraft("home");
    expect(store.getState().draftLayouts?.home).toHaveLength(2);

    store.getState().saveEditing();
    expect(store.getState().draftHistory).toEqual({});
  });
});
