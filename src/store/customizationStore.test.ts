import {
  createCustomizationStore,
  getCapabilityFamily,
  normalizePersistedLayouts,
} from "./customizationStore";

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
    const original = makeWidget("nutrition.old", "nutrition.overview", {
      defaultSize: "half",
    });
    const replacement = makeWidget("nutrition.new", "nutrition.overview.v2", {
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
    store.getState().addItem("home", original);
    expect(
      store.getState().resolveConflictAndAdd("home", replacement, "keep_both")
        .status,
    ).toBe("added");
    expect(store.getState().layouts.home).toHaveLength(2);
  });

  it("finds prefix conflicts across screens and supports adding to another screen", () => {
    const original = makeWidget("quotes.daily", "quotes.cards", {
      screenId: "home",
    });
    const candidate = makeWidget("quotes.weekly", "quotes.weekly", {
      screenId: "foods",
      targetScreens: ["home", "foods"],
    });
    const first = store.getState().addItem("home", original);
    expect(first.status).toBe("added");
    if (first.status !== "added") return;

    expect(store.getState().addItem("foods", candidate)).toMatchObject({
      status: "conflict",
      screenId: "home",
      item: { widgetId: "quotes.daily" },
    });
    expect(
      store
        .getState()
        .resolveConflictAndAdd(
          "foods",
          candidate,
          "another_screen",
          first.item.instanceId,
          "foods",
        ),
    ).toMatchObject({ status: "added" });
    expect(store.getState().layouts.home).toHaveLength(1);
    expect(store.getState().layouts.foods).toHaveLength(1);
  });

  it("replaces a matching widget on a different screen without moving its slot", () => {
    const original = makeWidget("wellness.week", "wellness.weekly", {
      screenId: "home",
      defaultSize: "half",
    });
    const candidate = makeWidget("wellness.day", "wellness.daily", {
      screenId: "foods",
      targetScreens: ["home", "foods"],
      defaultSize: "compact",
      supportedSizes: ["compact", "full"],
    });
    const first = store.getState().addItem("home", original);
    expect(first.status).toBe("added");
    if (first.status !== "added") return;
    store.getState().moveItem("home", first.item.instanceId, 0);

    const conflict = store.getState().addItem("foods", candidate);
    expect(conflict.status).toBe("conflict");
    if (conflict.status !== "conflict") return;
    const replaced = store
      .getState()
      .resolveConflictAndAdd(
        "foods",
        candidate,
        "replace",
        conflict.item.instanceId,
      );

    expect(replaced).toMatchObject({
      status: "added",
      item: { widgetId: "wellness.day", order: 0, size: "compact" },
    });
    expect(store.getState().layouts.foods ?? []).toEqual([]);
    if (replaced.status === "added") {
      store
        .getState()
        .rollbackReplacement("home", replaced.item.instanceId, conflict.item);
    }
    expect(store.getState().layouts.home).toEqual([first.item]);
  });

  it("leaves all layouts unchanged when a prefix conflict is cancelled", () => {
    const original = makeWidget("activity.old", "activity.week", {
      screenId: "home",
    });
    const candidate = makeWidget("activity.new", "activity.day", {
      screenId: "foods",
      targetScreens: ["foods"],
    });
    store.getState().addItem("home", original);
    const before = store.getState().layouts;

    expect(
      store.getState().resolveConflictAndAdd("foods", candidate, "cancel"),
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

    const repeated = store.getState().addItem("home", onlyFull);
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
    expect(store.getState().addItem("home", repeatable).status).toBe("added");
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
});
