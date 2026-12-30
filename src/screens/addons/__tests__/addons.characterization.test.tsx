import React from "react";
import { Alert, AppState } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import AddonsStoreScreen from "../index";
import { loadCatalogItems, useAddonsStoreController } from "../catalogActions";

const mockRouterPush = jest.fn();
const mockRouterBack = jest.fn();
let mockLanguage = "en";
let mockDir: "rtl" | "ltr" = "ltr";

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockRouterPush,
    back: mockRouterBack,
  }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && "name" in params
        ? `${key}:${String(params.name)}`
        : params && "progress" in params
          ? `${key}:${String(params.progress)}`
          : key,
    i18n: {
      language: mockLanguage,
      resolvedLanguage: mockLanguage,
      dir: () => mockDir,
    },
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    Ionicons: Object.assign(
      (props: Record<string, unknown>) => mockReact.createElement("Ionicons", props),
      { glyphMap: { "cube-outline": 1, "nutrition-outline": 1, "star-outline": 1 } },
    ),
  };
});

jest.mock("../../../utils/scaling", () => ({
  useProportionalScale: () => ({
    scale: (v: number) => v,
    responsiveSize: (v: number) => v,
  }),
}));

jest.mock("../../../i18n/addonTranslations", () => ({
  useAddonTranslator: () => ({
    t: (key: string) => (key === "internetRequired" ? "" : key),
  }),
}));

const mockLoadLiveAddonCatalog = jest.fn();
const mockGetCachedAddonCatalog = jest.fn();
const mockGetCachedAddonDefinition = jest.fn();
const mockFetchAddonDefinitionWithMetadata = jest.fn();
const mockGetInstalledAddons = jest.fn();
const mockGetInstalledStandaloneWidgets = jest.fn();
const mockGetAddonScreenPlacements = jest.fn();
const mockDownloadAddon = jest.fn();
const mockRemoveAddon = jest.fn();
const mockAddStandaloneAddonToScreen = jest.fn();
const mockRemoveStandaloneAddonFromScreen = jest.fn();

jest.mock("../../../utils/addonManager", () => ({
  ADDON_CATALOG_URL: "https://store.example.test/catalog.json",
  loadLiveAddonCatalog: (...args: unknown[]) => mockLoadLiveAddonCatalog(...args),
  getCachedAddonCatalog: (...args: unknown[]) => mockGetCachedAddonCatalog(...args),
  getCachedAddonDefinition: (...args: unknown[]) =>
    mockGetCachedAddonDefinition(...args),
  fetchAddonDefinitionWithMetadata: (...args: unknown[]) =>
    mockFetchAddonDefinitionWithMetadata(...args),
  getInstalledAddons: (...args: unknown[]) => mockGetInstalledAddons(...args),
  getInstalledStandaloneWidgets: (...args: unknown[]) =>
    mockGetInstalledStandaloneWidgets(...args),
  getAddonScreenPlacements: (...args: unknown[]) =>
    mockGetAddonScreenPlacements(...args),
  downloadAddon: (...args: unknown[]) => mockDownloadAddon(...args),
  removeAddon: (...args: unknown[]) => mockRemoveAddon(...args),
  addStandaloneAddonToScreen: (...args: unknown[]) =>
    mockAddStandaloneAddonToScreen(...args),
  removeStandaloneAddonFromScreen: (...args: unknown[]) =>
    mockRemoveStandaloneAddonFromScreen(...args),
  normalizeAddonScreenId: (id: string) => id || "home",
  resolveAddonDefaultScreen: (w: { defaultScreen?: string }) =>
    w.defaultScreen ?? "home",
  resolveAddonDeliveryTarget: (addon: { deliveryTarget?: string }) =>
    addon.deliveryTarget ?? "standalone_widget",
}));

const mockProbeStoreConnectivity = jest.fn();
const mockEnqueuePendingOfflineRequest = jest.fn();
const mockRemovePendingOfflineRequest = jest.fn();
const mockGetPendingOfflineRequests = jest.fn();
const mockSubscribeOfflineRequests = jest.fn();
const mockGetNavigatorNetworkInfo = jest.fn();

jest.mock("../../../utils/storeStatus", () => ({
  probeStoreConnectivity: (...args: unknown[]) =>
    mockProbeStoreConnectivity(...args),
  enqueuePendingOfflineRequest: (...args: unknown[]) =>
    mockEnqueuePendingOfflineRequest(...args),
  removePendingOfflineRequest: (...args: unknown[]) =>
    mockRemovePendingOfflineRequest(...args),
  getPendingOfflineRequests: (...args: unknown[]) =>
    mockGetPendingOfflineRequests(...args),
  subscribeOfflineRequests: (...args: unknown[]) =>
    mockSubscribeOfflineRequests(...args),
  getNavigatorNetworkInfo: (...args: unknown[]) =>
    mockGetNavigatorNetworkInfo(...args),
}));

const mockGetUnifiedWidgetRegistry = jest.fn();
jest.mock("../../customization/builtInRegistry", () => ({
  getUnifiedWidgetRegistry: (...args: unknown[]) =>
    mockGetUnifiedWidgetRegistry(...args),
}));

const mockAddItem = jest.fn();
const mockResolveConflictAndAdd = jest.fn();
const mockRemoveAddonFromLayouts = jest.fn();
const mockRemoveItem = jest.fn();
const mockRollbackReplacement = jest.fn();
let mockIsEditing = false;

jest.mock("../../../store/customizationStore", () => ({
  useCustomizationStore: {
    getState: () => ({
      isEditing: mockIsEditing,
      addItem: mockAddItem,
      resolveConflictAndAdd: mockResolveConflictAndAdd,
      removeAddonFromLayouts: mockRemoveAddonFromLayouts,
      removeItem: mockRemoveItem,
      rollbackReplacement: mockRollbackReplacement,
    }),
  },
}));

jest.mock("../../../components/StoreStatusBar", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return (props: Record<string, unknown>) =>
    mockReact.createElement("StoreStatusBar", props);
});

jest.mock("../../../components/StoreCategoryGrid", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return (props: Record<string, unknown>) =>
    mockReact.createElement("StoreCategoryGrid", props);
});

jest.mock("../../../components/StoreItemDetailsModal", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return (props: Record<string, unknown>) =>
    mockReact.createElement("StoreItemDetailsModal", props);
});

jest.mock("../../../components/AddonErrorBoundary", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return ({ children }: { children?: React.ReactNode }) =>
    mockReact.createElement(mockReact.Fragment, null, children);
});

const flushPromises = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

const sampleEntry = {
  id: "addon-hydration",
  file: "addons/hydration.json",
  version: "2.0.0",
  type: "widget",
  icon: "invalid-icon-name",
  requiresNetwork: true,
};

const sampleDefinition = {
  ...sampleEntry,
  schemaVersion: 1,
  translations: {
    en: {
      title: "Hydration Tracker",
      description: "Track {{count}} cups for {{goal}}",
      internetRequired: "Internet needed for sync",
    },
    ar: {
      title: "متتبع الترطيب",
      description: "تتبع {{count}} أكواب",
    },
  },
  config: {
    items: ["a", "b", "c"],
    goal: "8L",
  },
};

const emitBackgroundThenActive = async (
  handler?: (state: string) => void,
) => {
  await act(async () => {
    handler?.("background");
    handler?.("active");
    await Promise.resolve();
  });
};

describe("AddonsStoreScreen characterization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLanguage = "en";
    mockDir = "ltr";
    mockIsEditing = false;

    mockGetNavigatorNetworkInfo.mockReturnValue({
      navigatorOnline: true,
      rttMs: 40,
      effectiveType: "4g",
      downlinkMbps: 10,
      connection: null,
    });
    mockProbeStoreConnectivity.mockResolvedValue({
      isOnline: true,
      catalogReachable: true,
      hasHttpOrServerError: false,
      latencyMs: 40,
      effectiveType: "4g",
      downlinkMbps: 10,
    });
    mockGetPendingOfflineRequests.mockResolvedValue([]);
    mockSubscribeOfflineRequests.mockReturnValue(() => undefined);
    mockGetInstalledAddons.mockResolvedValue({});
    mockGetInstalledStandaloneWidgets.mockResolvedValue({});
    mockGetAddonScreenPlacements.mockReturnValue([]);
    mockGetCachedAddonCatalog.mockResolvedValue(null);
    mockGetCachedAddonDefinition.mockResolvedValue(null);
    mockLoadLiveAddonCatalog.mockResolvedValue({
      source: "network",
      entries: [sampleEntry],
    });
    mockFetchAddonDefinitionWithMetadata.mockResolvedValue({
      addon: sampleDefinition,
      sizeBytes: 2048,
    });
    mockDownloadAddon.mockResolvedValue(undefined);
    mockRemoveAddon.mockResolvedValue(undefined);
    mockEnqueuePendingOfflineRequest.mockResolvedValue(undefined);
    mockRemovePendingOfflineRequest.mockResolvedValue(undefined);
    mockGetUnifiedWidgetRegistry.mockResolvedValue([
      { id: "addon-hydration", widgetId: "addon-hydration", source: "addon" },
    ]);
    mockAddItem.mockReturnValue({
      status: "added",
      item: {
        instanceId: "inst-1",
        widgetId: "addon-hydration",
        order: 1,
        size: "medium",
        col: 0,
        row: 1,
      },
    });
    mockAddStandaloneAddonToScreen.mockResolvedValue({ added: true });
    mockRemoveStandaloneAddonFromScreen.mockResolvedValue(undefined);
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });

  const mountedTrees: ReactTestRenderer[] = [];

  afterEach(async () => {
    while (mountedTrees.length > 0) {
      const t = mountedTrees.pop();
      if (t) {
        await act(async () => {
          t.unmount();
        });
      }
    }
    jest.restoreAllMocks();
  });

  const mountScreen = async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<AddonsStoreScreen />);
    });
    mountedTrees.push(tree);
    await flushPromises();
    return tree;
  };

  it("loads catalog live, interpolates localized copy, validates fallback icon, and opens details modal", async () => {
    const tree = await mountScreen();

    const nameText = tree.root.findByProps({ testID: "store-item-name" });
    expect(nameText.props.children).toBe("Hydration Tracker");

    // Unknown icon name falls back safely to cube-outline
    const icon = tree.root.findByProps({ testID: "store-item-image-fallback" }).findByType("Ionicons" as unknown as React.ComponentType<Record<string, unknown>>);
    expect(icon.props.name).toBe("cube-outline");

    // Open details modal and inspect interpolated description
    const detailsBtn = tree.root.findByProps({ testID: "store-item-details-btn" });
    await act(async () => {
      detailsBtn.props.onPress();
    });
    const modal = tree.root.findByType("StoreItemDetailsModal" as unknown as React.ComponentType<Record<string, unknown>>);
    expect(modal.props.name).toBe("Hydration Tracker");
    expect(modal.props.description).toBe("Track 3 cups for 8L");
    expect(modal.props.networkMessage).toBe("Internet needed for sync");
  });

  it("handles cached catalog fallback and offline retry empty state", async () => {
    mockLoadLiveAddonCatalog.mockRejectedValueOnce(new Error("offline"));
    mockProbeStoreConnectivity.mockResolvedValue({
      isOnline: false,
      catalogReachable: false,
      hasHttpOrServerError: false,
      latencyMs: null,
      effectiveType: null,
      downlinkMbps: null,
    });

    const tree = await mountScreen();

    expect(tree.root.findByProps({ testID: "store-offline-empty" })).toBeTruthy();

    // Retry loads live catalog cleanly
    mockLoadLiveAddonCatalog.mockResolvedValueOnce({
      source: "network",
      entries: [sampleEntry],
    });
    await act(async () => {
      tree.root.findByProps({ testID: "store-retry-button" }).props.onPress();
    });
    await flushPromises();

    expect(tree.root.findByProps({ testID: "store-item-name" }).props.children).toBe(
      "Hydration Tracker",
    );
  });

  it("supports download, offline queuing, delete, and quick-add conflict resolution with rollback", async () => {
    mockGetInstalledAddons.mockResolvedValue({
      "addon-hydration": {
        installed: true,
        localUri: "file:///addon.json",
        addon: { ...sampleDefinition, version: "1.0.0" },
      },
    });
    mockGetInstalledStandaloneWidgets.mockResolvedValue({
      "addon-hydration": {
        id: "addon-hydration",
        defaultScreen: "foods",
        defaultSize: "medium",
      },
    });

    const tree = await mountScreen();

    // Update triggers online download + success alert
    await act(async () => {
      tree.root.findByProps({ testID: "store-item-update-btn" }).props.onPress();
    });
    await flushPromises();
    expect(mockDownloadAddon).toHaveBeenCalledWith(
      "addon-hydration",
      "addons/hydration.json",
      expect.any(Function),
      true,
    );
    expect(Alert.alert).toHaveBeenCalledWith(
      "addonsStore.success_title",
      "Hydration Tracker addonsStore.download_success",
    );

    // Quick-add conflict -> Replace triggers removeStandaloneAddonFromScreen & rollback on error
    const replacedItem = {
      instanceId: "old-inst",
      widgetId: "old-widget",
      source: "addon",
      order: 0,
      size: "small",
      col: 0,
      row: 0,
    };
    mockAddItem.mockReturnValueOnce({
      status: "conflict",
      item: replacedItem,
    });
    mockResolveConflictAndAdd.mockReturnValueOnce({
      status: "added",
      item: {
        instanceId: "new-inst",
        widgetId: "addon-hydration",
        source: "addon",
        order: 0,
        size: "medium",
        col: 0,
        row: 0,
      },
    });
    mockRemoveStandaloneAddonFromScreen.mockRejectedValueOnce(new Error("boom"));

    await act(async () => {
      tree.root.findByProps({ testID: "store-item-quick-add-btn" }).props.onPress();
    });
    await flushPromises();

    const alertCall = (Alert.alert as jest.Mock).mock.calls.find(
      (call) => call[0] === "customization.prefixConflict",
    );
    expect(alertCall).toBeTruthy();
    const replaceBtn = alertCall![2][0];
    await act(async () => {
      replaceBtn.onPress();
    });
    await flushPromises();

    expect(mockRemoveStandaloneAddonFromScreen).toHaveBeenCalledWith(
      "addon-hydration",
      "foods",
      "new-inst",
    );
    expect(mockRollbackReplacement).toHaveBeenCalledWith(
      "foods",
      "new-inst",
      replacedItem,
    );

    // Delete removes addon and cleans customization layouts
    await act(async () => {
      tree.root.findByProps({ testID: "store-item-delete-btn" }).props.onPress();
    });
    await flushPromises();
    expect(mockRemoveAddon).toHaveBeenCalledWith(
      "addon-hydration",
      "file:///addon.json",
    );
    expect(mockRemoveAddonFromLayouts).toHaveBeenCalledWith("addon-hydration");
  });

  it("enqueues offline download request when store reports offline", async () => {
    mockLoadLiveAddonCatalog.mockResolvedValueOnce({
      source: "cache",
      entries: [sampleEntry],
    });
    mockProbeStoreConnectivity.mockResolvedValue({
      isOnline: false,
      catalogReachable: false,
      hasHttpOrServerError: false,
      latencyMs: null,
      effectiveType: null,
      downlinkMbps: null,
    });
    mockGetCachedAddonDefinition.mockResolvedValue(sampleDefinition);

    const tree = await mountScreen();

    await act(async () => {
      tree.root.findByProps({ testID: "store-item-download-btn" }).props.onPress();
    });
    await flushPromises();

    expect(mockEnqueuePendingOfflineRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "addon:addon-hydration",
        type: "addon_download",
      }),
    );
    expect(mockDownloadAddon).not.toHaveBeenCalled();
  });

  it("covers catalog item loading error, cache, and fallback branches", async () => {
    mockFetchAddonDefinitionWithMetadata
      .mockRejectedValueOnce(new TypeError("network"))
      .mockRejectedValueOnce(new Error("ADDON_REQUEST_FAILED"))
      .mockRejectedValueOnce(new Error("generic"));
    mockGetCachedAddonDefinition
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(sampleDefinition);

    const result = await loadCatalogItems(
      [
        { id: "net", file: "a.json", version: "1.0.0", type: "widget", requiresNetwork: true },
        { id: "request", file: "b.json" },
        { id: "cached", file: "c.json" },
      ] as never,
      "network",
      {},
    );
    expect(result.networkAvailable).toBe(false);
    expect(result.items[0]).toMatchObject({
      id: "net",
      definitionAvailable: false,
      schemaVersion: 1,
    });
    expect(result.items[1]).toMatchObject({
      id: "request",
      definitionAvailable: false,
      version: "unknown",
      type: "catalog_entry",
      requiresNetwork: false,
    });
    expect(result.items[2]).toMatchObject({
      definitionAvailable: true,
      file: "c.json",
    });

    mockGetCachedAddonDefinition.mockResolvedValueOnce(null);
    const cacheUnavailable = await loadCatalogItems(
      [{ id: "cache-miss", file: "d.json" }] as never,
      "cache",
      {},
    );
    expect(cacheUnavailable.items[0]).toMatchObject({
      definitionAvailable: false,
      requiresNetwork: false,
    });

    mockGetCachedAddonDefinition.mockResolvedValueOnce(null);
    const cacheInstalled = await loadCatalogItems(
      [{ id: "installed", file: "e.json" }] as never,
      "cache",
      { installed: { installed: true, localUri: "x", addon: sampleDefinition } } as never,
    );
    expect(cacheInstalled.items[0]).toMatchObject({ definitionAvailable: true });
    expect(cacheInstalled.networkAvailable).toBe(false);
  });

  const mountController = async (routerOverrides: Record<string, unknown> = {}) => {
    let latest: ReturnType<typeof useAddonsStoreController> | undefined;
    const router = {
      push: mockRouterPush,
      back: mockRouterBack,
      ...routerOverrides,
    };
    const translate = (key: string) => key;
    const Harness = () => {
      latest = useAddonsStoreController({
        t: translate as never,
        activeLanguage: "en",
        router: router as never,
      });
      return null;
    };
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(React.createElement(Harness));
    });
    mountedTrees.push(tree);
    await flushPromises();
    return () => latest!;
  };

  it("commits quick-add placements, respects edit mode, and handles skipped/conflict cases", async () => {
    mockGetInstalledStandaloneWidgets.mockResolvedValue({
      "addon-hydration": {
        id: "addon-hydration",
        defaultScreen: "foods",
        defaultSize: "medium",
      },
    });

    const controller = await mountController();
    await controller().handleQuickAdd(sampleDefinition as never);
    expect(mockAddStandaloneAddonToScreen).toHaveBeenCalledWith(
      "addon-hydration",
      "foods",
      expect.objectContaining({ instanceId: "inst-1" }),
    );
    expect(mockRouterPush).toHaveBeenCalled();

    mockIsEditing = true;
    mockAddStandaloneAddonToScreen.mockClear();
    await controller().handleQuickAdd(sampleDefinition as never);
    expect(mockRouterBack).toHaveBeenCalled();
    expect(mockAddStandaloneAddonToScreen).not.toHaveBeenCalled();
    mockIsEditing = false;

    await controller().handleQuickAdd({ ...sampleDefinition, id: "unknown-addon" } as never);

    mockGetUnifiedWidgetRegistry.mockResolvedValueOnce([]);
    (Alert.alert as jest.Mock).mockClear();
    await controller().handleQuickAdd(sampleDefinition as never);
    expect(Alert.alert).toHaveBeenCalledWith(
      "addonsStore.error_title",
      "addonsStore.quick_add_failed",
    );

    mockAddItem.mockReturnValueOnce({ status: "limit_reached" });
    (Alert.alert as jest.Mock).mockClear();
    await controller().handleQuickAdd(sampleDefinition as never);
    expect(Alert.alert).toHaveBeenCalledWith(
      "addonsStore.error_title",
      "addonsStore.quick_add_failed",
    );
  });

  it("handles conflict strategies and rollback paths without crashing", async () => {
    mockGetInstalledStandaloneWidgets.mockResolvedValue({
      "addon-hydration": {
        id: "addon-hydration",
        defaultScreen: "foods",
        defaultSize: "medium",
      },
    });
    const replacedItem = {
      instanceId: "old-inst",
      widgetId: "old-widget",
      source: "addon",
      order: 0,
      size: "small",
      col: 0,
      row: 0,
    };
    const addedItem = {
      instanceId: "new-inst",
      widgetId: "addon-hydration",
      source: "addon",
      order: 0,
      size: "medium",
      col: 0,
      row: 0,
    };

    const controller = await mountController();
    mockAddItem.mockReturnValueOnce({ status: "conflict", item: replacedItem });
    mockResolveConflictAndAdd.mockReturnValueOnce({ status: "added", item: addedItem });
    await controller().handleQuickAdd(sampleDefinition as never);
    let alertCall = (Alert.alert as jest.Mock).mock.calls.find(
      (call) => call[0] === "customization.prefixConflict",
    );
    await act(async () => {
      alertCall![2][1].onPress();
    });
    await flushPromises();
    expect(mockResolveConflictAndAdd).toHaveBeenCalledWith(
      "foods",
      expect.any(Object),
      "keep_both",
      undefined,
    );
    expect(mockAddStandaloneAddonToScreen).toHaveBeenCalled();

    mockAddItem.mockReturnValueOnce({ status: "conflict", item: replacedItem });
    mockResolveConflictAndAdd.mockReturnValueOnce({ status: "conflict", item: replacedItem });
    (Alert.alert as jest.Mock).mockClear();
    await controller().handleQuickAdd(sampleDefinition as never);
    alertCall = (Alert.alert as jest.Mock).mock.calls.find(
      (call) => call[0] === "customization.prefixConflict",
    );
    await act(async () => {
      alertCall![2][0].onPress();
    });
    expect(Alert.alert).toHaveBeenCalledWith(
      "customization.duplicateTitle",
      "customization.duplicateMessage",
    );

    mockAddStandaloneAddonToScreen.mockRejectedValueOnce(new Error("placement failed"));
    mockRemoveItem.mockClear();
    (Alert.alert as jest.Mock).mockClear();
    await controller().handleQuickAdd(sampleDefinition as never);
    expect(mockRemoveItem).toHaveBeenCalledWith("foods", "inst-1");
    expect(Alert.alert).toHaveBeenCalledWith(
      "addonsStore.error_title",
      "addonsStore.quick_add_failed",
    );
  });

  it("rolls back a replaced placement when navigation fails", async () => {
    mockGetInstalledStandaloneWidgets.mockResolvedValue({
      "addon-hydration": {
        id: "addon-hydration",
        defaultScreen: "foods",
        defaultSize: "medium",
      },
    });
    const replacedItem = {
      instanceId: "old-inst",
      widgetId: "old-widget",
      source: "addon",
      order: 0,
      size: "small",
      col: 0,
      row: 0,
    };
    const addedItem = {
      instanceId: "new-inst",
      widgetId: "addon-hydration",
      source: "addon",
      order: 0,
      size: "medium",
      col: 0,
      row: 0,
    };
    mockRouterPush.mockImplementationOnce(() => {
      throw new Error("navigation failed");
    });

    const controller = await mountController();
    mockAddItem.mockReturnValueOnce({ status: "conflict", item: replacedItem });
    mockResolveConflictAndAdd.mockReturnValueOnce({ status: "added", item: addedItem });
    await controller().handleQuickAdd(sampleDefinition as never);
    const alertCall = (Alert.alert as jest.Mock).mock.calls.find(
      (call) => call[0] === "customization.prefixConflict",
    );
    await act(async () => {
      alertCall![2][0].onPress();
    });
    await flushPromises();
    expect(mockAddStandaloneAddonToScreen).toHaveBeenCalledWith(
      "old-widget",
      "foods",
      expect.objectContaining({ instanceId: "old-inst" }),
    );
    expect(mockRollbackReplacement).toHaveBeenCalledWith(
      "foods",
      "new-inst",
      replacedItem,
    );
  });

  it("covers download/delete error branches and reconnect pending processing", async () => {
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: true },
    });
    try {
    mockGetInstalledAddons.mockResolvedValue({
      "addon-hydration": {
        installed: true,
        localUri: "file:///addon.json",
        addon: { ...sampleDefinition, version: "1.0.0" },
      },
    });
    let appStateHandler: ((state: string) => void) | undefined;
    let pendingListener: ((items: unknown[]) => void) | undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation(((
      _type: string,
      handler: (state: string) => void,
    ) => {
      appStateHandler = handler;
      return { remove: jest.fn() } as never;
    }) as never);
    mockSubscribeOfflineRequests.mockImplementationOnce((handler: (items: unknown[]) => void) => {
      pendingListener = handler;
      return () => undefined;
    });

    const controller = await mountController();
    await act(async () => {
      pendingListener?.([{}, {}]);
      await Promise.resolve();
    });
    expect(controller().pendingRequestsCount).toBe(2);

    mockDownloadAddon.mockImplementationOnce(async (_id, _file, onProgress) => {
      onProgress?.(0.5);
      throw new Error("disk full");
    });
    await controller().handleDownload(sampleDefinition as never);
    expect(Alert.alert).toHaveBeenCalledWith(
      "addonsStore.error_title",
      "addonsStore.download_failed",
    );

    mockDownloadAddon.mockRejectedValueOnce(new Error("ADDON_NETWORK_UNAVAILABLE"));
    mockEnqueuePendingOfflineRequest.mockClear();
    await controller().handleDownload(sampleDefinition as never);
    expect(mockEnqueuePendingOfflineRequest).toHaveBeenCalled();

    await expect(
      controller().handleDownload({ ...sampleDefinition, file: undefined } as never),
    ).rejects.toThrow("ADDON_FILE_MISSING");

    mockRemoveAddon.mockRejectedValueOnce(new Error("remove failed"));
    await controller().handleDelete(sampleDefinition as never);
    expect(Alert.alert).toHaveBeenCalledWith(
      "addonsStore.error_title",
      "addonsStore.delete_failed",
    );
    await controller().handleDelete({ ...sampleDefinition, id: "not-installed" } as never);

    mockProbeStoreConnectivity.mockResolvedValueOnce({
      isOnline: false,
      catalogReachable: false,
      hasHttpOrServerError: false,
      latencyMs: null,
      effectiveType: null,
      downlinkMbps: null,
    });
    await emitBackgroundThenActive(appStateHandler);
    await flushPromises();
    expect(controller().networkState).toBe("offline");

    mockProbeStoreConnectivity.mockResolvedValueOnce({
      isOnline: true,
      catalogReachable: false,
      hasHttpOrServerError: true,
      latencyMs: null,
      effectiveType: null,
      downlinkMbps: null,
    });
    await emitBackgroundThenActive(appStateHandler);
    await flushPromises();
    expect(controller().storeError).toBe(true);

    mockDownloadAddon.mockImplementationOnce(async (_id, _file, onProgress) => {
      onProgress?.(1);
    });
    mockDownloadAddon.mockRejectedValueOnce(new Error("resume failed"));
    mockGetPendingOfflineRequests.mockResolvedValueOnce([
      { id: "skip-type", type: "other", payload: {} },
      { id: "missing", type: "addon_download", payload: {} },
      { id: "resume-ok", type: "addon_download", payload: { addonId: "a1", file: "a1.json" } },
      { id: "resume-fail", type: "addon_download", payload: { addonId: "a2", file: "a2.json" } },
    ]);
    await emitBackgroundThenActive(appStateHandler);
    await flushPromises();
    expect(mockRemovePendingOfflineRequest).toHaveBeenCalledWith("resume-ok");
    expect(controller().networkState).toBe("online");
    } finally {
      if (originalNavigator) {
        Object.defineProperty(globalThis, "navigator", originalNavigator);
      } else {
        delete (globalThis as { navigator?: unknown }).navigator;
      }
    }
  });

  it("hydrates cached catalog entries and warns when definitions are unavailable", async () => {
    mockGetCachedAddonCatalog.mockResolvedValueOnce({ entries: [sampleEntry] });
    mockGetCachedAddonDefinition.mockResolvedValue(sampleDefinition);
    const controller = await mountController();
    expect(controller().addons[0]).toMatchObject({
      id: "addon-hydration",
      definitionAvailable: true,
    });

    mockGetCachedAddonCatalog.mockResolvedValueOnce(null);
    mockFetchAddonDefinitionWithMetadata.mockRejectedValueOnce(new Error("missing"));
    mockGetCachedAddonDefinition.mockResolvedValueOnce(null);
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const second = await mountController();
    expect(second().addons[0]).toMatchObject({ definitionAvailable: false });
    expect(warnSpy).toHaveBeenCalledWith(
      "Some addons definitions could not be fetched live.",
    );
  });
});
