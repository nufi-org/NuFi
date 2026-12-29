import type { TFunction } from "i18next";
import type { Dispatch, SetStateAction } from "react";
import type { AddonAction, InstalledStandaloneWidget } from "@/src/utils/addonManager";
import {
  type AddonCollection,
  type AddonEndpointConfig,
  type AddonTranslatorLike,
  extractAddonResponseMetrics,
  extractAddonScalarConfigEntries,
  getDailyCollectionIndex,
  interpolateAddonTemplate,
  resolveAddonActionLabel,
  resolveCollectionItemDisplay,
} from "@/src/utils/addonRuntime";
import type { VaultField } from "@/src/storage/secureUserVault";
import {
  evaluateRuntimeCacheEntry,
  readRuntimeCache,
  writeRuntimeCache,
  type CachedRemotePayload,
  type RuntimeCacheEvaluation,
} from "./addonRuntimeCache";
import type {
  AddonCollectionViewModel,
  AddonRemoteMetricsViewModel,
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

export interface RemoteState {
  url: string;
  payload?: unknown;
  fetchedAt?: number;
  loading: boolean;
  failed: boolean;
  isCached: boolean;
}

export interface DataSourceState {
  sourceKey: string;
  values: string[];
  failed: boolean;
}

export const resolveNextCollectionIndex = (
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

export const resolveRemoteCacheEvaluation = ({
  cached,
  endpointConfig,
  refreshNonce,
}: {
  cached: CachedRemotePayload | undefined;
  endpointConfig: AddonEndpointConfig;
  refreshNonce: number;
}): RuntimeCacheEvaluation => {
  if (refreshNonce !== 0) {
    return { status: cached ? "stale" : "miss", entry: cached };
  }
  return evaluateRuntimeCacheEntry(cached, endpointConfig.refreshIntervalMinutes);
};

const buildRemoteStateFromCache = ({
  endpointUrl,
  cacheEval,
}: {
  endpointUrl: string;
  cacheEval: RuntimeCacheEvaluation;
}): RemoteState => {
  if (!cacheEval.entry) {
    return { url: endpointUrl, loading: true, failed: false, isCached: false };
  }
  return {
    url: endpointUrl,
    payload: cacheEval.entry.payload,
    fetchedAt: cacheEval.entry.fetchedAt,
    loading: cacheEval.status !== "fresh",
    failed: false,
    isCached: true,
  };
};

const buildLoadedRemoteState = ({
  endpointUrl,
  payload,
  fetchedAt,
}: {
  endpointUrl: string;
  payload: unknown;
  fetchedAt: number;
}): RemoteState => ({
  url: endpointUrl,
  payload,
  fetchedAt,
  loading: false,
  failed: false,
  isCached: false,
});

const buildFailedRemoteState = ({
  endpointUrl,
  cacheEval,
}: {
  endpointUrl: string;
  cacheEval: RuntimeCacheEvaluation;
}): RemoteState => ({
  url: endpointUrl,
  payload: cacheEval.entry?.payload,
  fetchedAt: cacheEval.entry?.fetchedAt,
  loading: false,
  failed: true,
  isCached: Boolean(cacheEval.entry),
});

type FetchRemoteResult =
  | { status: "success"; payload: unknown; fetchedAt: number }
  | { status: "inactive" }
  | { status: "error" };

const fetchAddonRemotePayload = async ({
  endpointUrl,
  cacheKey,
  refreshIntervalMinutes,
  controller,
  isActive,
}: {
  endpointUrl: string;
  cacheKey: string;
  refreshIntervalMinutes: number;
  controller: AbortController;
  isActive: () => boolean;
}): Promise<FetchRemoteResult> => {
  try {
    const response = await fetch(endpointUrl, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP_${response.status}`);
    const payload: unknown = await response.json();
    if (!isActive()) return { status: "inactive" };
    const fetchedAt = Date.now();
    await writeRuntimeCache(cacheKey, { payload, fetchedAt }, refreshIntervalMinutes);
    if (!isActive()) return { status: "inactive" };
    return { status: "success", payload, fetchedAt };
  } catch {
    return { status: "error" };
  }
};

export const loadAddonRemoteData = async ({
  endpointUrl,
  endpointConfig,
  cacheKey,
  refreshNonce,
  controller,
  isActive,
  setNetworkAvailable,
  setRemoteState,
}: {
  endpointUrl: string;
  endpointConfig: AddonEndpointConfig;
  cacheKey: string;
  refreshNonce: number;
  controller: AbortController;
  isActive: () => boolean;
  setNetworkAvailable: Dispatch<SetStateAction<boolean | undefined>>;
  setRemoteState: Dispatch<SetStateAction<RemoteState | undefined>>;
}): Promise<void> => {
  const cached = await readRuntimeCache(cacheKey);
  if (!isActive()) return;
  const cacheEval = resolveRemoteCacheEvaluation({
    cached,
    endpointConfig,
    refreshNonce,
  });
  setRemoteState(buildRemoteStateFromCache({ endpointUrl, cacheEval }));
  if (cacheEval.status === "fresh") {
    setNetworkAvailable(true);
    return;
  }
  const result = await fetchAddonRemotePayload({
    endpointUrl,
    cacheKey,
    refreshIntervalMinutes: endpointConfig.refreshIntervalMinutes,
    controller,
    isActive,
  });
  if (!isActive() || result.status === "inactive") return;
  if (result.status === "success") {
    setNetworkAvailable(true);
    setRemoteState(
      buildLoadedRemoteState({
        endpointUrl,
        payload: result.payload,
        fetchedAt: result.fetchedAt,
      }),
    );
    return;
  }
  setNetworkAvailable(Boolean(cacheEval.entry));
  setRemoteState(buildFailedRemoteState({ endpointUrl, cacheEval }));
};

export const resolveVaultDataSourceFields = (
  vaultSources: string[],
): VaultField[] =>
  vaultSources
    .map((source) => DATA_SOURCE_FIELDS[source])
    .filter((field): field is VaultField => field !== undefined);

export const buildDataSourceValues = ({
  vaultSources,
  values,
  t,
}: {
  vaultSources: string[];
  values: Partial<Record<VaultField, string>>;
  t: TFunction;
}): string[] =>
  vaultSources.flatMap((source) => {
    const field = DATA_SOURCE_FIELDS[source];
    const value = field ? values[field] : undefined;
    return value === undefined
      ? []
      : [t("customization.dataSourceValue", { source, value })];
  });

const buildCollectionExtraEntries = ({
  item,
  isCompact,
  translateAddon,
  t,
}: {
  item: AddonCollection["items"][number];
  isCompact: boolean;
  translateAddon: AddonTranslatorLike["t"];
  t: TFunction;
}) =>
  Object.entries(item.extraFields)
    .slice(0, isCompact ? 1 : 3)
    .map(([key, value]) => ({
      key,
      label: t("customization.dataSourceValue", {
        source: translateAddon(key, { defaultValue: key }),
        value,
      }),
    }));

export const buildAddonCollectionModel = ({
  collection,
  collectionIndex,
  handleCycleCollection,
  isCompact,
  isRTL,
  t,
  translateAddon,
  translatorAdapter,
  widgetId,
}: {
  collection: AddonCollection | undefined;
  collectionIndex: number;
  handleCycleCollection: (delta: number) => void;
  isCompact: boolean;
  isRTL: boolean;
  t: TFunction;
  translateAddon: AddonTranslatorLike["t"];
  translatorAdapter: AddonTranslatorLike;
  widgetId: string;
}): AddonCollectionViewModel | null => {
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
    widgetId,
    item,
    display,
    extraEntries: buildCollectionExtraEntries({
      item,
      isCompact,
      translateAddon,
      t,
    }),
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
};

export const buildAddonScalarConfigEntries = ({
  endpointUrl,
  collection,
  config,
  isCompact,
  translateAddon,
}: {
  endpointUrl: string | undefined;
  collection: AddonCollection | undefined;
  config: Record<string, unknown>;
  isCompact: boolean;
  translateAddon: AddonTranslatorLike["t"];
}) => {
  if (endpointUrl) return [];
  if (collection) return [];
  return extractAddonScalarConfigEntries(config, (key, options) =>
    translateAddon(key, options),
  ).slice(0, isCompact ? 2 : 6);
};

export const buildAddonActionLabels = ({
  actions,
  translateAddon,
  t,
}: {
  actions: AddonAction[] | undefined;
  translateAddon: AddonTranslatorLike["t"];
  t: TFunction;
}): string[] =>
  actions?.map((action) =>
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
  ) ?? [];

const buildRemoteErrorLabel = ({
  activeRemoteState,
  translateAddon,
  t,
}: {
  activeRemoteState: RemoteState | undefined;
  translateAddon: AddonTranslatorLike["t"];
  t: TFunction;
}): string => {
  if (activeRemoteState?.isCached) {
    return t("customization.addonRuntime.cachedSnapshot");
  }
  return (
    translateAddon("internetRequired", { defaultValue: "" }) ||
    t("customization.addonRuntime.fetchFailed")
  );
};

export const buildAddonRemoteMetricsModel = ({
  widgetId,
  endpointUrl,
  activeRemoteState,
  extractedResponse,
  translateAddon,
  t,
  isCompact,
  isRTL,
  rawUpdatedLabel,
}: {
  widgetId: string;
  endpointUrl: string | undefined;
  activeRemoteState: RemoteState | undefined;
  extractedResponse:
    | ReturnType<typeof extractAddonResponseMetrics>
    | undefined;
  translateAddon: AddonTranslatorLike["t"];
  t: TFunction;
  isCompact: boolean;
  isRTL: boolean;
  rawUpdatedLabel: string | undefined;
}): AddonRemoteMetricsViewModel => ({
  widgetId,
  visible: Boolean(endpointUrl),
  loading: Boolean(activeRemoteState?.loading),
  failed: Boolean(activeRemoteState?.failed),
  isCached: Boolean(activeRemoteState?.isCached),
  loadingLabel:
    translateAddon("refreshing", { defaultValue: "" }) ||
    t("customization.addonRuntime.loadingLive"),
  errorLabel: buildRemoteErrorLabel({ activeRemoteState, translateAddon, t }),
  updatedLabel: rawUpdatedLabel
    ? t("customization.addonRuntime.updatedAt", { time: rawUpdatedLabel })
    : undefined,
  metrics: extractedResponse?.metrics ?? [],
  isCompact,
  isRTL,
});

export const buildNetworkNotice = ({
  requiresNetwork,
  endpointUrl,
  networkAvailable,
  t,
}: {
  requiresNetwork?: boolean;
  endpointUrl: string | undefined;
  networkAvailable: boolean | undefined;
  t: TFunction;
}): string | null => {
  if (!requiresNetwork) return null;
  if (endpointUrl) return null;
  if (networkAvailable === true) return null;
  if (networkAvailable === undefined) {
    return t("customization.checkingConnection");
  }
  return t("addonsStore.requires_network");
};

export const createAddonTranslatorAdapter = ({
  translateAddon,
  getRawAddonTranslation,
}: {
  translateAddon: AddonTranslatorLike["t"];
  getRawAddonTranslation: ((key: string) => unknown) | undefined;
}): AddonTranslatorLike => ({
  t: (key, options) => translateAddon(key, options),
  getRaw: getRawAddonTranslation,
});

const resolveAddonTitleText = ({
  translated,
  configured,
  fallback,
  widget,
  templateExtras,
}: {
  translated: string;
  configured: unknown;
  fallback: string;
  widget: InstalledStandaloneWidget;
  templateExtras: Record<string, string | number | boolean>;
}): string =>
  interpolateAddonTemplate(
    translated || (typeof configured === "string" ? configured : fallback),
    widget,
    templateExtras,
  );

export const resolveAddonTitles = ({
  widget,
  config,
  translateAddon,
  templateExtras,
}: {
  widget: InstalledStandaloneWidget;
  config: Record<string, unknown>;
  translateAddon: AddonTranslatorLike["t"];
  templateExtras: Record<string, string | number | boolean>;
}) => ({
  title: resolveAddonTitleText({
    translated: translateAddon("title"),
    configured: config.title,
    fallback: widget.id,
    widget,
    templateExtras,
  }),
  description: resolveAddonTitleText({
    translated: translateAddon("description"),
    configured: config.description,
    fallback: "",
    widget,
    templateExtras,
  }),
});
