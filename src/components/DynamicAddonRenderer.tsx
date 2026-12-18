import AddonErrorBoundary from "@/src/components/AddonErrorBoundary";
import { useAddonTranslator } from "@/src/i18n/addonTranslations";
import {
  checkAddonNetworkAvailability,
  removeStandaloneAddonFromScreen,
  type InstalledStandaloneWidget,
} from "@/src/utils/addonManager";
import {
  buildAddonEndpointUrl,
  extractAddonCollection,
  extractAddonResponseMetrics,
  extractAddonScalarConfigEntries,
  extractVaultDataSourceNames,
  getDailyCollectionIndex,
  interpolateAddonTemplate,
  isAddonCacheFresh,
  isSafeExternalUrl,
  resolveAddonActionLabel,
  resolveAddonActionRoute,
  resolveAddonEndpointConfig,
  resolveAddonRenderKind,
  resolveCollectionItemDisplay,
} from "@/src/utils/addonRuntime";
import {
  readVaultFields,
  type VaultField,
} from "@/src/storage/secureUserVault";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import type { WidgetSize } from "@/src/store/customizationStore";
import { useProportionalScale } from "@/src/utils/scaling";

interface DynamicAddonRendererProps {
  widget: InstalledStandaloneWidget;
  instanceId?: string;
  size?: WidgetSize;
  screenId?: string;
  onHide: () => void;
}

const DATA_SOURCE_FIELDS: Record<string, VaultField> = {
  "user.age": "USER_AGE",
  "user.gender": "USER_GENDER",
  "user.height": "USER_HEIGHT",
  "user.weight": "USER_WEIGHT",
  "user.goal": "USER_TARGET_GOAL",
  "nutrition.bmr": "LOCAL_BMR",
  "nutrition.tdee": "LOCAL_TDEE",
  "nutrition.body_fat": "USER_BODY_FAT",
};

const ADDON_RUNTIME_CACHE_PREFIX = "@addon_runtime_cache:";
const LIVE_FETCH_TIMEOUT_MS = 10000;

interface CachedRemotePayload {
  payload: unknown;
  fetchedAt: number;
}

const isStaticWebRender = () =>
  Platform.OS === "web" && typeof window === "undefined";

const readRuntimeCache = async (
  cacheKey: string,
): Promise<CachedRemotePayload | undefined> => {
  if (isStaticWebRender()) return undefined;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      "payload" in parsed &&
      "fetchedAt" in parsed &&
      typeof (parsed as CachedRemotePayload).fetchedAt === "number"
    ) {
      return parsed as CachedRemotePayload;
    }
  } catch {
    // Ignore unreadable cache entries and fetch fresh data.
  }
  return undefined;
};

const writeRuntimeCache = async (
  cacheKey: string,
  entry: CachedRemotePayload,
): Promise<void> => {
  if (isStaticWebRender()) return;
  try {
    await AsyncStorage.setItem(cacheKey, JSON.stringify(entry));
  } catch {
    // Cache writes are best-effort.
  }
};

const formatUpdatedTime = (
  timestamp: string | number | undefined,
  language: string,
): string | undefined => {
  if (timestamp === undefined) return undefined;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return typeof timestamp === "string" ? timestamp : undefined;
  }
  try {
    return date.toLocaleTimeString(language || undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return `${String(date.getHours()).padStart(2, "0")}:${String(
      date.getMinutes(),
    ).padStart(2, "0")}`;
  }
};

const DynamicAddonContent = ({
  widget,
  size,
}: Pick<DynamicAddonRendererProps, "widget" | "size">) => {
  const { responsiveSize } = useProportionalScale();
  const scaleFont = (fontSize: number) =>
    responsiveSize(fontSize, {
      min: Math.max(10, fontSize - 2),
      max: fontSize + 2,
    });
  const {
    t: translateAddon,
    getRaw: getRawAddonTranslation,
  } = useAddonTranslator(widget.id);
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const isCompact = size === "compact";

  const config = useMemo(
    () => (widget.config && typeof widget.config === "object" ? widget.config : {}),
    [widget.config],
  );
  const renderKind = resolveAddonRenderKind(widget);

  const endpointConfig = useMemo(
    () => resolveAddonEndpointConfig(widget),
    [widget],
  );
  const endpointUrl = useMemo(
    () => (endpointConfig ? buildAddonEndpointUrl(endpointConfig) : undefined),
    [endpointConfig],
  );
  const cacheKey = endpointUrl
    ? `${ADDON_RUNTIME_CACHE_PREFIX}${widget.id}`
    : undefined;

  const collection = useMemo(
    () => extractAddonCollection(config, widget.id),
    [config, widget.id],
  );

  const [networkAvailable, setNetworkAvailable] = useState<boolean | undefined>(
    endpointUrl || !widget.requiresNetwork ? true : undefined,
  );
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [remoteState, setRemoteState] = useState<{
    url: string;
    payload?: unknown;
    fetchedAt?: number;
    loading: boolean;
    failed: boolean;
    isCached: boolean;
  }>();
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const collectionKeyId = collection
    ? `${widget.id}:${collection.collectionKey}:${collection.items.length}`
    : "";
  const [collectionCursor, setCollectionCursor] = useState<{
    key: string;
    index: number;
  }>(() => ({
    key: collectionKeyId,
    index: collection ? getDailyCollectionIndex(collection.items.length) : 0,
  }));
  const collectionIndex =
    collectionCursor.key === collectionKeyId
      ? collectionCursor.index
      : collection
        ? getDailyCollectionIndex(collection.items.length)
        : 0;

  const vaultSources = useMemo(
    () => extractVaultDataSourceNames(widget.dataSources),
    [widget.dataSources],
  );
  const vaultSourceKey = `${widget.id}:${vaultSources.join("|")}`;
  const [dataSourceState, setDataSourceState] = useState<{
    sourceKey: string;
    values: string[];
    failed: boolean;
  }>();

  useEffect(() => {
    if (!widget.requiresNetwork || endpointUrl) return;

    let active = true;
    void checkAddonNetworkAvailability().then((available) => {
      if (active) setNetworkAvailable(available);
    });
    return () => {
      active = false;
    };
  }, [endpointUrl, widget.requiresNetwork]);

  useEffect(() => {
    if (!endpointUrl || !endpointConfig || !cacheKey) return;

    let active = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      LIVE_FETCH_TIMEOUT_MS,
    );

    const loadRemoteData = async () => {
      const cached = await readRuntimeCache(cacheKey);
      if (!active) return;

      const freshCache =
        refreshNonce === 0 &&
        cached &&
        isAddonCacheFresh(
          cached.fetchedAt,
          endpointConfig.refreshIntervalMinutes,
        );

      if (cached) {
        setRemoteState({
          url: endpointUrl,
          payload: cached.payload,
          fetchedAt: cached.fetchedAt,
          loading: !freshCache,
          failed: false,
          isCached: true,
        });
      } else {
        setRemoteState({
          url: endpointUrl,
          loading: true,
          failed: false,
          isCached: false,
        });
      }

      if (freshCache) {
        setNetworkAvailable(true);
        return;
      }

      try {
        const response = await fetch(endpointUrl, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          throw new Error(`HTTP_${response.status}`);
        }
        const payload: unknown = await response.json();
        if (!active) return;
        const fetchedAt = Date.now();
        await writeRuntimeCache(cacheKey, { payload, fetchedAt });
        if (!active) return;
        setNetworkAvailable(true);
        setRemoteState({
          url: endpointUrl,
          payload,
          fetchedAt,
          loading: false,
          failed: false,
          isCached: false,
        });
      } catch {
        if (!active) return;
        setNetworkAvailable(cached ? true : false);
        setRemoteState({
          url: endpointUrl,
          payload: cached?.payload,
          fetchedAt: cached?.fetchedAt,
          loading: false,
          failed: true,
          isCached: Boolean(cached),
        });
      } finally {
        clearTimeout(timeoutId);
      }
    };

    void loadRemoteData();

    return () => {
      active = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [cacheKey, endpointConfig, endpointUrl, refreshNonce]);

  useEffect(() => {
    const fields = vaultSources
      .map((source) => DATA_SOURCE_FIELDS[source])
      .filter((field): field is VaultField => field !== undefined);
    if (fields.length === 0) return;

    let active = true;
    void readVaultFields(fields)
      .then((values) => {
        if (!active) return;
        setDataSourceState({
          sourceKey: vaultSourceKey,
          values: vaultSources.flatMap((source) => {
            const field = DATA_SOURCE_FIELDS[source];
            const value = field ? values[field] : undefined;
            return value === undefined
              ? []
              : [t("customization.dataSourceValue", { source, value })];
          }),
          failed: false,
        });
      })
      .catch(() => {
        if (active) {
          setDataSourceState({
            sourceKey: vaultSourceKey,
            values: [],
            failed: true,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [t, vaultSourceKey, vaultSources]);

  const activeRemoteState =
    endpointUrl && remoteState?.url === endpointUrl ? remoteState : undefined;
  const remotePayload = activeRemoteState?.payload;

  const extractedResponse = useMemo(
    () =>
      remotePayload !== undefined
        ? extractAddonResponseMetrics(
            remotePayload,
            (key, options) => translateAddon(key, options),
            config,
            {
              dataPath: endpointConfig?.dataPath,
              unitsPath: endpointConfig?.unitsPath,
              maxMetrics: isCompact ? 3 : 8,
            },
          )
        : undefined,
    [
      config,
      endpointConfig?.dataPath,
      endpointConfig?.unitsPath,
      isCompact,
      remotePayload,
      translateAddon,
    ],
  );

  const templateExtras = useMemo(
    () => ({
      ...(extractedResponse?.rawValues ?? {}),
      ...(collection ? { count: collection.items.length } : {}),
    }),
    [collection, extractedResponse?.rawValues],
  );

  const rawTitle =
    translateAddon("title") ||
    (typeof config.title === "string" ? config.title : widget.id);
  const title = interpolateAddonTemplate(rawTitle, widget, templateExtras);

  const rawDescription =
    translateAddon("description") ||
    (typeof config.description === "string" ? config.description : "");
  const description = interpolateAddonTemplate(
    rawDescription,
    widget,
    templateExtras,
  );

  const translatorAdapter = useMemo(
    () => ({
      t: (key: string, options?: Record<string, unknown>) =>
        translateAddon(key, options),
      getRaw: getRawAddonTranslation,
    }),
    [getRawAddonTranslation, translateAddon],
  );

  const activeCollectionItem = useMemo(() => {
    if (!collection || collection.items.length === 0) return undefined;
    const safeIndex =
      ((collectionIndex % collection.items.length) + collection.items.length) %
      collection.items.length;
    const item = collection.items[safeIndex];
    const display = resolveCollectionItemDisplay(
      collection.collectionKey,
      item,
      translatorAdapter,
    );
    return { item, display, safeIndex, total: collection.items.length };
  }, [collection, collectionIndex, translatorAdapter]);

  const scalarConfigEntries = useMemo(
    () =>
      !endpointUrl && !collection
        ? extractAddonScalarConfigEntries(config, (key, options) =>
            translateAddon(key, options),
          )
        : [],
    [collection, config, endpointUrl, translateAddon],
  );

  const activeDataSourceState =
    dataSourceState?.sourceKey === vaultSourceKey ? dataSourceState : undefined;
  const dataSourceValues = activeDataSourceState?.values ?? [];

  const actionLabels = useMemo(
    () =>
      widget.actions?.map((action) =>
        resolveAddonActionLabel(
          action,
          (key, options) => translateAddon(key, options),
          (key, options) =>
            String(
              t(key, {
                ...options,
                defaultValue:
                  typeof options?.defaultValue === "string"
                    ? options.defaultValue
                    : key,
              }),
            ),
        ),
      ) ?? [],
    [t, translateAddon, widget.actions],
  );

  const handleRefresh = useCallback(() => {
    if (!endpointUrl) return;
    setActionNotice(null);
    setRefreshNonce((current) => current + 1);
  }, [endpointUrl]);

  const handleCycleCollection = useCallback(
    (delta: number) => {
      if (!collection || collection.items.length <= 1) return;
      setCollectionCursor((current) => {
        const base =
          current.key === collectionKeyId
            ? current.index
            : getDailyCollectionIndex(collection.items.length);
        return {
          key: collectionKeyId,
          index:
            (base + delta + collection.items.length) % collection.items.length,
        };
      });
    },
    [collection, collectionKeyId],
  );

  const invokeAction = useCallback(
    (index: number) => {
      const action = widget.actions?.[index];
      if (!action) return;
      setActionNotice(null);

      if (action.type === "open_store") {
        router.push("/addonsStore");
        return;
      }
      if (action.type === "refresh") {
        if (endpointUrl) {
          handleRefresh();
        } else if (collection && collection.items.length > 1) {
          handleCycleCollection(1);
        } else {
          setActionNotice(t("customization.addonRuntime.actionUnavailable"));
        }
        return;
      }
      if (action.type === "open_url") {
        if (isSafeExternalUrl(action.url)) {
          void Linking.openURL(action.url).catch(() => {
            setActionNotice(t("customization.addonRuntime.actionUnavailable"));
          });
        } else {
          setActionNotice(t("customization.addonRuntime.actionUnavailable"));
        }
        return;
      }
      if (action.type === "navigate") {
        const route = resolveAddonActionRoute(action.screen);
        if (route) {
          router.push(route as Href);
        } else {
          setActionNotice(t("customization.addonRuntime.actionUnavailable"));
        }
      }
    },
    [collection, endpointUrl, handleCycleCollection, handleRefresh, t, widget.actions],
  );

  const updatedLabel = formatUpdatedTime(
    extractedResponse?.timestamp ?? activeRemoteState?.fetchedAt,
    i18n.language,
  );

  const metrics = extractedResponse?.metrics ?? [];

  const renderActions = (primary: boolean) => {
    if (!widget.actions?.length) return null;
    return (
      <View
        style={{
          marginTop: primary ? 0 : responsiveSize(10, { min: 8, max: 14 }),
          gap: responsiveSize(8, { min: 6, max: 10 }),
        }}
      >
        {actionLabels.map((label, index) => (
          <Pressable
            key={`${widget.id}-action-${index}`}
            testID={`addon-action-${widget.id}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => invokeAction(index)}
            style={{
              minHeight: responsiveSize(isCompact ? 38 : 42, {
                min: 36,
                max: 48,
              }),
              paddingHorizontal: responsiveSize(12, { min: 10, max: 16 }),
              paddingVertical: responsiveSize(8, { min: 6, max: 10 }),
            }}
            className={
              primary
                ? "justify-center rounded-xl bg-emerald-600"
                : "justify-center rounded-xl border border-emerald-600 bg-emerald-50/40 dark:border-emerald-500/60 dark:bg-emerald-950/30"
            }
          >
            <Text
              numberOfLines={1}
              style={{ fontSize: scaleFont(isCompact ? 13 : 14) }}
              className={
                primary
                  ? "text-center font-semibold text-white"
                  : "text-center font-semibold text-emerald-700 dark:text-lime-400"
              }
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  };

  const renderRemoteMetrics = () => {
    if (!endpointUrl) return null;
    return (
      <View
        style={{
          marginTop: responsiveSize(8, { min: 6, max: 12 }),
          gap: responsiveSize(8, { min: 6, max: 10 }),
        }}
      >
        {activeRemoteState?.loading && metrics.length === 0 ? (
          <View className="flex-row items-center gap-2 py-2">
            <ActivityIndicator size="small" />
            <Text
              style={{ fontSize: scaleFont(12) }}
              className="text-zinc-500 dark:text-zinc-400"
            >
              {translateAddon("refreshing", { defaultValue: "" }) ||
                t("customization.addonRuntime.loadingLive")}
            </Text>
          </View>
        ) : null}

        {metrics.length > 0 ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: responsiveSize(8, { min: 6, max: 10 }),
            }}
          >
            {metrics.map((metric) => {
              const formattedValue = metric.unit
                ? `${metric.value} ${metric.unit}`
                : metric.value;
              return (
                <View
                  key={`${widget.id}-metric-${metric.key}`}
                  style={{
                    flexGrow: 1,
                    minWidth: isCompact ? "45%" : "44%",
                    paddingHorizontal: responsiveSize(isCompact ? 8 : 12, {
                      min: 8,
                      max: 14,
                    }),
                    paddingVertical: responsiveSize(isCompact ? 6 : 10, {
                      min: 6,
                      max: 12,
                    }),
                  }}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/60"
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: scaleFont(11),
                      textAlign: isRTL ? "right" : "left",
                    }}
                    className="text-zinc-500 dark:text-zinc-400"
                  >
                    {metric.label}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: scaleFont(isCompact ? 14 : 16),
                      textAlign: isRTL ? "right" : "left",
                    }}
                    className="mt-0.5 font-bold text-zinc-900 dark:text-white"
                  >
                    {formattedValue}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {activeRemoteState?.failed ? (
          <Text
            style={{
              fontSize: scaleFont(12),
              textAlign: isRTL ? "right" : "left",
            }}
            className="text-amber-700 dark:text-amber-300"
          >
            {activeRemoteState.isCached
              ? t("customization.addonRuntime.cachedSnapshot")
              : translateAddon("internetRequired", { defaultValue: "" }) ||
                t("customization.addonRuntime.fetchFailed")}
          </Text>
        ) : null}

        {!activeRemoteState?.loading && !activeRemoteState?.failed && updatedLabel ? (
          <Text
            style={{
              fontSize: scaleFont(11),
              textAlign: isRTL ? "right" : "left",
            }}
            className="text-zinc-400 dark:text-zinc-500"
          >
            {t("customization.addonRuntime.updatedAt", { time: updatedLabel })}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderCollectionViewer = () => {
    if (!activeCollectionItem) return null;
    const { item, display, safeIndex, total } = activeCollectionItem;
    const extraEntries = Object.entries(item.extraFields).slice(0, isCompact ? 1 : 3);
    const prevIcon = isRTL ? "chevron-forward" : "chevron-back";
    const nextIcon = isRTL ? "chevron-back" : "chevron-forward";

    return (
      <View
        style={{
          marginTop: responsiveSize(8, { min: 6, max: 12 }),
          padding: responsiveSize(isCompact ? 10 : 12, { min: 8, max: 14 }),
          gap: responsiveSize(6, { min: 4, max: 8 }),
        }}
        className="rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:border-emerald-400/20 dark:bg-emerald-950/25"
      >
        {display.primary ? (
          <Text
            numberOfLines={isCompact ? 3 : undefined}
            style={{
              fontSize: scaleFont(isCompact ? 13 : 14),
              lineHeight: scaleFont(isCompact ? 19 : 21),
              textAlign: isRTL ? "right" : "left",
            }}
            className="font-medium text-zinc-900 dark:text-zinc-100"
          >
            {display.primary}
          </Text>
        ) : null}
        {display.secondary ? (
          <Text
            numberOfLines={isCompact ? 1 : 2}
            style={{
              fontSize: scaleFont(12),
              textAlign: isRTL ? "right" : "left",
            }}
            className="text-emerald-800 dark:text-emerald-300"
          >
            {display.secondary}
          </Text>
        ) : null}
        {extraEntries.length > 0 ? (
          <View className="flex-row flex-wrap gap-2">
            {extraEntries.map(([key, value]) => (
              <Text
                key={`${widget.id}-${item.id}-${key}`}
                style={{ fontSize: scaleFont(11) }}
                className="text-zinc-500 dark:text-zinc-400"
              >
                {t("customization.dataSourceValue", {
                  source: translateAddon(key, { defaultValue: key }),
                  value,
                })}
              </Text>
            ))}
          </View>
        ) : null}
        {total > 1 ? (
          <View className="mt-1 flex-row items-center justify-between border-t border-emerald-500/15 pt-2">
            <Pressable
              testID={`addon-prev-${widget.id}`}
              accessibilityRole="button"
              accessibilityLabel={t("customization.addonRuntime.previousItem")}
              onPress={() => handleCycleCollection(-1)}
              style={{
                minHeight: 34,
                paddingHorizontal: 10,
              }}
              className="flex-row items-center gap-1 rounded-lg bg-white/80 dark:bg-zinc-800/80"
            >
              <Ionicons name={prevIcon} size={15} color="#059669" />
              <Text
                style={{ fontSize: scaleFont(11) }}
                className="font-semibold text-emerald-700 dark:text-emerald-300"
              >
                {t("customization.addonRuntime.previousItem")}
              </Text>
            </Pressable>
            <Text
              style={{ fontSize: scaleFont(11) }}
              className="font-medium text-zinc-500 dark:text-zinc-400"
            >
              {t("customization.addonRuntime.itemCounter", {
                current: safeIndex + 1,
                total,
              })}
            </Text>
            <Pressable
              testID={`addon-next-${widget.id}`}
              accessibilityRole="button"
              accessibilityLabel={t("customization.addonRuntime.nextItem")}
              onPress={() => handleCycleCollection(1)}
              style={{
                minHeight: 34,
                paddingHorizontal: 10,
              }}
              className="flex-row items-center gap-1 rounded-lg bg-white/80 dark:bg-zinc-800/80"
            >
              <Text
                style={{ fontSize: scaleFont(11) }}
                className="font-semibold text-emerald-700 dark:text-emerald-300"
              >
                {t("customization.addonRuntime.nextItem")}
              </Text>
              <Ionicons name={nextIcon} size={15} color="#059669" />
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  };

  const renderScalarConfigEntries = () => {
    if (scalarConfigEntries.length === 0) return null;
    return (
      <View
        style={{
          marginTop: responsiveSize(8, { min: 6, max: 12 }),
          flexDirection: "row",
          flexWrap: "wrap",
          gap: responsiveSize(6, { min: 4, max: 8 }),
        }}
      >
        {scalarConfigEntries.slice(0, isCompact ? 2 : 6).map((entry) => (
          <View
            key={`${widget.id}-cfg-${entry.key}`}
            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900/50"
          >
            <Text
              style={{
                fontSize: scaleFont(11),
                textAlign: isRTL ? "right" : "left",
              }}
              className="text-zinc-500 dark:text-zinc-400"
            >
              {entry.label}
            </Text>
            <Text
              style={{
                fontSize: scaleFont(13),
                textAlign: isRTL ? "right" : "left",
              }}
              className="font-semibold text-zinc-900 dark:text-white"
            >
              {entry.value}
            </Text>
          </View>
        ))}
      </View>
    );
  };

  const body =
    renderKind === "action_button" ? (
      <>
        {description ? (
          <Text
            numberOfLines={isCompact ? 1 : 2}
            style={{
              fontSize: scaleFont(12),
              marginBottom: responsiveSize(8, { min: 6, max: 10 }),
              textAlign: isRTL ? "right" : "left",
            }}
            className="text-zinc-600 dark:text-zinc-300"
          >
            {description}
          </Text>
        ) : null}
        {renderActions(true)}
      </>
    ) : (
      <>
        {description ? (
          <Text
            numberOfLines={isCompact ? 2 : undefined}
            style={{
              fontSize: scaleFont(isCompact ? 12 : 13),
              lineHeight: scaleFont(isCompact ? 17 : 19),
              textAlign: isRTL ? "right" : "left",
            }}
            className="text-gray-600 dark:text-gray-300"
          >
            {description}
          </Text>
        ) : null}
        {renderRemoteMetrics()}
        {renderCollectionViewer()}
        {renderScalarConfigEntries()}
        {dataSourceValues.map((value) => (
          <Text
            key={`${widget.id}-${value}`}
            style={{
              fontSize: scaleFont(12),
              textAlign: isRTL ? "right" : "left",
            }}
            className="mt-2 text-gray-500 dark:text-gray-400"
          >
            {value}
          </Text>
        ))}
        {activeDataSourceState?.failed ? (
          <Text
            style={{
              fontSize: scaleFont(12),
              textAlign: isRTL ? "right" : "left",
            }}
            className="mt-2 text-amber-700 dark:text-amber-300"
          >
            {t("customization.dataSourceError")}
          </Text>
        ) : null}
        {renderActions(false)}
      </>
    );

  return (
    <View
      testID={`addon-widget-${widget.id}`}
      style={{
        direction: isRTL ? "rtl" : "ltr",
        marginBottom: responsiveSize(12, { min: 8, max: 16 }),
        padding: responsiveSize(isCompact ? 10 : 16, {
          min: isCompact ? 8 : 12,
          max: isCompact ? 14 : 20,
        }),
      }}
      className="rounded-xl border border-zinc-100 bg-white shadow-sm dark:border-zinc-700/70 dark:bg-zinc-800"
    >
      <View className="mb-1 flex-row items-center justify-between gap-2">
        <Text
          numberOfLines={isCompact ? 1 : 2}
          style={{
            fontSize: scaleFont(isCompact ? 14 : 16),
            textAlign: isRTL ? "right" : "left",
          }}
          className="flex-1 font-semibold text-black dark:text-white"
        >
          {title}
        </Text>
        {endpointUrl ? (
          <Pressable
            testID={`addon-refresh-${widget.id}`}
            accessibilityRole="button"
            accessibilityLabel={t("customization.addonRuntime.refresh")}
            onPress={handleRefresh}
            disabled={Boolean(activeRemoteState?.loading)}
            className="h-8 w-8 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-700"
          >
            {activeRemoteState?.loading ? (
              <ActivityIndicator size="small" />
            ) : (
              <Ionicons name="refresh" size={16} color="#059669" />
            )}
          </Pressable>
        ) : null}
      </View>

      {widget.requiresNetwork && !endpointUrl && networkAvailable !== true ? (
        <View className="mb-2 flex-row items-center gap-2">
          {networkAvailable === undefined ? (
            <ActivityIndicator size="small" />
          ) : null}
          <Text
            style={{
              fontSize: scaleFont(12),
              textAlign: isRTL ? "right" : "left",
            }}
            className="text-xs text-amber-700 dark:text-amber-300"
          >
            {networkAvailable === undefined
              ? t("customization.checkingConnection")
              : t("addonsStore.requires_network")}
          </Text>
        </View>
      ) : null}

      {body}

      {actionNotice ? (
        <Text
          style={{
            fontSize: scaleFont(12),
            textAlign: isRTL ? "right" : "left",
          }}
          className="mt-2 text-amber-700 dark:text-amber-300"
        >
          {actionNotice}
        </Text>
      ) : null}
    </View>
  );
};

const DynamicAddonRenderer = ({
  widget,
  instanceId,
  size,
  screenId,
  onHide,
}: DynamicAddonRendererProps) => {
  const { t } = useTranslation();
  const [hideFailed, setHideFailed] = useState(false);

  const handleHide = async () => {
    try {
      if (screenId) {
        await removeStandaloneAddonFromScreen(widget.id, screenId, instanceId);
      }
      onHide();
      setHideFailed(false);
    } catch {
      setHideFailed(true);
    }
  };

  return (
    <>
      <AddonErrorBoundary
        addonId={widget.id}
        fallbackMessage={t("addonsStore.render_error", {
          defaultValue: "This add-on could not be displayed.",
        })}
        retryLabel={t("addonsStore.retry", { defaultValue: "Retry" })}
        hideLabel={t("addonsStore.hide", { defaultValue: "Hide" })}
        removeLabel={t("addonsStore.delete_btn")}
        onHide={() => void handleHide()}
      >
        <DynamicAddonContent widget={widget} size={size} />
      </AddonErrorBoundary>
      {hideFailed ? (
        <Text className="mb-3 text-xs text-amber-700 dark:text-amber-300">
          {t("customization.placementError")}
        </Text>
      ) : null}
    </>
  );
};

export default DynamicAddonRenderer;
