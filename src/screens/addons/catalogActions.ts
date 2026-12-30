import { useCallback, useEffect, useState } from "react";
import { Alert, Platform } from "react-native";
import { subscribeAppResume } from "@/src/utils/performance/resumeGuard";
import type { Href, useRouter } from "expo-router";
import type { TFunction } from "i18next";
import {
  ADDON_CATALOG_URL,
  addStandaloneAddonToScreen,
  downloadAddon,
  fetchAddonDefinitionWithMetadata,
  getCachedAddonCatalog,
  getCachedAddonDefinition,
  getInstalledAddons,
  getInstalledStandaloneWidgets,
  loadLiveAddonCatalog,
  removeAddon,
  removeStandaloneAddonFromScreen,
  resolveAddonDefaultScreen,
  type AddonCatalogEntry,
  type AddonDefinition,
  type InstalledAddon,
  type InstalledStandaloneWidget,
} from "../../utils/addonManager";
import { invalidateAddonFoodCaches } from "../../utils/addonFoodLifecycle";
import { resolveStoreItemSizeBytes } from "../../utils/storeItemMetadata";
import {
  enqueuePendingOfflineRequest,
  getNavigatorNetworkInfo,
  getPendingOfflineRequests,
  probeStoreConnectivity,
  removePendingOfflineRequest,
  subscribeOfflineRequests,
} from "../../utils/storeStatus";
import { getUnifiedWidgetRegistry } from "../customization/builtInRegistry";
import {
  useCustomizationStore,
  type AddItemResult,
  type LayoutItem,
} from "../../store/customizationStore";
import {
  getAddonScreenDestination,
  getLocalizedText,
  type StoreAddon,
} from "./localizationAndRouting";

type AppRouter = ReturnType<typeof useRouter>;
type TranslateFn = TFunction;
type WidgetDescriptor = Awaited<ReturnType<typeof getUnifiedWidgetRegistry>>[number];
type NetworkState = "checking" | "online" | "offline";

export interface SignalTelemetryState {
  isOnline: boolean;
  latencyMs: number | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
}

const buildAvailableCatalogAddon = (
  entry: AddonCatalogEntry,
  definition: AddonDefinition,
  fallbackSizeBytes?: number,
): StoreAddon => ({
  ...entry,
  ...definition,
  file: entry.file,
  sizeBytes:
    resolveStoreItemSizeBytes(entry, definition) ?? fallbackSizeBytes,
  definitionAvailable: true,
});

const buildUnavailableCatalogAddon = (entry: AddonCatalogEntry): StoreAddon => ({
  ...entry,
  schemaVersion: 1,
  version: entry.version ?? "unknown",
  type: entry.type ?? "catalog_entry",
  requiresNetwork: entry.requiresNetwork ?? false,
  translations: {},
  config: {},
  sizeBytes: resolveStoreItemSizeBytes(entry),
  definitionAvailable: false,
});

const isNetworkCatalogError = (error: unknown): boolean =>
  error instanceof TypeError ||
  (error instanceof Error &&
    (error.name === "AbortError" ||
      error.message === "ADDON_NETWORK_UNAVAILABLE" ||
      error.message === "ADDON_REQUEST_FAILED"));

const loadSingleCatalogEntry = async (
  entry: AddonCatalogEntry,
  source: "network" | "cache",
  installed: Record<string, InstalledAddon>,
  onNetworkFailure: () => void,
): Promise<StoreAddon> => {
  if (source === "cache") {
    const cached =
      (await getCachedAddonDefinition(entry.id)) ?? installed[entry.id]?.addon;
    return cached
      ? buildAvailableCatalogAddon(entry, cached)
      : buildUnavailableCatalogAddon(entry);
  }
  try {
    const { addon: definition, sizeBytes } =
      await fetchAddonDefinitionWithMetadata(entry);
    return buildAvailableCatalogAddon(entry, definition, sizeBytes);
  } catch (error) {
    if (isNetworkCatalogError(error)) onNetworkFailure();
    const cached =
      (await getCachedAddonDefinition(entry.id)) ?? installed[entry.id]?.addon;
    if (cached) return buildAvailableCatalogAddon(entry, cached);
    console.warn(`Could not load addon ${entry.id}:`, error);
    return buildUnavailableCatalogAddon(entry);
  }
};

export const loadCatalogItems = async (
  entries: AddonCatalogEntry[],
  source: "network" | "cache",
  installed: Record<string, InstalledAddon>,
) => {
  let requiredAddonUnavailable = false;
  const items = await Promise.all(
    entries.map((entry) =>
      loadSingleCatalogEntry(entry, source, installed, () => {
        requiredAddonUnavailable = true;
      }),
    ),
  );
  return {
    items,
    networkAvailable: source === "network" && !requiredAddonUnavailable,
  };
};

const toSignalTelemetry = (
  probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
): SignalTelemetryState => ({
  isOnline: probe.isOnline,
  latencyMs: probe.latencyMs,
  effectiveType: probe.effectiveType,
  downlinkMbps: probe.downlinkMbps,
});

const queueAddonDownload = (item: Pick<StoreAddon, "id" | "file">) =>
  enqueuePendingOfflineRequest({
    id: `addon:${item.id}`,
    type: "addon_download",
    createdAt: Date.now(),
    payload: { addonId: item.id, file: item.file ?? "" },
  });

const isOfflineDownloadError = (error: unknown, telemetryOnline: boolean) =>
  (error instanceof Error && error.message === "ADDON_NETWORK_UNAVAILABLE") ||
  !telemetryOnline ||
  (typeof navigator !== "undefined" && !navigator.onLine);

const rollbackPlacementChanges = async (params: {
  itemId: string;
  screenId: string;
  addedItem: LayoutItem;
  replaced?: LayoutItem;
  newPlacementAdded: boolean;
  oldPlacementRemoved: boolean;
}) => {
  if (params.newPlacementAdded) {
    await removeStandaloneAddonFromScreen(
      params.itemId,
      params.screenId,
      params.addedItem.instanceId,
    ).catch((err: unknown) => {
      console.error("Could not roll back the new addon placement:", err);
    });
  }
  if (params.oldPlacementRemoved && params.replaced?.source === "addon") {
    await addStandaloneAddonToScreen(params.replaced.widgetId, params.screenId, {
      instanceId: params.replaced.instanceId,
      order: params.replaced.order,
      size: params.replaced.size,
      position: {
        x: params.replaced.col ?? 0,
        y: params.replaced.row ?? params.replaced.order,
      },
    }).catch((err: unknown) => {
      console.error("Could not restore the replaced addon placement:", err);
    });
  }
  const store = useCustomizationStore.getState();
  if (params.replaced) {
    store.rollbackReplacement(
      params.screenId,
      params.addedItem.instanceId,
      params.replaced,
    );
  } else {
    store.removeItem(params.screenId, params.addedItem.instanceId);
  }
};

const commitAddedWidget = async (params: {
  itemId: string;
  destination: { screenId: string; route: string };
  result: AddItemResult;
  replaced?: LayoutItem;
  router: AppRouter;
  reloadInstalledStatus: () => Promise<void>;
}) => {
  if (params.result.status !== "added") return;
  if (useCustomizationStore.getState().isEditing) {
    params.router.back();
    return;
  }

  let newPlacementAdded = false;
  let oldPlacementRemoved = false;
  try {
    const placement = await addStandaloneAddonToScreen(
      params.itemId,
      params.destination.screenId,
      {
        instanceId: params.result.item.instanceId,
        order: params.result.item.order,
        size: params.result.item.size,
        position: {
          x: params.result.item.col ?? 0,
          y: params.result.item.row ?? params.result.item.order,
        },
      },
    );
    newPlacementAdded = placement.added;
    if (params.replaced?.source === "addon") {
      await removeStandaloneAddonFromScreen(
        params.replaced.widgetId,
        params.destination.screenId,
        params.replaced.instanceId,
      );
      oldPlacementRemoved = true;
    }
    await params.reloadInstalledStatus();
    params.router.push(params.destination.route as Href);
  } catch (error) {
    await rollbackPlacementChanges({
      itemId: params.itemId,
      screenId: params.destination.screenId,
      addedItem: params.result.item,
      replaced: params.replaced,
      newPlacementAdded,
      oldPlacementRemoved,
    });
    throw error;
  }
};

const promptConflictResolution = (params: {
  itemId: string;
  destination: { screenId: string; route: string };
  descriptor: WidgetDescriptor;
  conflictItem: LayoutItem;
  router: AppRouter;
  t: TranslateFn;
  reloadInstalledStatus: () => Promise<void>;
}) => {
  const handleStrategy = (
    strategy: "replace" | "keep_both",
    replaced?: LayoutItem,
  ) => {
    const added = useCustomizationStore
      .getState()
      .resolveConflictAndAdd(
        params.destination.screenId,
        params.descriptor,
        strategy,
        replaced?.instanceId,
      );
    if (added.status === "added") {
      void commitAddedWidget({
        itemId: params.itemId,
        destination: params.destination,
        result: added,
        replaced,
        router: params.router,
        reloadInstalledStatus: params.reloadInstalledStatus,
      }).catch((error) => {
        console.error(`Could not add addon ${params.itemId}:`, error);
        Alert.alert(
          params.t("addonsStore.error_title"),
          params.t("addonsStore.quick_add_failed"),
        );
      });
    } else if (strategy === "replace") {
      Alert.alert(
        params.t("customization.duplicateTitle"),
        params.t("customization.duplicateMessage"),
      );
    }
  };

  Alert.alert(
    params.t("customization.prefixConflict"),
    params.t("customization.conflictMessage"),
    [
      {
        text: params.t("customization.replace"),
        onPress: () => handleStrategy("replace", params.conflictItem),
      },
      {
        text: params.t("customization.keepBoth"),
        onPress: () => handleStrategy("keep_both"),
      },
      { text: params.t("customization.cancelConflict"), style: "cancel" },
    ],
  );
};

const processPendingDownloadRequests = async (params: {
  setProgress: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  clearItemProgress: (addonId: string) => void;
  loadInstalledStatus: () => Promise<void>;
}) => {
  try {
    const pending = await getPendingOfflineRequests();
    if (pending.length === 0) return;
    for (const req of pending) {
      if (req.type !== "addon_download") continue;
      const payload = req.payload as { addonId?: string; file?: string };
      if (!payload.addonId || !payload.file) continue;
      const addonId = payload.addonId;
      try {
        params.setProgress((prev) => ({ ...prev, [addonId]: 0 }));
        await downloadAddon(
          addonId,
          payload.file,
          (p) => params.setProgress((prev) => ({ ...prev, [addonId]: p })),
          true,
        );
        invalidateAddonFoodCaches();
        params.clearItemProgress(addonId);
        await removePendingOfflineRequest(req.id);
      } catch (err) {
        params.clearItemProgress(addonId);
        console.warn(`Could not auto-resume download for ${addonId}:`, err);
      }
    }
    await params.loadInstalledStatus();
  } catch (error) {
    console.warn("Could not process pending offline requests:", error);
  }
};

const loadCachedCatalogIfPresent = async (params: {
  installedSnapshot: Record<string, InstalledAddon>;
  setAddons: React.Dispatch<React.SetStateAction<StoreAddon[]>>;
  setNetworkState: React.Dispatch<React.SetStateAction<NetworkState>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
}): Promise<boolean> => {
  const cachedCatalog = await getCachedAddonCatalog();
  if (!cachedCatalog) return false;
  const cachedItems = await loadCatalogItems(
    cachedCatalog.entries,
    "cache",
    params.installedSnapshot,
  );
  params.setAddons(cachedItems.items);
  params.setNetworkState("checking");
  params.setLoading(false);
  return true;
};

const applyFreshCatalog = (params: {
  freshItems: Awaited<ReturnType<typeof loadCatalogItems>>;
  probe: Awaited<ReturnType<typeof probeStoreConnectivity>>;
  setAddons: React.Dispatch<React.SetStateAction<StoreAddon[]>>;
  setNetworkState: React.Dispatch<React.SetStateAction<NetworkState>>;
  setStoreError: React.Dispatch<React.SetStateAction<boolean>>;
}): void => {
  params.setAddons(params.freshItems.items);
  if (params.freshItems.networkAvailable) {
    params.setNetworkState("online");
    params.setStoreError(false);
    return;
  }
  params.setNetworkState("offline");
  params.setStoreError(
    params.probe.isOnline && params.probe.hasHttpOrServerError,
  );
};

const warnIfUnavailableDefinitions = (items: StoreAddon[]): void => {
  if (items.some((addon) => !addon.definitionAvailable)) {
    console.warn("Some addons definitions could not be fetched live.");
  }
};

const resolveFallbackProbe = (
  probePromise: Promise<Awaited<ReturnType<typeof probeStoreConnectivity>>>,
) =>
  probePromise.catch(() => probeStoreConnectivity(ADDON_CATALOG_URL));

const fetchFreshCatalog = async (params: {
  installedSnapshot: Record<string, InstalledAddon>;
  probePromise: Promise<Awaited<ReturnType<typeof probeStoreConnectivity>>>;
  applyProbeSnapshot: (
    probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
  ) => void;
}) => {
  const catalog = await loadLiveAddonCatalog();
  const freshItems = await loadCatalogItems(
    catalog.entries,
    catalog.source,
    params.installedSnapshot,
  );
  const probe = await params.probePromise;
  params.applyProbeSnapshot(probe);
  return { freshItems, probe };
};

const performCatalogFetch = async (params: {
  setAddons: React.Dispatch<React.SetStateAction<StoreAddon[]>>;
  setInstalled: React.Dispatch<
    React.SetStateAction<Record<string, InstalledAddon>>
  >;
  setStandaloneWidgets: React.Dispatch<
    React.SetStateAction<Record<string, InstalledStandaloneWidget>>
  >;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setNetworkState: React.Dispatch<React.SetStateAction<NetworkState>>;
  setStoreError: React.Dispatch<React.SetStateAction<boolean>>;
  applyProbeSnapshot: (
    probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
  ) => void;
}) => {
  let hasCachedCatalog = false;
  const probePromise = probeStoreConnectivity(ADDON_CATALOG_URL).then(
    (probe) => {
      params.applyProbeSnapshot(probe);
      return probe;
    },
  );
  try {
    const installedSnapshot = await getInstalledAddons();
    params.setInstalled(installedSnapshot);
    params.setStandaloneWidgets(await getInstalledStandaloneWidgets());
    hasCachedCatalog = await loadCachedCatalogIfPresent({
      installedSnapshot,
      setAddons: params.setAddons,
      setNetworkState: params.setNetworkState,
      setLoading: params.setLoading,
    });
    const { freshItems, probe } = await fetchFreshCatalog({
      installedSnapshot,
      probePromise,
      applyProbeSnapshot: params.applyProbeSnapshot,
    });
    applyFreshCatalog({
      freshItems,
      probe,
      setAddons: params.setAddons,
      setNetworkState: params.setNetworkState,
      setStoreError: params.setStoreError,
    });
    warnIfUnavailableDefinitions(freshItems.items);
  } catch (error) {
    console.warn("Could not load the addons catalog:", error);
    const probe = await resolveFallbackProbe(probePromise);
    params.applyProbeSnapshot(probe);
    params.setNetworkState("offline");
    params.setStoreError(probe.isOnline);
    if (!hasCachedCatalog) params.setAddons([]);
  } finally {
    params.setLoading(false);
  }
};

const useCatalogLoader = (params: {
  setAddons: React.Dispatch<React.SetStateAction<StoreAddon[]>>;
  setInstalled: React.Dispatch<
    React.SetStateAction<Record<string, InstalledAddon>>
  >;
  setStandaloneWidgets: React.Dispatch<
    React.SetStateAction<Record<string, InstalledStandaloneWidget>>
  >;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setNetworkState: React.Dispatch<React.SetStateAction<NetworkState>>;
  setStoreError: React.Dispatch<React.SetStateAction<boolean>>;
  applyProbeSnapshot: (
    probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
  ) => void;
}) => {
  const {
    setAddons,
    setInstalled,
    setStandaloneWidgets,
    setLoading,
    setNetworkState,
    setStoreError,
    applyProbeSnapshot,
  } = params;

  const fetchCatalog = useCallback(async () => {
    await performCatalogFetch({
      setAddons,
      setInstalled,
      setStandaloneWidgets,
      setLoading,
      setNetworkState,
      setStoreError,
      applyProbeSnapshot,
    });
  }, [
    applyProbeSnapshot,
    setAddons,
    setInstalled,
    setLoading,
    setNetworkState,
    setStandaloneWidgets,
    setStoreError,
  ]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  return fetchCatalog;
};

const updateConnectivityFromProbe = (params: {
  probe: Awaited<ReturnType<typeof probeStoreConnectivity>>;
  applyProbeSnapshot: (
    probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
  ) => void;
  setNetworkState: React.Dispatch<React.SetStateAction<NetworkState>>;
  setStoreError: React.Dispatch<React.SetStateAction<boolean>>;
  onCatalogReachable: () => void;
}): void => {
  params.applyProbeSnapshot(params.probe);
  if (!params.probe.isOnline) {
    params.setNetworkState("offline");
    params.setStoreError(false);
    return;
  }
  if (params.probe.catalogReachable) {
    params.setNetworkState("online");
    params.setStoreError(false);
    params.onCatalogReachable();
    return;
  }
  if (params.probe.hasHttpOrServerError) {
    params.setNetworkState("offline");
    params.setStoreError(true);
  }
};

const subscribePendingRequestCount = (params: {
  setPendingRequestsCount: React.Dispatch<React.SetStateAction<number>>;
}): (() => void) => {
  let active = true;
  void getPendingOfflineRequests().then((items) => {
    if (active) params.setPendingRequestsCount(items.length);
  });
  const unsubscribeQueue = subscribeOfflineRequests((items) => {
    if (active) params.setPendingRequestsCount(items.length);
  });
  return () => {
    active = false;
    unsubscribeQueue();
  };
};

const canListenToWebNetworkEvents = (): boolean => {
  if (Platform.OS !== "web") return false;
  if (typeof window === "undefined") return false;
  return typeof window.addEventListener === "function";
};

const attachWebConnectivityListeners = (
  refreshConnectivity: () => void,
): (() => void) => {
  const navConnection = getNavigatorNetworkInfo().connection;
  if (!canListenToWebNetworkEvents()) return () => {};
  window.addEventListener("online", refreshConnectivity);
  window.addEventListener("offline", refreshConnectivity);
  navConnection?.addEventListener?.("change", refreshConnectivity);
  return () => {
    if (typeof window.removeEventListener !== "function") return;
    window.removeEventListener("online", refreshConnectivity);
    window.removeEventListener("offline", refreshConnectivity);
    navConnection?.removeEventListener?.("change", refreshConnectivity);
  };
};

const useStoreConnectivitySync = (params: {
  applyProbeSnapshot: (
    probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
  ) => void;
  clearItemProgress: (addonId: string) => void;
  loadInstalledStatus: () => Promise<void>;
  setNetworkState: React.Dispatch<React.SetStateAction<NetworkState>>;
  setStoreError: React.Dispatch<React.SetStateAction<boolean>>;
  setProgress: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setPendingRequestsCount: React.Dispatch<React.SetStateAction<number>>;
}) => {
  const {
    applyProbeSnapshot,
    clearItemProgress,
    loadInstalledStatus,
    setNetworkState,
    setStoreError,
    setProgress,
    setPendingRequestsCount,
  } = params;

  useEffect(() => {
    let active = true;
    const unsubscribePending = subscribePendingRequestCount({
      setPendingRequestsCount,
    });
    const refreshConnectivity = async () => {
      const probe = await probeStoreConnectivity(ADDON_CATALOG_URL);
      if (!active) return;
      updateConnectivityFromProbe({
        probe,
        applyProbeSnapshot,
        setNetworkState,
        setStoreError,
        onCatalogReachable: () => {
          void processPendingDownloadRequests({
            setProgress,
            clearItemProgress,
            loadInstalledStatus,
          });
        },
      });
    };

    const disposeResume = subscribeAppResume(
      () => {
        void refreshConnectivity();
      },
      { minIntervalMs: 0 },
    );
    const detachWebListeners = attachWebConnectivityListeners(() => {
      void refreshConnectivity();
    });

    return () => {
      active = false;
      unsubscribePending();
      disposeResume();
      detachWebListeners();
    };
  }, [
    applyProbeSnapshot,
    clearItemProgress,
    loadInstalledStatus,
    setNetworkState,
    setPendingRequestsCount,
    setProgress,
    setStoreError,
  ]);
};

const executeAddonDownload = async (params: {
  item: StoreAddon;
  t: TranslateFn;
  activeLanguage: string;
  networkState: NetworkState;
  signalOnline: boolean;
  setProgress: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  clearItemProgress: (addonId: string) => void;
  loadInstalledStatus: () => Promise<void>;
}) => {
  const { item, t, activeLanguage, networkState, signalOnline } = params;
  if (!item.file) throw new Error("ADDON_FILE_MISSING");
  if (networkState === "offline" || !signalOnline) {
    await queueAddonDownload(item);
    return;
  }
  try {
    params.setProgress((prev) => ({ ...prev, [item.id]: 0 }));
    await downloadAddon(
      item.id,
      item.file,
      (p) => params.setProgress((prev) => ({ ...prev, [item.id]: p })),
      item.requiresNetwork === true,
    );
    invalidateAddonFoodCaches();
    params.clearItemProgress(item.id);
    await removePendingOfflineRequest(`addon:${item.id}`);
    await params.loadInstalledStatus();
    const { title } = getLocalizedText(item, activeLanguage);
    Alert.alert(
      t("addonsStore.success_title"),
      `${title} ${t("addonsStore.download_success")}`,
    );
  } catch (error) {
    params.clearItemProgress(item.id);
    if (isOfflineDownloadError(error, signalOnline)) {
      void queueAddonDownload(item);
      return;
    }
    console.error(`Could not install addon ${item.id}:`, error);
    Alert.alert(
      t("addonsStore.error_title"),
      t("addonsStore.download_failed"),
    );
  }
};

const executeAddonDelete = async (params: {
  item: StoreAddon;
  installed: Record<string, InstalledAddon>;
  t: TranslateFn;
  loadInstalledStatus: () => Promise<void>;
}) => {
  try {
    const entry = params.installed[params.item.id];
    if (!entry) return;
    await removeAddon(params.item.id, entry.localUri);
    invalidateAddonFoodCaches();
    useCustomizationStore.getState().removeAddonFromLayouts(params.item.id);
    await params.loadInstalledStatus();
    Alert.alert(
      params.t("addonsStore.delete_title"),
      params.t("addonsStore.addon_removed"),
    );
  } catch (error) {
    console.error(`Could not remove addon ${params.item.id}:`, error);
    Alert.alert(
      params.t("addonsStore.error_title"),
      params.t("addonsStore.delete_failed"),
    );
  }
};

const executeAddonQuickAdd = async (params: {
  item: StoreAddon;
  standaloneWidgets: Record<string, InstalledStandaloneWidget>;
  router: AppRouter;
  t: TranslateFn;
  loadInstalledStatus: () => Promise<void>;
}) => {
  const widget = params.standaloneWidgets[params.item.id];
  if (!widget) return;
  try {
    const destination = getAddonScreenDestination(
      resolveAddonDefaultScreen(widget),
    );
    const registry = await getUnifiedWidgetRegistry(destination.screenId);
    const descriptor = registry.find((entry) => entry.id === params.item.id);
    if (!descriptor) {
      throw new Error("ADDON_WIDGET_NOT_REGISTERED_FOR_SCREEN");
    }
    const result = useCustomizationStore
      .getState()
      .addItem(destination.screenId, descriptor, {
        size: widget.size ?? widget.defaultSize,
      });
    if (result.status === "conflict") {
      promptConflictResolution({
        itemId: params.item.id,
        destination,
        descriptor,
        conflictItem: result.item,
        router: params.router,
        t: params.t,
        reloadInstalledStatus: params.loadInstalledStatus,
      });
      return;
    }
    if (result.status !== "added") {
      throw new Error("ADDON_WIDGET_COULD_NOT_BE_ADDED");
    }
    await commitAddedWidget({
      itemId: params.item.id,
      destination,
      result,
      router: params.router,
      reloadInstalledStatus: params.loadInstalledStatus,
    });
  } catch (error) {
    console.error(`Could not add addon ${params.item.id} to a screen:`, error);
    Alert.alert(
      params.t("addonsStore.error_title"),
      params.t("addonsStore.quick_add_failed"),
    );
  }
};

const useAddonCatalogMutations = (params: {
  t: TranslateFn;
  activeLanguage: string;
  router: AppRouter;
  installed: Record<string, InstalledAddon>;
  standaloneWidgets: Record<string, InstalledStandaloneWidget>;
  networkState: NetworkState;
  signalOnline: boolean;
  setProgress: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  clearItemProgress: (addonId: string) => void;
  loadInstalledStatus: () => Promise<void>;
}) => {
  const {
    t,
    activeLanguage,
    router,
    installed,
    standaloneWidgets,
    networkState,
    signalOnline,
    setProgress,
    clearItemProgress,
    loadInstalledStatus,
  } = params;

  const handleDownload = useCallback(
    (item: StoreAddon) =>
      executeAddonDownload({
        item,
        t,
        activeLanguage,
        networkState,
        signalOnline,
        setProgress,
        clearItemProgress,
        loadInstalledStatus,
      }),
    [
      activeLanguage,
      clearItemProgress,
      loadInstalledStatus,
      networkState,
      setProgress,
      signalOnline,
      t,
    ],
  );

  const handleDelete = useCallback(
    (item: StoreAddon) =>
      executeAddonDelete({ item, installed, t, loadInstalledStatus }),
    [installed, loadInstalledStatus, t],
  );

  const handleQuickAdd = useCallback(
    (item: StoreAddon) =>
      executeAddonQuickAdd({
        item,
        standaloneWidgets,
        router,
        t,
        loadInstalledStatus,
      }),
    [loadInstalledStatus, router, standaloneWidgets, t],
  );

  return { handleDownload, handleDelete, handleQuickAdd };
};

const readInitialSignalTelemetry = (): SignalTelemetryState => {
  const info = getNavigatorNetworkInfo();
  return {
    isOnline: info.navigatorOnline !== false,
    latencyMs: info.rttMs,
    effectiveType: info.effectiveType,
    downlinkMbps: info.downlinkMbps,
  };
};

const useAddonsStoreState = () => {
  const [addons, setAddons] = useState<StoreAddon[]>([]);
  const [installed, setInstalled] = useState<Record<string, InstalledAddon>>(
    {},
  );
  const [standaloneWidgets, setStandaloneWidgets] = useState<
    Record<string, InstalledStandaloneWidget>
  >({});
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [networkState, setNetworkState] = useState<NetworkState>("checking");
  const [storeError, setStoreError] = useState(false);
  const [signalTelemetry, setSignalTelemetry] = useState<SignalTelemetryState>(
    readInitialSignalTelemetry,
  );
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);

  const clearItemProgress = useCallback((addonId: string) => {
    setProgress((prev) => {
      const next = { ...prev };
      delete next[addonId];
      return next;
    });
  }, []);

  const loadInstalledStatus = useCallback(async () => {
    const [status, widgets] = await Promise.all([
      getInstalledAddons(),
      getInstalledStandaloneWidgets(),
    ]);
    setInstalled(status);
    setStandaloneWidgets(widgets);
  }, []);

  const applyProbeSnapshot = useCallback(
    (probe: Awaited<ReturnType<typeof probeStoreConnectivity>>) => {
      setSignalTelemetry(toSignalTelemetry(probe));
    },
    [],
  );

  return {
    addons,
    setAddons,
    installed,
    setInstalled,
    standaloneWidgets,
    setStandaloneWidgets,
    loading,
    setLoading,
    progress,
    setProgress,
    clearItemProgress,
    networkState,
    setNetworkState,
    storeError,
    setStoreError,
    signalTelemetry,
    pendingRequestsCount,
    setPendingRequestsCount,
    loadInstalledStatus,
    applyProbeSnapshot,
  };
};

const useAddonsCatalogSync = (state: ReturnType<typeof useAddonsStoreState>) => {
  const fetchCatalog = useCatalogLoader({
    setAddons: state.setAddons,
    setInstalled: state.setInstalled,
    setStandaloneWidgets: state.setStandaloneWidgets,
    setLoading: state.setLoading,
    setNetworkState: state.setNetworkState,
    setStoreError: state.setStoreError,
    applyProbeSnapshot: state.applyProbeSnapshot,
  });
  useStoreConnectivitySync({
    applyProbeSnapshot: state.applyProbeSnapshot,
    clearItemProgress: state.clearItemProgress,
    loadInstalledStatus: state.loadInstalledStatus,
    setNetworkState: state.setNetworkState,
    setStoreError: state.setStoreError,
    setProgress: state.setProgress,
    setPendingRequestsCount: state.setPendingRequestsCount,
  });
  return fetchCatalog;
};

export const useAddonsStoreController = ({
  t,
  activeLanguage,
  router,
}: {
  t: TranslateFn;
  activeLanguage: string;
  router: AppRouter;
}) => {
  const state = useAddonsStoreState();
  const fetchCatalog = useAddonsCatalogSync(state);
  const mutations = useAddonCatalogMutations({
    t,
    activeLanguage,
    router,
    installed: state.installed,
    standaloneWidgets: state.standaloneWidgets,
    networkState: state.networkState,
    signalOnline: state.signalTelemetry.isOnline,
    setProgress: state.setProgress,
    clearItemProgress: state.clearItemProgress,
    loadInstalledStatus: state.loadInstalledStatus,
  });
  const { setLoading } = state;
  const retryFetchCatalog = useCallback(() => {
    setLoading(true);
    void fetchCatalog();
  }, [fetchCatalog, setLoading]);

  return {
    addons: state.addons,
    installed: state.installed,
    standaloneWidgets: state.standaloneWidgets,
    loading: state.loading,
    progress: state.progress,
    networkState: state.networkState,
    storeError: state.storeError,
    signalTelemetry: state.signalTelemetry,
    pendingRequestsCount: state.pendingRequestsCount,
    retryFetchCatalog,
    ...mutations,
  };
};
