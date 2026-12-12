import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import {
  addStandaloneAddonToScreen,
  downloadAddon,
  fetchAddonDefinition,
  getCachedAddonCatalog,
  getCachedAddonDefinition,
  getFallbackAddonCatalog,
  getFallbackAddonDefinition,
  getInstalledAddons,
  getInstalledStandaloneWidgets,
  getAddonScreenPlacements,
  loadAddonCatalog,
  normalizeAddonScreenId,
  removeAddon,
  removeStandaloneAddonFromScreen,
  resolveAddonDefaultScreen,
  resolveAddonDeliveryTarget,
} from "../../utils/addonManager";
import { getUnifiedWidgetRegistry } from "../customization/builtInRegistry";
import {
  useCustomizationStore,
  type AddItemResult,
  type LayoutItem,
} from "../../store/customizationStore";
import type {
  AddonDeliveryDescriptor,
  AddonDeliveryTarget,
  AddonCatalogEntry,
  AddonDefinition,
  AddonTranslation,
  InstalledAddon,
  InstalledStandaloneWidget,
} from "../../utils/addonManager";
import { useTranslation } from "react-i18next";
import AddonErrorBoundary from "../../components/AddonErrorBoundary";
import { useAddonTranslator } from "../../i18n/addonTranslations";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";

type StoreAddon = Partial<AddonDefinition> &
  AddonCatalogEntry & { definitionAvailable: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getDeliveryTarget = (addon: StoreAddon): AddonDeliveryTarget => {
  const descriptor: AddonDeliveryDescriptor = {
    id: addon.id,
    type: addon.type ?? "",
    ...(addon.deliveryTarget ? { deliveryTarget: addon.deliveryTarget } : {}),
    ...(addon.defaultSize !== undefined
      ? { defaultSize: addon.defaultSize }
      : {}),
    ...(Array.isArray(addon.supportedSizes)
      ? { supportedSizes: addon.supportedSizes }
      : {}),
    ...(typeof addon.defaultScreen === "string"
      ? { defaultScreen: addon.defaultScreen }
      : {}),
    ...(typeof addon.domain === "string" ? { domain: addon.domain } : {}),
  };
  return resolveAddonDeliveryTarget(descriptor);
};

const getAddonScreenDestination = (screenId: string) => {
  const normalizedScreenId = normalizeAddonScreenId(screenId);
  if (normalizedScreenId === "foods") {
    return {
      screenId: normalizedScreenId,
      route: "/(auth)/(tabs)/(foods)" as const,
    };
  }
  if (normalizedScreenId === "achievements") {
    return {
      screenId: normalizedScreenId,
      route: "/(auth)/(tabs)/(achievements)" as const,
    };
  }
  if (normalizedScreenId === "transformation") {
    return {
      screenId: normalizedScreenId,
      route: "/(auth)/(tabs)/(transformation)" as const,
    };
  }
  if (normalizedScreenId === "profile") {
    return {
      screenId: normalizedScreenId,
      route: "/(auth)/(tabs)/(profile)" as const,
    };
  }
  return {
    screenId: normalizedScreenId,
    route: "/(auth)/(tabs)/(home)" as const,
  };
};

const findLocalizedText = (value: unknown): AddonTranslation | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.title === "string" ||
    typeof value.description === "string"
  ) {
    return {
      ...(typeof value.title === "string" ? { title: value.title } : {}),
      ...(typeof value.description === "string"
        ? { description: value.description }
        : {}),
    };
  }

  for (const nestedValue of Object.values(value)) {
    const localizedText = findLocalizedText(nestedValue);
    if (localizedText) return localizedText;
  }
  return undefined;
};

const findLocalizedValue = (
  value: unknown,
  key: string,
): string | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value[key] === "string") return value[key] as string;
  for (const nestedValue of Object.values(value)) {
    const localizedValue = findLocalizedValue(nestedValue, key);
    if (localizedValue) return localizedValue;
  }
  return undefined;
};

const getAddonMessage = (
  addon: StoreAddon,
  key: string,
  language: string,
): string | undefined => {
  const translations = addon.translations ?? {};
  const languageCode = language.toLowerCase().split("-")[0];
  const localizedBundles = [
    translations[language],
    translations[languageCode],
    translations.en,
    translations.ar,
  ];
  for (const bundle of localizedBundles) {
    const message = findLocalizedValue(bundle, key);
    if (message) return message;
  }
  return undefined;
};

const getLocalizedText = (addon: StoreAddon, language: string) => {
  const translations = addon.translations ?? {};
  const languageCode = language.toLowerCase().split("-")[0];
  const candidates = [
    translations[language],
    translations[languageCode],
    translations.en,
    translations.ar,
    ...Object.values(translations),
  ]
    .map(findLocalizedText)
    .filter((translation) => translation !== undefined);

  return {
    title:
      candidates.find((translation) => translation.title)?.title ?? addon.id,
    description:
      candidates.find((translation) => translation.description)?.description ??
      "",
  };
};

interface AddonStoreCardProps {
  item: StoreAddon;
  installed: boolean;
  installedVersion?: string;
  updateAvailable: boolean;
  progress?: number;
  networkAvailable: boolean;
  language: string;
  deliveryTarget: AddonDeliveryTarget;
  showQuickAdd: boolean;
  placedOnScreen: boolean;
  labels: {
    requiresNetwork: string;
    worksOffline: string;
    offlineUnavailable: string;
    download: string;
    update: string;
    delete: string;
    installed: string;
    installedVersion: string;
    standaloneWidget: string;
    embeddedData: string;
    quickAdd: string;
    addedToScreen: string;
    retry: string;
    hide: string;
    remove: string;
    renderError: string;
    progress: (value: number) => string;
  };
  onDownload: (item: StoreAddon) => void;
  onDelete: (item: StoreAddon) => void;
  onQuickAdd: (item: StoreAddon) => void;
}

const AddonStoreCard = ({
  item,
  installed,
  installedVersion,
  updateAvailable,
  progress,
  networkAvailable,
  language,
  deliveryTarget,
  showQuickAdd,
  placedOnScreen,
  labels,
  onDownload,
  onDelete,
  onQuickAdd,
}: AddonStoreCardProps) => {
  const { t: tAddon } = useAddonTranslator(item.id);
  const addonText = getLocalizedText(item, language);
  const networkMessage =
    getAddonMessage(item, "internetRequired", language) ||
    tAddon("internetRequired") ||
    labels.requiresNetwork;
  const installedVersionLabel = installedVersion
    ? `${labels.installedVersion}: ${installedVersion}`
    : undefined;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{addonText.title}</Text>
      {addonText.description ? (
        <Text style={styles.desc}>{addonText.description}</Text>
      ) : null}
      <Text style={styles.networkRequirement}>
        {item.requiresNetwork
          ? networkAvailable
            ? labels.requiresNetwork
            : networkMessage
          : labels.worksOffline}
      </Text>
      <Text style={styles.destinationBadge}>
        {deliveryTarget === "standalone_widget"
          ? labels.standaloneWidget
          : labels.embeddedData}
      </Text>
      {!item.definitionAvailable ? (
        <Text style={styles.offlineNotice}>{labels.offlineUnavailable}</Text>
      ) : null}

      {installed ? (
        <>
          <Text style={styles.installedText}>{labels.installed}</Text>
          {installedVersionLabel ? (
            <Text style={styles.installedVersionText}>
              {installedVersionLabel}
            </Text>
          ) : null}
          {updateAvailable ? (
            progress !== undefined ? (
              <Text style={styles.progressText}>
                {labels.progress(progress)}
              </Text>
            ) : (
              <TouchableOpacity
                style={styles.downloadBtn}
                onPress={() => onDownload(item)}
              >
                <Text style={styles.btnText}>{labels.update}</Text>
              </TouchableOpacity>
            )
          ) : null}
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => onDelete(item)}
          >
            <Text style={styles.btnText}>{labels.delete}</Text>
          </TouchableOpacity>
          {showQuickAdd ? (
            <TouchableOpacity
              style={styles.quickAddBtn}
              onPress={() => onQuickAdd(item)}
            >
              <Text style={styles.btnText}>
                {placedOnScreen ? labels.addedToScreen : labels.quickAdd}
              </Text>
            </TouchableOpacity>
          ) : null}
        </>
      ) : progress !== undefined ? (
        <Text style={styles.progressText}>{labels.progress(progress)}</Text>
      ) : (
        <TouchableOpacity
          style={styles.downloadBtn}
          onPress={() => onDownload(item)}
        >
          <Text style={styles.btnText}>{labels.download}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const loadCatalogItems = async (
  entries: AddonCatalogEntry[],
  source: "network" | "cache",
  installed: Record<string, InstalledAddon>,
) => {
  let requiredAddonUnavailable = false;
  const items = await Promise.all(
    entries.map(async (entry): Promise<StoreAddon> => {
      if (source === "cache") {
        const cached =
          (await getCachedAddonDefinition(entry.id)) ??
          installed[entry.id]?.addon ??
          getFallbackAddonDefinition(entry.id);
        return cached
          ? {
              ...cached,
              ...entry,
              file: entry.file,
              definitionAvailable: true,
            }
          : {
              ...entry,
              schemaVersion: 1,
              version: entry.version ?? "unknown",
              type: "catalog_entry",
              requiresNetwork: entry.requiresNetwork ?? false,
              translations: {},
              config: {},
              definitionAvailable: false,
            };
      }

      try {
        const definition = await fetchAddonDefinition(entry);
        return {
          ...entry,
          ...definition,
          file: entry.file,
          definitionAvailable: true,
        };
      } catch (error) {
        const networkFailure =
          error instanceof TypeError ||
          (error instanceof Error &&
            (error.name === "AbortError" ||
              error.message === "ADDON_NETWORK_UNAVAILABLE" ||
              error.message === "ADDON_REQUEST_FAILED"));
        if (networkFailure) {
          requiredAddonUnavailable = true;
        }
        const fallback =
          (await getCachedAddonDefinition(entry.id)) ??
          installed[entry.id]?.addon ??
          getFallbackAddonDefinition(entry.id);
        if (fallback) {
          return {
            ...fallback,
            ...entry,
            file: entry.file,
            definitionAvailable: true,
          };
        }
        console.warn(`Could not load addon ${entry.id}:`, error);
        return {
          ...entry,
          schemaVersion: 1,
          version: entry.version ?? "unknown",
          type: "catalog_entry",
          requiresNetwork: entry.requiresNetwork ?? false,
          translations: {},
          config: {},
          definitionAvailable: false,
        };
      }
    }),
  );

  return {
    items,
    networkAvailable: source === "network" && !requiredAddonUnavailable,
  };
};

export default function AddonsStoreScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [addons, setAddons] = useState<StoreAddon[]>([]);
  const [installed, setInstalled] = useState<Record<string, InstalledAddon>>(
    {},
  );
  const [standaloneWidgets, setStandaloneWidgets] = useState<
    Record<string, InstalledStandaloneWidget>
  >({});
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<{ [key: string]: number }>({});
  const [networkState, setNetworkState] = useState<
    "checking" | "online" | "offline"
  >("checking");
  const [hiddenAddonIds, setHiddenAddonIds] = useState<Record<string, boolean>>(
    {},
  );

  const fetchCatalog = async () => {
    let hasCachedCatalog = false;
    let installedSnapshot: Record<string, InstalledAddon> = {};
    try {
      installedSnapshot = await getInstalledAddons();
      setInstalled(installedSnapshot);
      setStandaloneWidgets(await getInstalledStandaloneWidgets());
      const cachedCatalog = await getCachedAddonCatalog();
      if (cachedCatalog) {
        hasCachedCatalog = true;
        const cachedItems = await loadCatalogItems(
          cachedCatalog.entries,
          "cache",
          installedSnapshot,
        );
        setAddons(cachedItems.items);
        setNetworkState("checking");
        setLoading(false);
      }

      const catalog = await loadAddonCatalog();
      const freshItems = await loadCatalogItems(
        catalog.entries,
        catalog.source,
        installedSnapshot,
      );
      setAddons(freshItems.items);
      setNetworkState(freshItems.networkAvailable ? "online" : "offline");

      if (freshItems.items.some((addon) => !addon.definitionAvailable)) {
        Alert.alert(
          t("addonsStore.error_title"),
          t("addonsStore.failed_load_addon"),
        );
      }
    } catch (error) {
      console.warn("Could not load the addons catalog:", error);
      setNetworkState("offline");
      if (!hasCachedCatalog) {
        const fallbackCatalog = getFallbackAddonCatalog();
        const fallbackItems = await loadCatalogItems(
          fallbackCatalog.entries,
          "cache",
          installedSnapshot,
        );
        setAddons(fallbackItems.items);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadInstalledStatus = async () => {
    const [status, widgets] = await Promise.all([
      getInstalledAddons(),
      getInstalledStandaloneWidgets(),
    ]);
    setInstalled(status);
    setStandaloneWidgets(widgets);
  };

  useEffect(() => {
    // The catalog and installed state are loaded asynchronously on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchCatalog();
    // The loaders are stable for the lifetime of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDownload = async (item: StoreAddon) => {
    try {
      if (!item.file) {
        throw new Error("ADDON_FILE_MISSING");
      }
      setProgress((prev) => ({ ...prev, [item.id]: 0 }));
      await downloadAddon(
        item.id,
        item.file,
        (p) => {
          setProgress((prev) => ({ ...prev, [item.id]: p }));
        },
        item.requiresNetwork === true,
      );
      setProgress((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await loadInstalledStatus();
      const { title } = getLocalizedText(
        item,
        i18n.resolvedLanguage ?? i18n.language,
      );
      Alert.alert(
        t("addonsStore.success_title"),
        `${title} ${t("addonsStore.download_success")}`,
      );
    } catch (error) {
      setProgress((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      console.error(`Could not install addon ${item.id}:`, error);
      Alert.alert(
        t("addonsStore.error_title"),
        error instanceof Error && error.message === "ADDON_NETWORK_UNAVAILABLE"
          ? (getAddonMessage(
              item,
              "internetRequired",
              i18n.resolvedLanguage ?? i18n.language,
            ) ?? t("addonsStore.requires_network"))
          : t("addonsStore.download_failed"),
      );
    }
  };

  const handleDelete = async (item: StoreAddon) => {
    try {
      if (installed[item.id]) {
        await removeAddon(item.id, installed[item.id].localUri);
        useCustomizationStore.getState().removeAddonFromLayouts(item.id);
        await loadInstalledStatus();
        Alert.alert(
          t("addonsStore.delete_title"),
          t("addonsStore.addon_removed"),
        );
      }
    } catch (error) {
      console.error(`Could not remove addon ${item.id}:`, error);
      Alert.alert(
        t("addonsStore.error_title"),
        t("addonsStore.delete_failed", {
          defaultValue: "Could not remove addon.",
        }),
      );
    }
  };

  const handleQuickAdd = async (item: StoreAddon) => {
    const widget = standaloneWidgets[item.id];
    if (!widget) return;
    try {
      const requestedScreen = resolveAddonDefaultScreen(widget);
      const destination = getAddonScreenDestination(requestedScreen);
      const registry = await getUnifiedWidgetRegistry(destination.screenId);
      const descriptor = registry.find((entry) => entry.id === item.id);
      if (!descriptor) {
        throw new Error("ADDON_WIDGET_NOT_REGISTERED_FOR_SCREEN");
      }

      const commitAddedWidget = async (
        result: AddItemResult,
        replaced?: LayoutItem,
      ) => {
        if (result.status !== "added") return;
        const state = useCustomizationStore.getState();
        if (state.isEditing) {
          router.back();
          return;
        }

        let newPlacementAdded = false;
        let oldPlacementRemoved = false;
        try {
          const placement = await addStandaloneAddonToScreen(
            item.id,
            destination.screenId,
            {
              instanceId: result.item.instanceId,
              order: result.item.order,
              size: result.item.size,
              position: {
                x: result.item.col ?? 0,
                y: result.item.row ?? result.item.order,
              },
            },
          );
          newPlacementAdded = placement.added;
          if (replaced?.source === "addon") {
            await removeStandaloneAddonFromScreen(
              replaced.widgetId,
              destination.screenId,
              replaced.instanceId,
            );
            oldPlacementRemoved = true;
          }
          await loadInstalledStatus();
          router.push(destination.route as Href);
        } catch (error) {
          if (newPlacementAdded) {
            await removeStandaloneAddonFromScreen(
              item.id,
              destination.screenId,
              result.item.instanceId,
            ).catch((rollbackError: unknown) => {
              console.error(
                "Could not roll back the new addon placement:",
                rollbackError,
              );
            });
          }
          if (oldPlacementRemoved && replaced?.source === "addon") {
            await addStandaloneAddonToScreen(
              replaced.widgetId,
              destination.screenId,
              {
                instanceId: replaced.instanceId,
                order: replaced.order,
                size: replaced.size,
                position: {
                  x: replaced.col ?? 0,
                  y: replaced.row ?? replaced.order,
                },
              },
            ).catch((rollbackError: unknown) => {
              console.error(
                "Could not restore the replaced addon placement:",
                rollbackError,
              );
            });
          }
          if (replaced) {
            state.rollbackReplacement(
              destination.screenId,
              result.item.instanceId,
              replaced,
            );
          } else {
            state.removeItem(destination.screenId, result.item.instanceId);
          }
          throw error;
        }
      };

      const result = useCustomizationStore
        .getState()
        .addItem(destination.screenId, descriptor, {
          size: widget.size ?? widget.defaultSize,
        });
      if (result.status === "conflict") {
        Alert.alert(
          t("customization.prefixConflict"),
          t("customization.conflictMessage"),
          [
            {
              text: t("customization.replace"),
              onPress: () => {
                const added = useCustomizationStore
                  .getState()
                  .resolveConflictAndAdd(
                    destination.screenId,
                    descriptor,
                    "replace",
                    result.item.instanceId,
                  );
                if (added.status === "added") {
                  void commitAddedWidget(added, result.item).catch((error) => {
                    console.error(`Could not add addon ${item.id}:`, error);
                    Alert.alert(
                      t("addonsStore.error_title"),
                      t("addonsStore.quick_add_failed", {
                        defaultValue: "Could not add this add-on to a screen.",
                      }),
                    );
                  });
                } else {
                  Alert.alert(
                    t("customization.duplicateTitle"),
                    t("customization.duplicateMessage"),
                  );
                }
              },
            },
            {
              text: t("customization.keepBoth"),
              onPress: () => {
                const added = useCustomizationStore
                  .getState()
                  .resolveConflictAndAdd(
                    destination.screenId,
                    descriptor,
                    "keep_both",
                  );
                if (added.status === "added") {
                  void commitAddedWidget(added).catch((error) => {
                    console.error(`Could not add addon ${item.id}:`, error);
                    Alert.alert(
                      t("addonsStore.error_title"),
                      t("addonsStore.quick_add_failed", {
                        defaultValue: "Could not add this add-on to a screen.",
                      }),
                    );
                  });
                }
              },
            },
            {
              text: t("customization.cancelConflict"),
              style: "cancel",
            },
          ],
        );
        return;
      }
      if (result.status !== "added") {
        throw new Error("ADDON_WIDGET_COULD_NOT_BE_ADDED");
      }
      await commitAddedWidget(result);
    } catch (error) {
      console.error(`Could not add addon ${item.id} to a screen:`, error);
      Alert.alert(
        t("addonsStore.error_title"),
        t("addonsStore.quick_add_failed", {
          defaultValue: "Could not add this add-on to a screen.",
        }),
      );
    }
  };

  const visibleAddons = addons.filter((addon) => !hiddenAddonIds[addon.id]);

  const labels = {
    requiresNetwork: t("addonsStore.requires_network"),
    worksOffline: t("addonsStore.works_offline"),
    offlineUnavailable: t("addonsStore.details_unavailable", {
      defaultValue: "Details unavailable.",
    }),
    download: t("addonsStore.download_btn"),
    update: t("addonsStore.update_btn", { defaultValue: "Update" }),
    delete: t("addonsStore.delete_btn"),
    installed: t("addonsStore.installed", { defaultValue: "Installed" }),
    installedVersion: t("addonsStore.installed_version", {
      defaultValue: "Version",
    }),
    standaloneWidget: t("addonsStore.standalone_widget", {
      defaultValue: "Standalone widget",
    }),
    embeddedData: t("addonsStore.embedded_data", {
      defaultValue: "Embedded data",
    }),
    quickAdd: t("addonsStore.quick_add", { defaultValue: "Add to screen" }),
    addedToScreen: t("addonsStore.added_to_screen", {
      defaultValue: "Added · open screen",
    }),
    retry: t("addonsStore.retry", { defaultValue: "Retry" }),
    hide: t("addonsStore.hide", { defaultValue: "Hide" }),
    remove: t("addonsStore.delete_btn"),
    renderError: t("addonsStore.render_error", {
      defaultValue: "This add-on could not be displayed.",
    }),
    progress: (value: number) =>
      t("addonsStore.progress_display", { progress: value }),
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#4CAF50" />
        <Text style={styles.loadingText}>{t("addonsStore.loading_store")}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.connectionStatus}>
        {networkState === "online"
          ? t("addonsStore.online_catalog", {
              defaultValue: "Connected to the add-on store.",
            })
          : networkState === "checking"
            ? t("addonsStore.checking_catalog", {
                defaultValue: "Checking connection; showing saved catalog.",
              })
            : t("addonsStore.offline_catalog", {
                defaultValue: "Offline — showing the last saved catalog.",
              })}
      </Text>
      <FlatList
        data={visibleAddons}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isInstalled = installed[item.id]?.installed;
          const installedVersion = installed[item.id]?.addon?.version;
          const deliveryTarget = getDeliveryTarget(item);
          const standaloneWidget = standaloneWidgets[item.id];
          const requestedScreen = standaloneWidget
            ? resolveAddonDefaultScreen(standaloneWidget)
            : "";
          const targetScreen = requestedScreen
            ? getAddonScreenDestination(requestedScreen).screenId
            : "";
          const currentProgress = progress[item.id];
          return (
            <AddonErrorBoundary
              addonId={item.id}
              fallbackMessage={labels.renderError}
              retryLabel={labels.retry}
              hideLabel={labels.hide}
              removeLabel={labels.remove}
              onHide={() =>
                setHiddenAddonIds((previous) => ({
                  ...previous,
                  [item.id]: true,
                }))
              }
              onRemove={isInstalled ? () => void handleDelete(item) : undefined}
            >
              <AddonStoreCard
                item={item}
                installed={isInstalled}
                installedVersion={installedVersion}
                updateAvailable={
                  isInstalled &&
                  typeof item.version === "string" &&
                  item.version !== "unknown" &&
                  typeof installedVersion === "string" &&
                  installedVersion !== item.version
                }
                progress={currentProgress}
                networkAvailable={networkState === "online"}
                language={i18n.resolvedLanguage ?? i18n.language}
                deliveryTarget={deliveryTarget}
                showQuickAdd={
                  isInstalled &&
                  deliveryTarget === "standalone_widget" &&
                  standaloneWidget !== undefined
                }
                placedOnScreen={
                  targetScreen !== "" &&
                  standaloneWidget !== undefined &&
                  getAddonScreenPlacements(standaloneWidget, targetScreen)
                    .length > 0
                }
                labels={labels}
                onDownload={(addon) => void handleDownload(addon)}
                onDelete={(addon) => void handleDelete(addon)}
                onQuickAdd={(addon) => void handleQuickAdd(addon)}
              />
            </AddonErrorBoundary>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121212", padding: 16 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#121212",
  },
  loadingText: { color: "#fff", marginTop: 10 },
  headerTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#fff",
    marginBottom: 20,
    textAlign: "center",
  },
  card: {
    backgroundColor: "#1e1e1e",
    padding: 16,
    borderRadius: 12,
    marginBottom: 15,
  },
  title: { fontSize: 18, fontWeight: "bold", color: "#fff", marginBottom: 5 },
  desc: { color: "#aaa", fontSize: 14, marginBottom: 10 },
  networkRequirement: { color: "#ff9800", fontSize: 12, marginBottom: 10 },
  destinationBadge: {
    color: "#90caf9",
    fontSize: 12,
    marginBottom: 10,
  },
  connectionStatus: {
    color: "#aaa",
    fontSize: 12,
    marginBottom: 12,
    textAlign: "center",
  },
  installedText: { color: "#8bc34a", fontSize: 12, marginBottom: 8 },
  installedVersionText: {
    color: "#aaa",
    fontSize: 12,
    marginBottom: 8,
  },
  offlineNotice: { color: "#ffb74d", fontSize: 12, marginBottom: 10 },
  downloadBtn: {
    backgroundColor: "#4CAF50",
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  deleteBtn: {
    backgroundColor: "#f44336",
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  quickAddBtn: {
    backgroundColor: "#1976d2",
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 8,
  },
  btnText: { color: "#fff", fontWeight: "bold" },
  progressText: { color: "#ff9800", textAlign: "center", fontWeight: "bold" },
});
