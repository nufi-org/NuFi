import { useAddonTranslator } from "@/src/i18n/addonTranslations";
import {
  checkAddonNetworkAvailability,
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
  isSafeExternalUrl,
  resolveAddonActionLabel,
  resolveAddonActionRoute,
  resolveAddonEndpointConfig,
  resolveAddonRenderKind,
  resolveCollectionItemDisplay,
} from "@/src/utils/addonRuntime";
import { readVaultFields, type VaultField } from "@/src/storage/secureUserVault";
import type { WidgetSize } from "@/src/store/customizationStore";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Linking } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ADDON_RUNTIME_CACHE_PREFIX,
  evaluateRuntimeCacheEntry,
  formatUpdatedTime,
  LIVE_FETCH_TIMEOUT_MS,
  readRuntimeCache,
  writeRuntimeCache,
} from "./addonRuntimeCache";
import type {
  AddonActionsViewModel,
  AddonCollectionViewModel,
  AddonRemoteMetricsViewModel,
  AddonScalarConfigViewModel,
} from "./addonSections";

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

interface RemoteState {
  url: string;
  payload?: unknown;
  fetchedAt?: number;
  loading: boolean;
  failed: boolean;
  isCached: boolean;
}

interface DataSourceState {
  sourceKey: string;
  values: string[];
  failed: boolean;
}

export interface DynamicAddonViewModel {
  widgetId: string;
  title: string;
  description: string;
  renderKind: ReturnType<typeof resolveAddonRenderKind>;
  isRTL: boolean;
  isCompact: boolean;
  hasEndpoint: boolean;
  isLoadingRemote: boolean;
  refreshAccessibilityLabel: string;
  networkNotice: string | null;
  showNetworkSpinner: boolean;
  dataSourceValues: string[];
  dataSourceFailed: boolean;
  dataSourceErrorLabel: string;
  actionNotice: string | null;
  actionsModel: AddonActionsViewModel;
  remoteMetricsModel: AddonRemoteMetricsViewModel;
  collectionModel: AddonCollectionViewModel | null;
  scalarConfigModel: AddonScalarConfigViewModel;
  onRefresh: () => void;
}

const resolveNextCollectionIndex = (
  current: { key: string; index: number },
  key: string,
  length: number,
  delta: number,
): { key: string; index: number } => {
  const base = current.key === key ? current.index : getDailyCollectionIndex(length);
  return {
    key,
    index: (base + delta + length) % length,
  };
};

export const useDynamicAddonController = (
  widget: InstalledStandaloneWidget,
  size?: WidgetSize,
): DynamicAddonViewModel => {
  const { t: translateAddon, getRaw: getRawAddonTranslation } =
    useAddonTranslator(widget.id);
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const isCompact = size === "compact";

  const config = useMemo(
    () => (widget.config && typeof widget.config === "object" ? widget.config : {}),
    [widget.config],
  );
  const renderKind = resolveAddonRenderKind(widget);
  const endpointConfig = useMemo(() => resolveAddonEndpointConfig(widget), [widget]);
  const endpointUrl = useMemo(
    () => (endpointConfig ? buildAddonEndpointUrl(endpointConfig) : undefined),
    [endpointConfig],
  );
  const cacheKey = endpointUrl ? `${ADDON_RUNTIME_CACHE_PREFIX}${widget.id}` : undefined;
  const collection = useMemo(
    () => extractAddonCollection(config, widget.id),
    [config, widget.id],
  );

  const [networkAvailable, setNetworkAvailable] = useState<boolean | undefined>(
    endpointUrl || !widget.requiresNetwork ? true : undefined,
  );
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [remoteState, setRemoteState] = useState<RemoteState>();
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const collectionKeyId = collection
    ? `${widget.id}:${collection.collectionKey}:${collection.items.length}`
    : "";
  const [collectionCursor, setCollectionCursor] = useState(() => ({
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
  const [dataSourceState, setDataSourceState] = useState<DataSourceState>();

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
    const timeoutId = setTimeout(() => controller.abort(), LIVE_FETCH_TIMEOUT_MS);

    const loadRemoteData = async () => {
      const cached = await readRuntimeCache(cacheKey);
      if (!active) return;

      const cacheEval =
        refreshNonce === 0
          ? evaluateRuntimeCacheEntry(cached, endpointConfig.refreshIntervalMinutes)
          : { status: cached ? "stale" : "miss", entry: cached };

      setRemoteState(
        cacheEval.entry
          ? {
              url: endpointUrl,
              payload: cacheEval.entry.payload,
              fetchedAt: cacheEval.entry.fetchedAt,
              loading: cacheEval.status !== "fresh",
              failed: false,
              isCached: true,
            }
          : { url: endpointUrl, loading: true, failed: false, isCached: false },
      );

      if (cacheEval.status === "fresh") {
        setNetworkAvailable(true);
        return;
      }

      try {
        const response = await fetch(endpointUrl, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`HTTP_${response.status}`);
        const payload: unknown = await response.json();
        if (!active) return;
        const fetchedAt = Date.now();
        await writeRuntimeCache(
          cacheKey,
          { payload, fetchedAt },
          endpointConfig.refreshIntervalMinutes,
        );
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
        setNetworkAvailable(Boolean(cacheEval.entry));
        setRemoteState({
          url: endpointUrl,
          payload: cacheEval.entry?.payload,
          fetchedAt: cacheEval.entry?.fetchedAt,
          loading: false,
          failed: true,
          isCached: Boolean(cacheEval.entry),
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
          setDataSourceState({ sourceKey: vaultSourceKey, values: [], failed: true });
        }
      });
    return () => {
      active = false;
    };
  }, [t, vaultSourceKey, vaultSources]);

  const activeRemoteState =
    endpointUrl && remoteState?.url === endpointUrl ? remoteState : undefined;
  const activeRemotePayload = activeRemoteState?.payload;
  const extractedResponse = useMemo(
    () =>
      activeRemotePayload !== undefined
        ? extractAddonResponseMetrics(
            activeRemotePayload,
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
      activeRemotePayload,
      config,
      endpointConfig?.dataPath,
      endpointConfig?.unitsPath,
      isCompact,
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

  const title = interpolateAddonTemplate(
    translateAddon("title") ||
      (typeof config.title === "string" ? config.title : widget.id),
    widget,
    templateExtras,
  );
  const description = interpolateAddonTemplate(
    translateAddon("description") ||
      (typeof config.description === "string" ? config.description : ""),
    widget,
    templateExtras,
  );

  const handleRefresh = useCallback(() => {
    if (!endpointUrl) return;
    setActionNotice(null);
    setRefreshNonce((current) => current + 1);
  }, [endpointUrl]);

  const handleCycleCollection = useCallback(
    (delta: number) => {
      if (!collection || collection.items.length <= 1) return;
      setCollectionCursor((current) =>
        resolveNextCollectionIndex(current, collectionKeyId, collection.items.length, delta),
      );
    },
    [collection, collectionKeyId],
  );

  const invokeAction = useCallback(
    (index: number) => {
      const action = widget.actions?.[index];
      if (!action) return;
      setActionNotice(null);
      const notifyUnavailable = () =>
        setActionNotice(t("customization.addonRuntime.actionUnavailable"));

      if (action.type === "open_store") {
        router.push("/addonsStore");
        return;
      }
      if (action.type === "refresh") {
        if (endpointUrl) handleRefresh();
        else if (collection && collection.items.length > 1) handleCycleCollection(1);
        else notifyUnavailable();
        return;
      }
      if (action.type === "open_url") {
        if (!isSafeExternalUrl(action.url)) {
          notifyUnavailable();
          return;
        }
        void Linking.openURL(action.url).catch(notifyUnavailable);
        return;
      }
      if (action.type === "navigate") {
        const route = resolveAddonActionRoute(action.screen);
        if (route) router.push(route as Href);
        else notifyUnavailable();
      }
    },
    [collection, endpointUrl, handleCycleCollection, handleRefresh, t, widget.actions],
  );

  const translatorAdapter = useMemo(
    () => ({
      t: (key: string, options?: Record<string, unknown>) => translateAddon(key, options),
      getRaw: getRawAddonTranslation,
    }),
    [getRawAddonTranslation, translateAddon],
  );

  const collectionModel = useMemo<AddonCollectionViewModel | null>(() => {
    if (!collection || collection.items.length === 0) return null;
    const total = collection.items.length;
    const safeIndex = ((collectionIndex % total) + total) % total;
    const item = collection.items[safeIndex];
    const display = resolveCollectionItemDisplay(
      collection.collectionKey,
      item,
      translatorAdapter,
    );
    return {
      widgetId: widget.id,
      item,
      display,
      extraEntries: Object.entries(item.extraFields)
        .slice(0, isCompact ? 1 : 3)
        .map(([key, value]) => ({
          key,
          label: t("customization.dataSourceValue", {
            source: translateAddon(key, { defaultValue: key }),
            value,
          }),
        })),
      safeIndex,
      total,
      prevLabel: t("customization.addonRuntime.previousItem"),
      nextLabel: t("customization.addonRuntime.nextItem"),
      counterLabel: t("customization.addonRuntime.itemCounter", {
        current: safeIndex + 1,
        total,
      }),
      isCompact,
      isRTL,
      onCycle: handleCycleCollection,
    };
  }, [
    collection,
    collectionIndex,
    handleCycleCollection,
    isCompact,
    isRTL,
    t,
    translateAddon,
    translatorAdapter,
    widget.id,
  ]);

  const scalarConfigEntries = useMemo(
    () =>
      !endpointUrl && !collection
        ? extractAddonScalarConfigEntries(config, (key, options) =>
            translateAddon(key, options),
          ).slice(0, isCompact ? 2 : 6)
        : [],
    [collection, config, endpointUrl, isCompact, translateAddon],
  );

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

  const rawUpdatedLabel = formatUpdatedTime(
    extractedResponse?.timestamp ?? activeRemoteState?.fetchedAt,
    i18n.language,
  );
  const activeDataSourceState =
    dataSourceState?.sourceKey === vaultSourceKey ? dataSourceState : undefined;
  const showNetworkBanner =
    widget.requiresNetwork && !endpointUrl && networkAvailable !== true;

  return {
    widgetId: widget.id,
    title,
    description,
    renderKind,
    isRTL,
    isCompact,
    hasEndpoint: Boolean(endpointUrl),
    isLoadingRemote: Boolean(activeRemoteState?.loading),
    refreshAccessibilityLabel: t("customization.addonRuntime.refresh"),
    networkNotice: showNetworkBanner
      ? networkAvailable === undefined
        ? t("customization.checkingConnection")
        : t("addonsStore.requires_network")
      : null,
    showNetworkSpinner: showNetworkBanner && networkAvailable === undefined,
    dataSourceValues: activeDataSourceState?.values ?? [],
    dataSourceFailed: Boolean(activeDataSourceState?.failed),
    dataSourceErrorLabel: t("customization.dataSourceError"),
    actionNotice,
    actionsModel: {
      widgetId: widget.id,
      labels: actionLabels,
      primary: renderKind === "action_button",
      isCompact,
      onInvoke: invokeAction,
    },
    remoteMetricsModel: {
      widgetId: widget.id,
      visible: Boolean(endpointUrl),
      loading: Boolean(activeRemoteState?.loading),
      failed: Boolean(activeRemoteState?.failed),
      isCached: Boolean(activeRemoteState?.isCached),
      loadingLabel:
        translateAddon("refreshing", { defaultValue: "" }) ||
        t("customization.addonRuntime.loadingLive"),
      errorLabel: activeRemoteState?.isCached
        ? t("customization.addonRuntime.cachedSnapshot")
        : translateAddon("internetRequired", { defaultValue: "" }) ||
          t("customization.addonRuntime.fetchFailed"),
      updatedLabel: rawUpdatedLabel
        ? t("customization.addonRuntime.updatedAt", { time: rawUpdatedLabel })
        : undefined,
      metrics: extractedResponse?.metrics ?? [],
      isCompact,
      isRTL,
    },
    collectionModel,
    scalarConfigModel: {
      widgetId: widget.id,
      entries: scalarConfigEntries,
      isRTL,
    },
    onRefresh: handleRefresh,
  };
};
