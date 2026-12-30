import {
  createCustomizationStore,
  CUSTOMIZATION_LAYOUTS_STORAGE_KEY,
  clearCustomizationLayoutStorage,
  writeCustomizationStateToStorage,
} from "@/src/store/customizationStore";
import {
  getActiveLayoutWriteReason,
  isLayoutStorageWriteAllowed,
  withLayoutPersistenceLock,
  withLayoutWriteGate,
  type LayoutWriteReason,
} from "@/src/store/customization/layoutPersistenceLock";

type MockStorageState = {
  data: Map<string, string>;
  writes: { key: string; value: string; reason: string | null }[];
  removals: { key: string; reason: string | null }[];
};

const mockStorageState: MockStorageState = {
  data: new Map<string, string>(),
  writes: [],
  removals: [],
};

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock("@/src/storage", () => {
  const mockLock = jest.requireActual(
    "../layoutPersistenceLock",
  ) as typeof import("../layoutPersistenceLock");
  return {
    __esModule: true,
    default: {
      getItem: (key: string) => mockStorageState.data.get(key),
      setItem: (key: string, value: string) => {
        mockStorageState.data.set(key, value);
        mockStorageState.writes.push({
          key,
          value,
          reason: mockLock.getActiveLayoutWriteReason(),
        });
      },
      removeItem: (key: string) => {
        mockStorageState.data.delete(key);
        mockStorageState.removals.push({
          key,
          reason: mockLock.getActiveLayoutWriteReason(),
        });
      },
    },
  };
});

jest.mock("@/src/screens/customization/builtInRegistry", () => ({
  CUSTOMIZATION_SCREENS: [{ id: "home" }],
  canonicalizeBuiltinWidgetId: (id: string) => id,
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
      id: "builtin.home.default",
      titleKey: "builtin.title",
      capabilityPrefix: "home.default",
      source: "builtin",
      screenId: "home",
      defaultSize: "full",
      supportedSizes: ["full"],
      locked: false,
      sizing: {
        defaultSize: "full",
        supportedSizes: ["full"],
        resizable: false,
      },
      capabilities: [],
      dataSources: [],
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

type Store = ReturnType<typeof createCustomizationStore>;

const makeWidget = (id: string, capabilityPrefix: string) => ({
  id,
  titleKey: id,
  capabilityPrefix,
  source: "addon" as const,
  screenId: "home" as const,
  deliveryTarget: "standalone_widget" as const,
  renderKind: "static_widget" as const,
  defaultSize: "compact" as const,
  supportedSizes: ["compact" as const, "half" as const],
  sizing: {
    defaultSize: "compact" as const,
    supportedSizes: ["compact" as const, "half" as const],
    resizable: true,
  },
  capabilities: [],
  dataSources: [],
  allowMultipleInstances: true,
  locked: false,
});

const persistedState = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    state: {
      layouts: {
        home: [
          {
            instanceId: "home-default",
            widgetId: "builtin.home.default",
            capabilityPrefix: "home.default",
            source: "builtin",
            size: "full",
            visible: true,
            order: 0,
            locked: false,
            row: 0,
            col: 0,
            colSpan: 18,
            rowSpan: 2,
          },
        ],
      },
      gridResolution: "standard",
      ...overrides,
    },
    version: 3,
  });

const createHydratedStore = (): Store => createCustomizationStore();

describe("customization layout write gate", () => {
  beforeEach(() => {
    mockStorageState.data.clear();
    mockStorageState.writes = [];
    mockStorageState.removals = [];
  });

  it("requires an active typed reason outside persistence locks", () => {
    expect(isLayoutStorageWriteAllowed()).toBe(false);
    expect(getActiveLayoutWriteReason()).toBeNull();

    const reasons: LayoutWriteReason[] = [
      "CUSTOMIZE_SAVE",
      "CLEAR_LOGS",
      "RESET_SCREEN",
      "FACTORY_RESET",
    ];
    for (const reason of reasons) {
      withLayoutWriteGate(reason, () => {
        expect(isLayoutStorageWriteAllowed()).toBe(true);
        expect(getActiveLayoutWriteReason()).toBe(reason);
        withLayoutPersistenceLock(() => {
          expect(isLayoutStorageWriteAllowed()).toBe(false);
        });
      });
    }
    expect(isLayoutStorageWriteAllowed()).toBe(false);
  });

  it("blocks implicit persist writes during hydration, version migration, and draft-only actions", () => {
    mockStorageState.data.set(CUSTOMIZATION_LAYOUTS_STORAGE_KEY, persistedState());
    const hydrated = createHydratedStore();
    expect(hydrated.getState().layouts.home).toHaveLength(1);
    expect(mockStorageState.writes).toHaveLength(0);

    if (__DEV__) {
      expect(Object.isFrozen(hydrated.getState().layouts)).toBe(true);
      expect(Object.isFrozen(hydrated.getState().layouts.home)).toBe(true);
      expect(Object.isFrozen(hydrated.getState().layouts.home[0])).toBe(true);
    }

    const rawV2 = persistedState();
    const rawV2Version2 = rawV2.replace('"version":3', '"version":2');
    mockStorageState.data.set(CUSTOMIZATION_LAYOUTS_STORAGE_KEY, rawV2Version2);
    const migrated = createHydratedStore();
    expect(migrated.getState().layouts.home).toHaveLength(1);
    expect(mockStorageState.writes).toHaveLength(0);
    expect(mockStorageState.removals).toHaveLength(0);
    expect(mockStorageState.data.get(CUSTOMIZATION_LAYOUTS_STORAGE_KEY)).toBe(
      rawV2Version2,
    );

    const widget = makeWidget("addon.card", "addon.card");
    hydrated.getState().beginEditing();
    hydrated.getState().addItem("home", widget);
    hydrated.getState().moveGridItem("home", "home-default", 2, 3);
    hydrated.getState().setMeasuredItemSpan("home", "home-default", {
      colSpan: 4,
      rowSpan: 2,
    });
    hydrated.getState().undoDraft("home");
    hydrated.getState().redoDraft("home");
    hydrated.getState().sanitizeDraftLayouts();
    hydrated.getState().cancelEditing();
    expect(mockStorageState.writes).toHaveLength(0);

    expect(() =>
      withLayoutPersistenceLock(() =>
        withLayoutWriteGate("CUSTOMIZE_SAVE", () =>
          writeCustomizationStateToStorage(
            hydrated.getState().layouts,
            "standard",
            "CUSTOMIZE_SAVE",
          ),
        ),
      ),
    ).not.toThrow();
    expect(mockStorageState.writes).toHaveLength(0);
  });

  it("writes saved layouts only through explicit typed gates with expected reasons", () => {
    mockStorageState.data.set(CUSTOMIZATION_LAYOUTS_STORAGE_KEY, persistedState());
    const store = createHydratedStore();
    const widget = makeWidget("addon.card", "addon.card");

    store.getState().beginEditing();
    expect(mockStorageState.writes).toHaveLength(0);
    store.getState().addItem("home", widget);
    expect(mockStorageState.writes).toHaveLength(0);
    store.getState().saveEditing();
    expect(mockStorageState.writes).toHaveLength(1);
    expect(mockStorageState.writes[0]).toMatchObject({
      key: CUSTOMIZATION_LAYOUTS_STORAGE_KEY,
      reason: "CUSTOMIZE_SAVE",
    });
    const savedAfterEdit = mockStorageState.data.get(
      CUSTOMIZATION_LAYOUTS_STORAGE_KEY,
    );
    expect(savedAfterEdit).toContain("addon.card");

    store.getState().resetScreenToDefault("home");
    expect(mockStorageState.writes).toHaveLength(2);
    expect(mockStorageState.writes[1]?.reason).toBe("RESET_SCREEN");

    store.getState().resetAllLayouts();
    expect(mockStorageState.writes).toHaveLength(3);
    expect(mockStorageState.writes[2]?.reason).toBe("FACTORY_RESET");

    writeCustomizationStateToStorage(
      store.getState().layouts,
      store.getState().gridResolution,
      "CLEAR_LOGS",
    );
    expect(mockStorageState.writes).toHaveLength(4);
    expect(mockStorageState.writes[3]?.reason).toBe("CLEAR_LOGS");

    clearCustomizationLayoutStorage("FACTORY_RESET");
    expect(mockStorageState.removals).toEqual([
      {
        key: CUSTOMIZATION_LAYOUTS_STORAGE_KEY,
        reason: "FACTORY_RESET",
      },
    ]);
    expect(
      mockStorageState.data.has(CUSTOMIZATION_LAYOUTS_STORAGE_KEY),
    ).toBe(false);
  });
});
