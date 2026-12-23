import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  AppState,
  Platform,
  useColorScheme,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  ADDON_CATALOG_URL,
  addStandaloneAddonToScreen,
  downloadAddon,
  fetchAddonDefinitionWithMetadata,
  getCachedAddonCatalog,
  getCachedAddonDefinition,
  getInstalledAddons,
  getInstalledStandaloneWidgets,
  getAddonScreenPlacements,
  loadLiveAddonCatalog,
  normalizeAddonScreenId,
  removeAddon,
  removeStandaloneAddonFromScreen,
  resolveAddonDefaultScreen,
  resolveAddonDeliveryTarget,
} from "../../utils/addonManager";
import StoreStatusBar from "../../components/StoreStatusBar";
import StoreCategoryGrid from "../../components/StoreCategoryGrid";
import StoreItemDetailsModal from "../../components/StoreItemDetailsModal";
import { useProportionalScale } from "../../utils/scaling";
import {
  classifySignalQuality,
  countActiveDownloads,
  resolveStoreConnectionStatus,
} from "../../utils/storeStatusLogic";
import {
  countAddonsByCategory,
  filterAddonsByCategory,
  getStoreCategoryDescriptor,
  resolveStoreCategory,
  type StoreCategoryId,
} from "../../utils/storeCategories";
import {
  resolveLiveStoreImageUrl,
  resolveStoreItemSizeBytes,
  resolveStoreItemTypeKey,
} from "../../utils/storeItemMetadata";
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
import type {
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
  AddonCatalogEntry & {
    definitionAvailable: boolean;
    sizeBytes?: number;
  };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getDeliveryTarget = (addon: StoreAddon): AddonDeliveryTarget =>
  resolveAddonDeliveryTarget(addon);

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

const resolveAddonItemCount = (addon: StoreAddon): number | undefined => {
  const config = addon.config;
  if (!isRecord(config)) return undefined;
  if (typeof config.count === "number" && Number.isFinite(config.count)) {
    return config.count;
  }
  for (const value of Object.values(config)) {
    if (Array.isArray(value)) {
      return value.length;
    }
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

  const rawDescription =
    candidates.find((translation) => translation.description)?.description ??
    (typeof addon.description === "string" ? addon.description : "");
  const count = resolveAddonItemCount(addon);
  let description =
    count !== undefined
      ? rawDescription.replace(/\{\{\s*count\s*\}\}/g, String(count))
      : rawDescription;

  if (isRecord(addon.config)) {
    description = description.replace(
      /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
      (_, key) => {
        const val =
          (addon.config as Record<string, unknown>)[key] ??
          (addon as Record<string, unknown>)[key];
        return val !== undefined ? String(val) : `{{${key}}}`;
      },
    );
  }

  const directTitle =
    (typeof addon.title === "string" && addon.title.trim()) ||
    (typeof addon.name === "string" && addon.name.trim()) ||
    undefined;

  return {
    title:
      candidates.find((translation) => translation.title)?.title ??
      directTitle ??
      addon.id,
    description,
  };
};

const VALID_IONICON_NAMES = new Set(Object.keys(Ionicons.glyphMap ?? {}));

const resolveSafeIconName = (
  candidate: string | undefined,
): keyof typeof Ionicons.glyphMap => {
  if (candidate && VALID_IONICON_NAMES.has(candidate)) {
    return candidate as keyof typeof Ionicons.glyphMap;
  }
  return "cube-outline";
};

interface AddonStoreCardProps {
  item: StoreAddon;
  installed: boolean;
  installedVersion?: string;
  updateAvailable: boolean;
  progress?: number;
  networkAvailable: boolean;
  isRTL: boolean;
  language: string;
  imageUrl?: string;
  fallbackIconName?: string;
  accentColor: string;
  showQuickAdd: boolean;
  placedOnScreen: boolean;
  labels: {
    requiresNetwork: string;
    offlineUnavailable: string;
    download: string;
    update: string;
    delete: string;
    installed: string;
    installedVersion: string;
    quickAdd: string;
    addedToScreen: string;
    infoMark: string;
    detailsButtonA11y: (name: string) => string;
    imageA11y: (name: string) => string;
    progress: (value: number) => string;
  };
  isDark: boolean;
  onOpenDetails: (item: StoreAddon) => void;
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
  isRTL,
  language,
  imageUrl,
  fallbackIconName,
  accentColor,
  showQuickAdd,
  placedOnScreen,
  labels,
  isDark,
  onOpenDetails,
  onDownload,
  onDelete,
  onQuickAdd,
}: AddonStoreCardProps) => {
  const { t: tAddon } = useAddonTranslator(item.id);
  const { scale, responsiveSize } = useProportionalScale();
  const [imageStatusByUri, setImageStatusByUri] = useState<{
    uri: string;
    status: "loading" | "loaded" | "error";
  } | null>(null);

  const imageState: "idle" | "loading" | "loaded" | "error" = !imageUrl
    ? "idle"
    : imageStatusByUri?.uri === imageUrl
      ? imageStatusByUri.status
      : "loading";

  const addonText = getLocalizedText(item, language);
  const networkMessage =
    getAddonMessage(item, "internetRequired", language) ||
    tAddon("internetRequired") ||
    labels.requiresNetwork;
  const installedVersionLabel = installedVersion
    ? `${labels.installedVersion}: ${installedVersion}`
    : undefined;

  const thumbSize = responsiveSize(28, { min: 26, max: 34 });
  const iconSize = responsiveSize(15, { min: 14, max: 18 });
  const infoCircleSize = responsiveSize(20, { min: 19, max: 24 });
  const nameFontSize = responsiveSize(13.5, { min: 12.5, max: 16 });
  const actionFontSize = responsiveSize(11.5, { min: 10.5, max: 12.5 });
  const actionPadX = scale(10, { min: 8, max: 12 });
  const actionPadY = responsiveSize(5, { min: 4, max: 6 });

  const safeIconName = resolveSafeIconName(fallbackIconName);
  const showLiveImage = Boolean(imageUrl) && imageState !== "error";

  return (
    <View
      testID={`store-addon-card-${item.id}`}
      style={[
        styles.card,
        {
          direction: isRTL ? "rtl" : "ltr",
          backgroundColor: isDark ? "#18181B" : "#FFFFFF",
          borderColor: isDark ? "#27272A" : "#E2E8F0",
        },
      ]}
    >
      <View
        style={[
          styles.cardHeaderRow,
          { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
        ]}
      >
        <View
          style={[
            styles.cardTitleGroup,
            { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
          ]}
        >
          <View
            style={[
              styles.thumbSlot,
              {
                width: thumbSize,
                height: thumbSize,
                backgroundColor: isDark ? "#141418" : "#F8FAFC",
                borderColor: `${accentColor}44`,
              },
            ]}
            accessible
            accessibilityLabel={labels.imageA11y(addonText.title)}
          >
            {showLiveImage && imageUrl ? (
              <>
                <Image
                  testID="store-item-image"
                  source={{ uri: imageUrl }}
                  style={styles.thumbImage}
                  resizeMode="cover"
                  onLoadStart={() =>
                    setImageStatusByUri({ uri: imageUrl, status: "loading" })
                  }
                  onLoadEnd={() =>
                    setImageStatusByUri((prev) =>
                      prev?.uri === imageUrl && prev.status === "error"
                        ? prev
                        : { uri: imageUrl, status: "loaded" },
                    )
                  }
                  onLoad={() =>
                    setImageStatusByUri({ uri: imageUrl, status: "loaded" })
                  }
                  onError={() =>
                    setImageStatusByUri({ uri: imageUrl, status: "error" })
                  }
                />
                {imageState === "loading" ? (
                  <View style={styles.thumbLoadingOverlay}>
                    <ActivityIndicator size="small" color={accentColor} />
                  </View>
                ) : null}
              </>
            ) : (
              <View testID="store-item-image-fallback">
                <Ionicons
                  name={safeIconName}
                  size={iconSize}
                  color={accentColor}
                />
              </View>
            )}
          </View>

          <Text
            testID="store-item-name"
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.cardTitle,
              {
                fontSize: nameFontSize,
                color: isDark ? "#F4F4F5" : "#0F172A",
                textAlign: isRTL ? "right" : "left",
              },
            ]}
          >
            {addonText.title}
          </Text>

          <TouchableOpacity
            testID="store-item-details-btn"
            accessibilityRole="button"
            accessibilityLabel={labels.detailsButtonA11y(addonText.title)}
            onPress={() => onOpenDetails(item)}
            hitSlop={6}
            style={[
              styles.detailsCircleBtn,
              {
                width: infoCircleSize,
                height: infoCircleSize,
                borderRadius: infoCircleSize / 2,
                backgroundColor: isDark ? "#27272A" : "#F1F5F9",
                borderColor: isDark ? "#3F3F46" : "#CBD5E1",
              },
            ]}
          >
            <Text
              style={[
                styles.detailsCircleText,
                { color: isDark ? "#E4E4E7" : "#334155" },
              ]}
            >
              {labels.infoMark}
            </Text>
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.cardActionsGroup,
            { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
          ]}
        >
          {installed ? (
            <>
              {updateAvailable ? (
                progress !== undefined ? (
                  <Text style={styles.progressText}>
                    {labels.progress(progress)}
                  </Text>
                ) : (
                  <TouchableOpacity
                    testID="store-item-update-btn"
                    accessibilityRole="button"
                    accessibilityLabel={labels.update}
                    style={[
                      styles.compactActionBtn,
                      styles.downloadBtn,
                      {
                        paddingHorizontal: actionPadX,
                        paddingVertical: actionPadY,
                      },
                    ]}
                    onPress={() => onDownload(item)}
                  >
                    <Text style={[styles.btnText, { fontSize: actionFontSize }]}>
                      {labels.update}
                    </Text>
                  </TouchableOpacity>
                )
              ) : null}

              {showQuickAdd ? (
                <TouchableOpacity
                  testID="store-item-quick-add-btn"
                  accessibilityRole="button"
                  accessibilityLabel={
                    placedOnScreen ? labels.addedToScreen : labels.quickAdd
                  }
                  style={[
                    styles.compactActionBtn,
                    styles.quickAddBtn,
                    {
                      paddingHorizontal: actionPadX,
                      paddingVertical: actionPadY,
                    },
                  ]}
                  onPress={() => onQuickAdd(item)}
                >
                  <Text style={[styles.btnText, { fontSize: actionFontSize }]}>
                    {placedOnScreen ? labels.addedToScreen : labels.quickAdd}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                testID="store-item-delete-btn"
                accessibilityRole="button"
                accessibilityLabel={labels.delete}
                style={[
                  styles.compactActionBtn,
                  styles.deleteBtn,
                  {
                    paddingHorizontal: actionPadX,
                    paddingVertical: actionPadY,
                  },
                ]}
                onPress={() => onDelete(item)}
              >
                <Text style={[styles.btnText, { fontSize: actionFontSize }]}>
                  {labels.delete}
                </Text>
              </TouchableOpacity>
            </>
          ) : progress !== undefined ? (
            <Text style={styles.progressText}>{labels.progress(progress)}</Text>
          ) : (
            <TouchableOpacity
              testID="store-item-download-btn"
              accessibilityRole="button"
              accessibilityLabel={labels.download}
              style={[
                styles.compactActionBtn,
                styles.downloadBtn,
                {
                  paddingHorizontal: actionPadX,
                  paddingVertical: actionPadY,
                },
              ]}
              onPress={() => onDownload(item)}
            >
              <Text style={[styles.btnText, { fontSize: actionFontSize }]}>
                {labels.download}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {installed ? (
        <View
          style={[
            styles.statusRow,
            { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
          ]}
        >
          <Text style={styles.installedText}>{labels.installed}</Text>
          {installedVersionLabel ? (
            <Text style={styles.installedVersionText}>
              {installedVersionLabel}
            </Text>
          ) : null}
        </View>
      ) : null}

      {item.requiresNetwork && !networkAvailable ? (
        <Text
          style={[
            styles.networkRequirement,
            { textAlign: isRTL ? "right" : "left" },
          ]}
        >
          {networkMessage}
        </Text>
      ) : null}
      {!item.definitionAvailable ? (
        <Text
          style={[
            styles.offlineNotice,
            { textAlign: isRTL ? "right" : "left" },
          ]}
        >
          {labels.offlineUnavailable}
        </Text>
      ) : null}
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
          installed[entry.id]?.addon;
        return cached
          ? {
              ...entry,
              ...cached,
              file: entry.file,
              sizeBytes: resolveStoreItemSizeBytes(entry, cached),
              definitionAvailable: true,
            }
          : {
              ...entry,
              schemaVersion: 1,
              version: entry.version ?? "unknown",
              type: entry.type ?? "catalog_entry",
              requiresNetwork: entry.requiresNetwork ?? false,
              translations: {},
              config: {},
              sizeBytes: resolveStoreItemSizeBytes(entry),
              definitionAvailable: false,
            };
      }

      try {
        const { addon: definition, sizeBytes } =
          await fetchAddonDefinitionWithMetadata(entry);
        return {
          ...entry,
          ...definition,
          file: entry.file,
          sizeBytes:
            resolveStoreItemSizeBytes(definition) ??
            resolveStoreItemSizeBytes(entry) ??
            sizeBytes,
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
        const cached =
          (await getCachedAddonDefinition(entry.id)) ??
          installed[entry.id]?.addon;
        if (cached) {
          return {
            ...entry,
            ...cached,
            file: entry.file,
            sizeBytes: resolveStoreItemSizeBytes(entry, cached),
            definitionAvailable: true,
          };
        }
        console.warn(`Could not load addon ${entry.id}:`, error);
        return {
          ...entry,
          schemaVersion: 1,
          version: entry.version ?? "unknown",
          type: entry.type ?? "catalog_entry",
          requiresNetwork: entry.requiresNetwork ?? false,
          translations: {},
          config: {},
          sizeBytes: resolveStoreItemSizeBytes(entry),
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
  const colorScheme = useColorScheme();
  const isDark = colorScheme !== "light";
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
  const [storeError, setStoreError] = useState(false);
  const [signalTelemetry, setSignalTelemetry] = useState<{
    isOnline: boolean;
    latencyMs: number | null;
    effectiveType: string | null;
    downlinkMbps: number | null;
  }>(() => {
    const info = getNavigatorNetworkInfo();
    return {
      isOnline: info.navigatorOnline !== false,
      latencyMs: info.rttMs,
      effectiveType: info.effectiveType,
      downlinkMbps: info.downlinkMbps,
    };
  });
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [selectedCategory, setSelectedCategory] =
    useState<StoreCategoryId | null>(null);
  const [detailsAddon, setDetailsAddon] = useState<StoreAddon | null>(null);
  const [hiddenAddonIds, setHiddenAddonIds] = useState<Record<string, boolean>>(
    {},
  );

  const applyProbeSnapshot = (
    probe: Awaited<ReturnType<typeof probeStoreConnectivity>>,
  ) => {
    setSignalTelemetry({
      isOnline: probe.isOnline,
      latencyMs: probe.latencyMs,
      effectiveType: probe.effectiveType,
      downlinkMbps: probe.downlinkMbps,
    });
  };

  const fetchCatalog = async () => {
    let hasCachedCatalog = false;
    let installedSnapshot: Record<string, InstalledAddon> = {};
    const probePromise = probeStoreConnectivity(ADDON_CATALOG_URL).then(
      (probe) => {
        applyProbeSnapshot(probe);
        return probe;
      },
    );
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

      const catalog = await loadLiveAddonCatalog();
      const freshItems = await loadCatalogItems(
        catalog.entries,
        catalog.source,
        installedSnapshot,
      );
      const probe = await probePromise;
      applyProbeSnapshot(probe);
      setAddons(freshItems.items);
      if (freshItems.networkAvailable) {
        setNetworkState("online");
        setStoreError(false);
      } else {
        setNetworkState("offline");
        setStoreError(probe.isOnline && probe.hasHttpOrServerError);
      }

      if (freshItems.items.some((addon) => !addon.definitionAvailable)) {
        console.warn("Some addons definitions could not be fetched live.");
      }
    } catch (error) {
      console.warn("Could not load the addons catalog:", error);
      const probe = await probePromise.catch(() =>
        probeStoreConnectivity(ADDON_CATALOG_URL),
      );
      applyProbeSnapshot(probe);
      setNetworkState("offline");
      setStoreError(probe.isOnline);
      if (!hasCachedCatalog) {
        setAddons([]);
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

  useEffect(() => {
    let active = true;

    void getPendingOfflineRequests().then((items) => {
      if (active) setPendingRequestsCount(items.length);
    });
    const unsubscribeQueue = subscribeOfflineRequests((items) => {
      if (active) setPendingRequestsCount(items.length);
    });

    const processPendingOfflineRequests = async () => {
      try {
        const pending = await getPendingOfflineRequests();
        if (pending.length === 0) return;
        for (const req of pending) {
          if (req.type === "addon_download") {
            const payload = req.payload as { addonId?: string; file?: string };
            if (payload.addonId && payload.file) {
              try {
                setProgress((prev) => ({ ...prev, [payload.addonId!]: 0 }));
                await downloadAddon(
                  payload.addonId,
                  payload.file,
                  (p) => {
                    setProgress((prev) => ({ ...prev, [payload.addonId!]: p }));
                  },
                  true,
                );
                setProgress((prev) => {
                  const next = { ...prev };
                  delete next[payload.addonId!];
                  return next;
                });
                await removePendingOfflineRequest(req.id);
              } catch (err) {
                setProgress((prev) => {
                  const next = { ...prev };
                  delete next[payload.addonId!];
                  return next;
                });
                console.warn(`Could not auto-resume download for ${payload.addonId}:`, err);
              }
            }
          }
        }
        await loadInstalledStatus();
      } catch (error) {
        console.warn("Could not process pending offline requests:", error);
      }
    };

    const refreshConnectivity = async () => {
      const probe = await probeStoreConnectivity(ADDON_CATALOG_URL);
      if (!active) return;
      applyProbeSnapshot(probe);
      if (!probe.isOnline) {
        setNetworkState("offline");
        setStoreError(false);
      } else if (probe.catalogReachable) {
        setNetworkState("online");
        setStoreError(false);
        void processPendingOfflineRequests();
      } else if (probe.hasHttpOrServerError) {
        setNetworkState("offline");
        setStoreError(true);
      }
    };

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void refreshConnectivity();
      }
    });

    const navConnection = getNavigatorNetworkInfo().connection;
    const handleWebNetworkEvent = () => {
      void refreshConnectivity();
    };

    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      typeof window.addEventListener === "function"
    ) {
      window.addEventListener("online", handleWebNetworkEvent);
      window.addEventListener("offline", handleWebNetworkEvent);
      navConnection?.addEventListener?.("change", handleWebNetworkEvent);
    }

    return () => {
      active = false;
      unsubscribeQueue();
      appStateSub.remove();
      if (
        Platform.OS === "web" &&
        typeof window !== "undefined" &&
        typeof window.removeEventListener === "function"
      ) {
        window.removeEventListener("online", handleWebNetworkEvent);
        window.removeEventListener("offline", handleWebNetworkEvent);
        navConnection?.removeEventListener?.("change", handleWebNetworkEvent);
      }
    };
  }, []);

  const handleDownload = async (item: StoreAddon) => {
    if (!item.file) {
      throw new Error("ADDON_FILE_MISSING");
    }
    if (networkState === "offline" || !signalTelemetry.isOnline) {
      await enqueuePendingOfflineRequest({
        id: `addon:${item.id}`,
        type: "addon_download",
        createdAt: Date.now(),
        payload: {
          addonId: item.id,
          file: item.file ?? "",
        },
      });
      return;
    }

    try {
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
      await removePendingOfflineRequest(`addon:${item.id}`);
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
      if (
        (error instanceof Error &&
          error.message === "ADDON_NETWORK_UNAVAILABLE") ||
        !signalTelemetry.isOnline ||
        (typeof navigator !== "undefined" && !navigator.onLine)
      ) {
        void enqueuePendingOfflineRequest({
          id: `addon:${item.id}`,
          type: "addon_download",
          createdAt: Date.now(),
          payload: {
            addonId: item.id,
            file: item.file ?? "",
          },
        });
        return;
      }
      console.error(`Could not install addon ${item.id}:`, error);
      Alert.alert(
        t("addonsStore.error_title"),
        t("addonsStore.download_failed"),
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
        t("addonsStore.delete_failed"),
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
                      t("addonsStore.quick_add_failed"),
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
                      t("addonsStore.quick_add_failed"),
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
        t("addonsStore.quick_add_failed"),
      );
    }
  };

  const visibleAddons = addons.filter((addon) => !hiddenAddonIds[addon.id]);
  const categoryCounts = countAddonsByCategory(visibleAddons, getDeliveryTarget);
  const filteredAddons = filterAddonsByCategory(
    visibleAddons,
    selectedCategory,
    getDeliveryTarget,
  );
  const selectedCategoryDescriptor = selectedCategory
    ? getStoreCategoryDescriptor(selectedCategory)
    : undefined;

  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir() === "rtl";

  const labels = {
    requiresNetwork: t("addonsStore.requires_network"),
    offlineUnavailable: t("addonsStore.details_unavailable"),
    download: t("addonsStore.download_btn"),
    update: t("addonsStore.update_btn"),
    delete: t("addonsStore.delete_btn"),
    installed: t("addonsStore.installed"),
    installedVersion: t("addonsStore.installed_version"),
    quickAdd: t("addonsStore.quick_add"),
    addedToScreen: t("addonsStore.added_to_screen"),
    retry: t("addonsStore.retry"),
    hide: t("addonsStore.hide"),
    remove: t("addonsStore.delete_btn"),
    renderError: t("addonsStore.render_error"),
    infoMark: t("addonsStore.info_mark"),
    detailsButtonA11y: (name: string) =>
      t("addonsStore.details_button_a11y", { name }),
    imageA11y: (name: string) => t("addonsStore.item_image_a11y", { name }),
    progress: (value: number) =>
      t("addonsStore.progress_display", { progress: value }),
  };

  const activeDownloadsCount = countActiveDownloads(progress);
  const connectionStatus = resolveStoreConnectionStatus({
    isChecking: networkState === "checking",
    isOnline: networkState === "online" ? true : signalTelemetry.isOnline,
    catalogNetworkOk: networkState === "online",
    hasHttpOrServerError: storeError,
  });
  const signalStatus = classifySignalQuality({
    isOnline:
      connectionStatus === "connected"
        ? true
        : connectionStatus === "disconnected"
          ? false
          : signalTelemetry.isOnline,
    latencyMs: signalTelemetry.latencyMs,
    effectiveType: signalTelemetry.effectiveType,
    downlinkMbps: signalTelemetry.downlinkMbps,
  });

  const surfaceBg = isDark ? "#09090B" : "#F8FAFC";
  const cardBg = isDark ? "#18181B" : "#FFFFFF";
  const cardBorder = isDark ? "#27272A" : "#E2E8F0";
  const mutedText = isDark ? "#D4D4D8" : "#475569";

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: surfaceBg }]}>
        <StoreStatusBar
          connectionStatus={connectionStatus}
          signal={signalStatus}
          pendingRequestsCount={pendingRequestsCount}
          activeDownloadsCount={activeDownloadsCount}
        />
        <View style={[styles.center, { backgroundColor: surfaceBg }]}>
          <ActivityIndicator size="large" color="#059669" />
          <Text
            style={[
              styles.loadingText,
              { color: isDark ? "#F4F4F5" : "#0F172A" },
            ]}
          >
            {t("addonsStore.loading_store")}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: surfaceBg }]}>
      <StoreStatusBar
        connectionStatus={connectionStatus}
        signal={signalStatus}
        pendingRequestsCount={pendingRequestsCount}
        activeDownloadsCount={activeDownloadsCount}
      />
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={filteredAddons}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <StoreCategoryGrid
            selectedCategory={selectedCategory}
            counts={categoryCounts}
            onSelectCategory={setSelectedCategory}
          />
        }
        ListEmptyComponent={
          selectedCategoryDescriptor ? (
            <View
              testID="store-category-empty"
              style={[
                styles.emptyCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.emptyText, { color: mutedText }]}>
                {t(selectedCategoryDescriptor.emptyKey)}
              </Text>
              <TouchableOpacity
                testID="store-category-empty-reset"
                accessibilityRole="button"
                accessibilityLabel={t("addonsStore.all_categories")}
                style={styles.emptyResetBtn}
                onPress={() => setSelectedCategory(null)}
              >
                <Text style={styles.btnText}>
                  {t("addonsStore.all_categories")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : addons.length === 0 ? (
            <View
              testID="store-offline-empty"
              style={[
                styles.emptyCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.emptyText, { color: mutedText }]}>
                {t("addonsStore.offline_no_catalog")}
              </Text>
              <TouchableOpacity
                testID="store-retry-button"
                accessibilityRole="button"
                accessibilityLabel={t("addonsStore.retry")}
                style={styles.emptyResetBtn}
                onPress={() => {
                  setLoading(true);
                  void fetchCatalog();
                }}
              >
                <Text style={styles.btnText}>{t("addonsStore.retry")}</Text>
              </TouchableOpacity>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const isInstalled = installed[item.id]?.installed;
          const installedVersion = installed[item.id]?.addon?.version;
          const deliveryTarget = getDeliveryTarget(item);
          const storeCategory = resolveStoreCategory(item, deliveryTarget);
          const categoryDescriptor = getStoreCategoryDescriptor(storeCategory);
          const imageUrl = resolveLiveStoreImageUrl(item, ADDON_CATALOG_URL);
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
                isRTL={isRTL}
                language={activeLanguage}
                imageUrl={imageUrl}
                fallbackIconName={
                  typeof item.icon === "string" && item.icon.trim()
                    ? item.icon
                    : categoryDescriptor.iconName
                }
                accentColor={categoryDescriptor.accentColor}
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
                isDark={isDark}
                onOpenDetails={setDetailsAddon}
                onDownload={(addon) => void handleDownload(addon)}
                onDelete={(addon) => void handleDelete(addon)}
                onQuickAdd={(addon) => void handleQuickAdd(addon)}
              />
            </AddonErrorBoundary>
          );
        }}
      />
      {(() => {
        if (!detailsAddon) return null;
        const deliveryTarget = getDeliveryTarget(detailsAddon);
        const storeCategory = resolveStoreCategory(detailsAddon, deliveryTarget);
        const categoryDescriptor = getStoreCategoryDescriptor(storeCategory);
        const itemTypeKey = resolveStoreItemTypeKey(
          detailsAddon,
          storeCategory,
          deliveryTarget,
        );
        const localized = getLocalizedText(detailsAddon, activeLanguage);
        const networkMsg =
          getAddonMessage(detailsAddon, "internetRequired", activeLanguage) ??
          labels.requiresNetwork;
        return (
          <StoreItemDetailsModal
            visible
            onClose={() => setDetailsAddon(null)}
            name={localized.title}
            description={localized.description}
            imageUrl={resolveLiveStoreImageUrl(detailsAddon, ADDON_CATALOG_URL)}
            fallbackIconName={
              typeof detailsAddon.icon === "string" && detailsAddon.icon.trim()
                ? detailsAddon.icon
                : categoryDescriptor.iconName
            }
            accentColor={categoryDescriptor.accentColor}
            categoryLabel={t(categoryDescriptor.titleKey)}
            itemTypeLabel={t(itemTypeKey)}
            sizeBytes={detailsAddon.sizeBytes}
            requiresNetwork={Boolean(detailsAddon.requiresNetwork)}
            networkAvailable={networkState === "online"}
            networkMessage={networkMsg}
            version={detailsAddon.version}
            installed={Boolean(installed[detailsAddon.id]?.installed)}
            installedVersion={installed[detailsAddon.id]?.addon?.version}
          />
        );
      })()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121212" },
  list: { flex: 1 },
  listContent: { padding: 16 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#121212",
  },
  loadingText: { color: "#fff", marginTop: 10 },
  card: {
    backgroundColor: "#1e1e1e",
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272A",
    marginBottom: 12,
    gap: 6,
  },
  cardHeaderRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitleGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 7,
  },
  thumbSlot: {
    borderRadius: 7,
    borderWidth: 1,
    backgroundColor: "#141418",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  thumbImage: {
    width: "100%",
    height: "100%",
  },
  thumbLoadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20, 20, 24, 0.65)",
  },
  cardTitle: {
    flexShrink: 1,
    minWidth: 0,
    fontWeight: "700",
    color: "#F4F4F5",
  },
  detailsCircleBtn: {
    backgroundColor: "#27272A",
    borderWidth: 1,
    borderColor: "#3F3F46",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  detailsCircleText: {
    color: "#E4E4E7",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 14,
    includeFontPadding: false,
  },
  cardActionsGroup: {
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  compactActionBtn: {
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  statusRow: {
    alignItems: "center",
    gap: 8,
  },
  networkRequirement: { color: "#ff9800", fontSize: 11.5 },
  installedText: { color: "#059669", fontSize: 11.5, fontWeight: "600" },
  installedVersionText: {
    color: "#64748B",
    fontSize: 11.5,
  },
  offlineNotice: { color: "#D97706", fontSize: 11.5 },
  downloadBtn: {
    backgroundColor: "#059669",
  },
  deleteBtn: {
    backgroundColor: "#D97706",
  },
  quickAddBtn: {
    backgroundColor: "#0284C7",
  },
  emptyCard: {
    backgroundColor: "#1e1e1e",
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272A",
    alignItems: "center",
    gap: 12,
  },
  emptyText: {
    color: "#D4D4D8",
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 20,
  },
  emptyResetBtn: {
    backgroundColor: "#059669",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700" },
  progressText: {
    color: "#ff9800",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 11.5,
  },
});
