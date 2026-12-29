import { router, type Href } from "expo-router";
import type { TFunction } from "i18next";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { useAddonTranslator } from "@/src/i18n/addonTranslations";
import { readVaultFields } from "@/src/storage/secureUserVault";
import type { WidgetSize } from "@/src/store/customizationStore";
import type { AddonAction, InstalledStandaloneWidget } from "@/src/utils/addonManager";
import {
  buildAddonActionLabels,
  buildAddonCollectionModel,
  buildAddonRemoteMetricsModel,
  buildAddonScalarConfigEntries,
  buildDataSourceValues,
  createAddonTranslatorAdapter,
  loadAddonRemoteData,
  resolveAddonTitles,
  resolveNextCollectionIndex,
  resolveVaultDataSourceFields,
  type DataSourceState,
  type RemoteState,
} from "./dynamicAddonHelpers";
import {
  ADDON_RUNTIME_CACHE_PREFIX,
  LIVE_FETCH_TIMEOUT_MS,
  formatUpdatedTime,
} from "./addonRuntimeCache";
import { checkAddonNetworkAvailability } from "@/src/utils/addonManager";
import {
  buildAddonEndpointUrl,
  extractAddonCollection,
  extractAddonResponseMetrics,
  getDailyCollectionIndex,
  isSafeExternalUrl,
  resolveAddonActionRoute,
  resolveAddonEndpointConfig,
  resolveAddonRenderKind,
} from "@/src/utils/addonRuntime";

export const useAddonWidgetRuntime = (
  widget: InstalledStandaloneWidget,
  size?: WidgetSize,
) => {
  const { t: translateAddon, getRaw: getRawAddonTranslation } =
    useAddonTranslator(widget.id);
  const { t, i18n } = useTranslation();
  const config = useMemo(
    () => (widget.config && typeof widget.config === "object" ? widget.config : {}),
    [widget.config],
  );
  const endpointConfig = useMemo(() => resolveAddonEndpointConfig(widget), [widget]);
  const endpointUrl = useMemo(
    () => (endpointConfig ? buildAddonEndpointUrl(endpointConfig) : undefined),
    [endpointConfig],
  );
  const collection = useMemo(
    () => extractAddonCollection(config, widget.id),
    [config, widget.id],
  );
  return {
    translateAddon,
    getRawAddonTranslation,
    t,
    i18n,
    config,
    endpointConfig,
    endpointUrl,
    collection,
    renderKind: resolveAddonRenderKind(widget),
    cacheKey: endpointUrl ? `${ADDON_RUNTIME_CACHE_PREFIX}${widget.id}` : undefined,
    isRTL: i18n.dir() === "rtl",
    isCompact: size === "compact",
  };
};

export const useAddonCollectionCursor = ({
  collection,
  widgetId,
}: {
  collection: ReturnType<typeof useAddonWidgetRuntime>["collection"];
  widgetId: string;
}) => {
  const collectionKeyId = collection
    ? `${widgetId}:${collection.collectionKey}:${collection.items.length}`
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
  const handleCycleCollection = useCallback(
    (delta: number) => {
      if (!collection) return;
      if (collection.items.length <= 1) return;
      setCollectionCursor((current) =>
        resolveNextCollectionIndex(
          current,
          collectionKeyId,
          collection.items.length,
          delta,
        ),
      );
    },
    [collection, collectionKeyId],
  );
  return { collectionIndex, handleCycleCollection };
};

export const useAddonNetworkAvailability = ({
  endpointUrl,
  requiresNetwork,
}: {
  endpointUrl: string | undefined;
  requiresNetwork?: boolean;
}) => {
  const [networkAvailable, setNetworkAvailable] = useState<boolean | undefined>(
    endpointUrl || !requiresNetwork ? true : undefined,
  );
  useEffect(() => {
    if (!requiresNetwork) return;
    if (endpointUrl) return;
    let active = true;
    void checkAddonNetworkAvailability().then((available) => {
      if (active) setNetworkAvailable(available);
    });
    return () => {
      active = false;
    };
  }, [endpointUrl, requiresNetwork]);
  return { networkAvailable, setNetworkAvailable };
};

export const useAddonRemoteData = ({
  endpointUrl,
  endpointConfig,
  cacheKey,
  refreshNonce,
  setNetworkAvailable,
}: {
  endpointUrl: string | undefined;
  endpointConfig: ReturnType<typeof useAddonWidgetRuntime>["endpointConfig"];
  cacheKey: string | undefined;
  refreshNonce: number;
  setNetworkAvailable: Dispatch<SetStateAction<boolean | undefined>>;
}) => {
  const [remoteState, setRemoteState] = useState<RemoteState>();
  useEffect(() => {
    if (!endpointUrl) return;
    if (!endpointConfig) return;
    if (!cacheKey) return;
    let active = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), LIVE_FETCH_TIMEOUT_MS);
    void loadAddonRemoteData({
      endpointUrl,
      endpointConfig,
      cacheKey,
      refreshNonce,
      controller,
      isActive: () => active,
      setNetworkAvailable,
      setRemoteState,
    }).finally(() => clearTimeout(timeoutId));
    return () => {
      active = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [cacheKey, endpointConfig, endpointUrl, refreshNonce, setNetworkAvailable]);
  return remoteState;
};

export const useAddonVaultDataSources = ({
  vaultSources,
  vaultSourceKey,
  t,
}: {
  vaultSources: string[];
  vaultSourceKey: string;
  t: TFunction;
}) => {
  const [dataSourceState, setDataSourceState] = useState<DataSourceState>();
  useEffect(() => {
    const fields = resolveVaultDataSourceFields(vaultSources);
    if (fields.length === 0) return;
    let active = true;
    void readVaultFields(fields)
      .then((values) => {
        if (!active) return;
        setDataSourceState({
          sourceKey: vaultSourceKey,
          values: buildDataSourceValues({ vaultSources, values, t }),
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
  return dataSourceState;
};

interface AddonResponseDataArgs {
  widget: InstalledStandaloneWidget;
  config: Record<string, unknown>;
  collection: ReturnType<typeof useAddonWidgetRuntime>["collection"];
  endpointConfig: ReturnType<typeof useAddonWidgetRuntime>["endpointConfig"];
  endpointUrl: string | undefined;
  remoteState: RemoteState | undefined;
  isCompact: boolean;
  translateAddon: ReturnType<typeof useAddonWidgetRuntime>["translateAddon"];
  language: string;
}

const resolveActiveRemoteState = (
  endpointUrl: string | undefined,
  remoteState: RemoteState | undefined,
) => (endpointUrl && remoteState?.url === endpointUrl ? remoteState : undefined);

const buildExtractionOptions = (
  endpointConfig: AddonResponseDataArgs["endpointConfig"],
  isCompact: boolean,
) => ({
  dataPath: endpointConfig?.dataPath,
  unitsPath: endpointConfig?.unitsPath,
  maxMetrics: isCompact ? 3 : 8,
});

const extractResponseForPayload = ({
  payload,
  translateAddon,
  config,
  endpointConfig,
  isCompact,
}: {
  payload: unknown;
  translateAddon: AddonResponseDataArgs["translateAddon"];
  config: Record<string, unknown>;
  endpointConfig: AddonResponseDataArgs["endpointConfig"];
  isCompact: boolean;
}) => {
  if (payload === undefined) return undefined;
  return extractAddonResponseMetrics(
    payload,
    (key, options) => translateAddon(key, options),
    config,
    buildExtractionOptions(endpointConfig, isCompact),
  );
};

const useAddonExtractedResponse = ({
  config,
  endpointConfig,
  endpointUrl,
  remoteState,
  isCompact,
  translateAddon,
}: Pick<AddonResponseDataArgs, "config" | "endpointConfig" | "endpointUrl" | "remoteState" | "isCompact" | "translateAddon">) => {
  const activeRemoteState = resolveActiveRemoteState(endpointUrl, remoteState);
  const activeRemotePayload = activeRemoteState?.payload;
  const extractedResponse = useMemo(
    () =>
      extractResponseForPayload({
        payload: activeRemotePayload,
        translateAddon,
        config,
        endpointConfig,
        isCompact,
      }),
    [activeRemotePayload, config, endpointConfig, isCompact, translateAddon],
  );
  return { activeRemoteState, extractedResponse };
};
const useAddonTemplateExtras = ({
  collection,
  rawValues,
}: {
  collection: AddonResponseDataArgs["collection"];
  rawValues: Record<string, string | number | boolean> | undefined;
}) =>
  useMemo(
    () => ({ ...(rawValues ?? {}), ...(collection ? { count: collection.items.length } : {}) }),
    [collection, rawValues],
  );

export const useAddonResponseData = (args: AddonResponseDataArgs) => {
  const { widget, config, collection, translateAddon, language } = args;
  const responseState = useAddonExtractedResponse(args);
  const templateExtras = useAddonTemplateExtras({
    collection,
    rawValues: responseState.extractedResponse?.rawValues,
  });
  return {
    ...responseState,
    templateExtras,
    ...resolveAddonTitles({ widget, config, translateAddon, templateExtras }),
    rawUpdatedLabel: formatUpdatedTime(
      responseState.extractedResponse?.timestamp ?? responseState.activeRemoteState?.fetchedAt,
      language,
    ),
  };
};

const useAddonTranslatorAdapter = ({
  translateAddon,
  getRawAddonTranslation,
}: {
  translateAddon: ReturnType<typeof useAddonWidgetRuntime>["translateAddon"];
  getRawAddonTranslation: ReturnType<typeof useAddonWidgetRuntime>["getRawAddonTranslation"];
}) =>
  useMemo(
    () => createAddonTranslatorAdapter({ translateAddon, getRawAddonTranslation }),
    [getRawAddonTranslation, translateAddon],
  );

interface AddonViewModelCollectionArgs {
  widget: InstalledStandaloneWidget;
  runtime: ReturnType<typeof useAddonWidgetRuntime>;
  collectionIndex: number;
  handleCycleCollection: (delta: number) => void;
}

const useAddonCollectionModel = ({
  widget,
  runtime,
  collectionIndex,
  handleCycleCollection,
  translatorAdapter,
}: Pick<AddonViewModelCollectionArgs, "widget" | "runtime" | "collectionIndex" | "handleCycleCollection"> & {
  translatorAdapter: ReturnType<typeof useAddonTranslatorAdapter>;
}) => {
  const { collection, isCompact, isRTL, t, translateAddon } = runtime;
  return useMemo(
    () =>
      buildAddonCollectionModel({
        collection, collectionIndex, handleCycleCollection, isCompact, isRTL,
        t, translateAddon, translatorAdapter, widgetId: widget.id,
      }),
    [collection, collectionIndex, handleCycleCollection, isCompact, isRTL, t, translateAddon, translatorAdapter, widget.id],
  );
};

const useAddonScalarConfigEntries = ({
  runtime,
}: Pick<AddonViewModelCollectionArgs, "runtime">) => {
  const { endpointUrl, collection, config, isCompact, translateAddon } = runtime;
  return useMemo(
    () => buildAddonScalarConfigEntries({ endpointUrl, collection, config, isCompact, translateAddon }),
    [collection, config, endpointUrl, isCompact, translateAddon],
  );
};

const useAddonActionLabels = ({
  widget,
  runtime,
}: Pick<AddonViewModelCollectionArgs, "widget" | "runtime">) => {
  const { t, translateAddon } = runtime;
  return useMemo(
    () => buildAddonActionLabels({ actions: widget.actions, translateAddon, t }),
    [t, translateAddon, widget.actions],
  );
};

export const useAddonViewModelCollection = (args: AddonViewModelCollectionArgs) => {
  const { widget, runtime } = args;
  const translatorAdapter = useAddonTranslatorAdapter(runtime);
  const collectionModel = useAddonCollectionModel({ ...args, translatorAdapter });
  const scalarConfigEntries = useAddonScalarConfigEntries({ runtime });
  const actionLabels = useAddonActionLabels({ widget, runtime });
  return { collectionModel, scalarConfigEntries, actionLabels };
};

interface AddonActionInvokeContext {
  endpointUrl: string | undefined;
  collection: ReturnType<typeof useAddonWidgetRuntime>["collection"];
  handleRefresh: () => void;
  handleCycleCollection: (delta: number) => void;
  notifyUnavailable: () => void;
}

const invokeRefreshAddonAction = ({
  endpointUrl,
  collection,
  handleRefresh,
  handleCycleCollection,
  notifyUnavailable,
}: AddonActionInvokeContext) => {
  if (endpointUrl) {
    handleRefresh();
    return;
  }
  if (collection && collection.items.length > 1) {
    handleCycleCollection(1);
    return;
  }
  notifyUnavailable();
};

const invokeOpenUrlAddonAction = (
  url: string | undefined,
  notifyUnavailable: () => void,
) => {
  if (!url || !isSafeExternalUrl(url)) {
    notifyUnavailable();
    return;
  }
  void Linking.openURL(url).catch(notifyUnavailable);
};

const invokeNavigateAddonAction = (
  screen: string | undefined,
  notifyUnavailable: () => void,
) => {
  const route = screen ? resolveAddonActionRoute(screen) : null;
  if (route) router.push(route as Href);
  else notifyUnavailable();
};

const invokeAddonAction = (
  action: AddonAction,
  context: AddonActionInvokeContext,
) => {
  switch (action.type) {
    case "open_store":
      router.push("/addonsStore");
      return;
    case "refresh":
      invokeRefreshAddonAction(context);
      return;
    case "open_url":
      invokeOpenUrlAddonAction(action.url, context.notifyUnavailable);
      return;
    case "navigate":
      invokeNavigateAddonAction(action.screen, context.notifyUnavailable);
      return;
    default:
      return;
  }
};

export const useAddonActionInvoker = ({
  widget,
  endpointUrl,
  collection,
  handleRefresh,
  handleCycleCollection,
  setActionNotice,
  t,
}: {
  widget: InstalledStandaloneWidget;
  endpointUrl: string | undefined;
  collection: ReturnType<typeof useAddonWidgetRuntime>["collection"];
  handleRefresh: () => void;
  handleCycleCollection: (delta: number) => void;
  setActionNotice: Dispatch<SetStateAction<string | null>>;
  t: TFunction;
}) =>
  useCallback(
    (index: number) => {
      const action = widget.actions?.[index];
      if (!action) return;
      setActionNotice(null);
      const notifyUnavailable = () =>
        setActionNotice(t("customization.addonRuntime.actionUnavailable"));
      invokeAddonAction(action, {
        endpointUrl,
        collection,
        handleRefresh,
        handleCycleCollection,
        notifyUnavailable,
      });
    },
    [collection, endpointUrl, handleCycleCollection, handleRefresh, setActionNotice, t, widget.actions],
  );
export const useAddonRemoteMetricsModel = ({
  widget,
  runtime,
  response,
}: {
  widget: InstalledStandaloneWidget;
  runtime: ReturnType<typeof useAddonWidgetRuntime>;
  response: ReturnType<typeof useAddonResponseData>;
}) =>
  buildAddonRemoteMetricsModel({
    widgetId: widget.id,
    endpointUrl: runtime.endpointUrl,
    activeRemoteState: response.activeRemoteState,
    extractedResponse: response.extractedResponse,
    translateAddon: runtime.translateAddon,
    t: runtime.t,
    isCompact: runtime.isCompact,
    isRTL: runtime.isRTL,
    rawUpdatedLabel: response.rawUpdatedLabel,
  });
