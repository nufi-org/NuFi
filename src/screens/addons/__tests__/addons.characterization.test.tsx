import React from "react";
import { Alert } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import AddonsStoreScreen from "../index";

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
});
