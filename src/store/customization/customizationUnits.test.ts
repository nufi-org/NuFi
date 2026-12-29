import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import { createCustomizationStore } from "../customizationStore";
import {
  migratePersistedCustomizationState,
  normalizePersistedLayouts,
} from "./layoutNormalization";
import type { LayoutItem } from "./types";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  canWidgetBeRemoved,
  findPrefixConflict,
  getCapabilityFamily,
  isLockedItem,
  isSupportedOnScreen,
  resolveSupportedSize,
} from "./widgetCapabilities";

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

const makeBuiltin = (
  id: string,
  overrides: Partial<CustomizableWidget> = {},
): CustomizableWidget => ({
  id,
  titleKey: id,
  screenId: "home",
  capabilityPrefix: id,
  source: "builtin",
  deliveryTarget: "standalone_widget",
  renderKind: "dynamic_widget",
  sizing: {
    defaultSize: "full",
    supportedSizes: ["compact", "full"],
    resizable: true,
  },
  defaultSize: "full",
  supportedSizes: ["compact", "full"],
  capabilities: [],
  dataSources: [],
  allowMultipleInstances: false,
  locked: false,
  targetScreens: ["home"],
  ...overrides,
});

describe("widgetCapabilities", () => {
  it("evaluates move, resize, hide, remove, lock, and screen support rules", () => {
    const flexible = makeBuiltin("demo.flex");
    const singleSize = makeBuiltin("demo.fixed", {
      supportedSizes: ["full"],
      sizing: { defaultSize: "full", supportedSizes: ["full"], resizable: false },
    });
    const blockedByCapability = makeBuiltin("demo.cap", {
      capabilities: [
        "layout.move.disabled",
        "layout.resize.disabled",
        "layout.hide.disabled",
        "layout.remove.disabled",
      ],
    });
    const lockedItem: LayoutItem = {
      instanceId: "locked-1",
      widgetId: "custom.addon",
      capabilityPrefix: "custom",
      source: "addon",
      size: "full",
      visible: true,
      order: 0,
      locked: true,
    };

    expect(getCapabilityFamily("hydration.water.v1")).toBe("hydration");
    expect(getCapabilityFamily("standalone")).toBe("standalone");
    expect(resolveSupportedSize(flexible, "compact")).toBe("compact");
    expect(resolveSupportedSize(flexible, "invalid")).toBe("full");

    expect(canMoveWidget(flexible)).toBe(true);
    expect(canResizeWidget(flexible)).toBe(true);
    expect(canHideWidget(flexible)).toBe(true);
    expect(canRemoveWidget(flexible)).toBe(true);
    expect(canWidgetBeRemoved(flexible)).toBe(true);

    expect(canResizeWidget(singleSize)).toBe(false);
    expect(canMoveWidget(blockedByCapability)).toBe(false);
    expect(canResizeWidget(blockedByCapability)).toBe(false);
    expect(canHideWidget(blockedByCapability)).toBe(false);
    expect(canRemoveWidget(blockedByCapability)).toBe(false);

    expect(canResizeWidget(flexible, lockedItem)).toBe(false);
    expect(canMoveWidget(flexible, lockedItem)).toBe(false);
    expect(canHideWidget(flexible, lockedItem)).toBe(false);
    expect(canRemoveWidget(flexible, lockedItem)).toBe(false);
    expect(isLockedItem(lockedItem)).toBe(true);

    expect(isSupportedOnScreen("home", flexible)).toBe(true);
    expect(isSupportedOnScreen("profile", flexible)).toBe(false);

    const visibleMatch: LayoutItem = {
      ...lockedItem,
      instanceId: "vis-1",
      widgetId: "demo.existing",
      locked: false,
      visible: true,
    };
    const hiddenMatch: LayoutItem = {
      ...visibleMatch,
      instanceId: "hid-1",
      visible: false,
    };
    expect(findPrefixConflict([hiddenMatch], flexible)).toBeUndefined();
    expect(findPrefixConflict([hiddenMatch, visibleMatch], flexible)?.instanceId).toBe(
      "vis-1",
    );
  });
});

function assertSanitizedAddonLayout(
  normalized: ReturnType<typeof normalizePersistedLayouts>,
) {
  expect(normalized.foods).toHaveLength(1);
  expect(normalized.foods[0]).toMatchObject({
    widgetId: "custom.nutrition",
    size: "full",
    order: 0,
    row: 0,
    integration: { component: "addon.custom", presentation: "floating" },
  });
  expect(normalized.foods[0].sizing?.supportedSizes).toEqual(["compact"]);
  expect(normalized.foods[0].sizing?.columns).toEqual({ half: 9 });
  expect(normalized.foods[0].sizing?.minHeight).toBeUndefined();
}

function buildAddonLayoutFixture() {
  return {
    nutrition: [
      {
        instanceId: "addon-1",
        widgetId: "custom.nutrition",
        source: "addon",
        size: "invalid",
        visible: true,
        order: -5,
        row: -1,
        col: 0,
        colSpan: 9,
        sizing: {
          defaultSize: "compact",
          supportedSizes: ["compact", "bogus"],
          columns: { compact: 99, half: 9 },
          minHeight: -10,
        },
        integration: { component: "addon.custom", presentation: "floating" },
      },
    ],
  };
}

function assertMigratedLegacyHome(migrated: ReturnType<typeof migratePersistedCustomizationState>) {
  const migratedHome = migrated.layouts?.home as unknown as Record<string, unknown>[];
  expect(migratedHome.some((e) => e && e.widgetId === "navigation.meal_history")).toBe(true);
  expect(migratedHome.some((e) => e && e.widgetId === "addons_store.shortcut")).toBe(true);
  const overviewEntry = migratedHome.find((e) => e && e.instanceId === "existing-overview");
  expect(Number.isFinite(overviewEntry?.row)).toBe(true);
  expect(Number.isFinite(overviewEntry?.order)).toBe(true);
}

function buildLegacyV1State() {
  return {
    gridResolution: "standard",
    layouts: {
      home: [
        null,
        {
          instanceId: "existing-overview",
          widgetId: "calories_summary.overview",
          source: "builtin",
          row: Number.NaN,
          order: Number.NaN,
          visible: true,
        },
        {
          instanceId: "legacy-mic",
          widgetId: "voice_input.floating_mic",
          source: "builtin",
          row: 4,
          col: 0,
          rowSpan: 1,
        },
      ],
    },
  };
}

describe("normalizePersistedLayouts and legacy migration", () => {
  it("falls back cleanly on null, array, or corrupted screen payloads while keeping built-in defaults", () => {
    const fallbackFromNull = normalizePersistedLayouts(null);
    expect(Array.isArray(fallbackFromNull.home)).toBe(true);
    expect(fallbackFromNull.home.length).toBeGreaterThan(0);

    const fallbackFromCorruptHome = normalizePersistedLayouts({
      home: [null, 42, { widgetId: "   " }, { widgetId: "unknown.builtin", source: "builtin" }],
    });
    expect(fallbackFromCorruptHome.home.length).toBeGreaterThan(0);
    expect(
      fallbackFromCorruptHome.home.some(
        (item) => item.widgetId === "unknown.builtin",
      ),
    ).toBe(false);
  });

  it("canonicalizes screen aliases, sanitizes addon sizing, and migrates v1/v2 data safely", () => {
    const normalized = normalizePersistedLayouts(buildAddonLayoutFixture());
    assertSanitizedAddonLayout(normalized);
    const migrated = migratePersistedCustomizationState(buildLegacyV1State(), 1);
    assertMigratedLegacyHome(migrated);
  });
});

describe("customization store operations: move, hide, remove, reset, and NaN guards", () => {
  it("performs moveItem, toggleVisibility, removeItem, resetScreenToDefault, and resetAllLayouts cleanly", () => {
    const store = createCustomizationStore();
    const firstAddon = makeBuiltin("alpha.widget", {
      source: "addon",
      defaultSize: "compact",
      supportedSizes: ["compact", "half"],
    });
    const secondAddon = makeBuiltin("beta.widget", {
      source: "addon",
      defaultSize: "compact",
      supportedSizes: ["compact"],
    });

    store.setState({ layouts: { home: [] } });
    const addedA = store.getState().addItem("home", firstAddon);
    const addedB = store.getState().addItem("home", secondAddon);
    expect(addedA.status).toBe("added");
    expect(addedB.status).toBe("added");
    if (addedA.status !== "added" || addedB.status !== "added") return;

    // Move second item to order 0
    store.getState().moveItem("home", addedB.item.instanceId, 0);
    expect(store.getState().layouts.home[0].instanceId).toBe(
      addedB.item.instanceId,
    );

    // Toggle visibility twice
    store.getState().toggleVisibility("home", addedB.item.instanceId);
    expect(
      store
        .getState()
        .layouts.home.find((x) => x.instanceId === addedB.item.instanceId)
        ?.visible,
    ).toBe(false);
    store.getState().toggleVisibility("home", addedB.item.instanceId);
    expect(
      store
        .getState()
        .layouts.home.find((x) => x.instanceId === addedB.item.instanceId)
        ?.visible,
    ).toBe(true);

    // NaN measured span is clamped safely
    store.getState().setMeasuredItemSpan("home", addedA.item.instanceId, {
      colSpan: Number.NaN,
      rowSpan: Number.POSITIVE_INFINITY,
    });
    expect(
      store.getState().measuredSpans.home[addedA.item.instanceId],
    ).toEqual({ colSpan: 1, rowSpan: 1 });

    // Remove item
    store.getState().removeItem("home", addedA.item.instanceId);
    expect(store.getState().layouts.home).toHaveLength(1);

    // Reset screen and reset all restore default built-in layout
    store.getState().resetScreenToDefault("home");
    expect(store.getState().layouts.home.length).toBeGreaterThan(1);

    store.setState({ layouts: { home: [] } });
    store.getState().resetAllLayouts();
    expect(store.getState().layouts.home.length).toBeGreaterThan(1);
    expect(store.getState().measuredSpans).toEqual({});
  });
});
