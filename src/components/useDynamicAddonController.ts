import type { TFunction } from "i18next";
import { useCallback, useMemo, useState } from "react";
import type { WidgetSize } from "@/src/store/customizationStore";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import { extractVaultDataSourceNames } from "@/src/utils/addonRuntime";
import { resolveAddonRenderKind } from "@/src/utils/addonRuntime";
import type {
  AddonActionsViewModel,
  AddonCollectionViewModel,
  AddonRemoteMetricsViewModel,
  AddonScalarConfigViewModel,
} from "./addonSections";
import {
  buildNetworkNotice,
  type DataSourceState,
  type RemoteState,
} from "./dynamicAddonHelpers";
import {
  useAddonActionInvoker,
  useAddonCollectionCursor,
  useAddonNetworkAvailability,
  useAddonRemoteData,
  useAddonRemoteMetricsModel,
  useAddonResponseData,
  useAddonVaultDataSources,
  useAddonViewModelCollection,
  useAddonWidgetRuntime,
} from "./useDynamicAddonControllerHooks";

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

interface BuildDynamicAddonViewModelArgs {
  widgetId: string;
  title: string;
  description: string;
  renderKind: DynamicAddonViewModel["renderKind"];
  isRTL: boolean;
  isCompact: boolean;
  endpointUrl: string | undefined;
  activeRemoteState: RemoteState | undefined;
  networkAvailable: boolean | undefined;
  requiresNetwork?: boolean;
  activeDataSourceState: DataSourceState | undefined;
  actionNotice: string | null;
  actionLabels: string[];
  remoteMetricsModel: AddonRemoteMetricsViewModel;
  collectionModel: AddonCollectionViewModel | null;
  scalarConfigEntries: AddonScalarConfigViewModel["entries"];
  invokeAction: (index: number) => void;
  handleRefresh: () => void;
  t: TFunction;
}

const buildDynamicAddonViewModel = (
  args: BuildDynamicAddonViewModelArgs,
): DynamicAddonViewModel => {
  const {
    widgetId, title, description, renderKind, isRTL, isCompact, endpointUrl,
    activeRemoteState, networkAvailable, requiresNetwork, activeDataSourceState,
    actionNotice, actionLabels, remoteMetricsModel, collectionModel,
    scalarConfigEntries, invokeAction, handleRefresh, t,
  } = args;
  const networkNotice = buildNetworkNotice({
    requiresNetwork, endpointUrl, networkAvailable, t,
  });
  return {
    widgetId, title, description, renderKind, isRTL, isCompact,
    hasEndpoint: Boolean(endpointUrl),
    isLoadingRemote: Boolean(activeRemoteState?.loading),
    refreshAccessibilityLabel: t("customization.addonRuntime.refresh"),
    networkNotice,
    showNetworkSpinner: Boolean(networkNotice) && networkAvailable === undefined,
    dataSourceValues: activeDataSourceState?.values ?? [],
    dataSourceFailed: Boolean(activeDataSourceState?.failed),
    dataSourceErrorLabel: t("customization.dataSourceError"),
    actionNotice,
    actionsModel: {
      widgetId, labels: actionLabels, primary: renderKind === "action_button",
      isCompact, onInvoke: invokeAction,
    },
    remoteMetricsModel,
    collectionModel,
    scalarConfigModel: { widgetId, entries: scalarConfigEntries, isRTL },
    onRefresh: handleRefresh,
  };
};

export const useDynamicAddonController = (
  widget: InstalledStandaloneWidget,
  size?: WidgetSize,
): DynamicAddonViewModel => {
  const runtime = useAddonWidgetRuntime(widget, size);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const { collectionIndex, handleCycleCollection } = useAddonCollectionCursor({
    collection: runtime.collection,
    widgetId: widget.id,
  });
  const { networkAvailable, setNetworkAvailable } =
    useAddonNetworkAvailability({
      endpointUrl: runtime.endpointUrl,
      requiresNetwork: widget.requiresNetwork,
    });
  const remoteState = useAddonRemoteData({
    endpointUrl: runtime.endpointUrl,
    endpointConfig: runtime.endpointConfig,
    cacheKey: runtime.cacheKey,
    refreshNonce,
    setNetworkAvailable,
  });
  const vaultSources = useMemo(
    () => extractVaultDataSourceNames(widget.dataSources),
    [widget.dataSources],
  );
  const vaultSourceKey = `${widget.id}:${vaultSources.join("|")}`;
  const dataSourceState = useAddonVaultDataSources({
    vaultSources,
    vaultSourceKey,
    t: runtime.t,
  });
  const response = useAddonResponseData({
    widget,
    config: runtime.config,
    collection: runtime.collection,
    endpointConfig: runtime.endpointConfig,
    endpointUrl: runtime.endpointUrl,
    remoteState,
    isCompact: runtime.isCompact,
    translateAddon: runtime.translateAddon,
    language: runtime.i18n.language,
  });
  const handleRefresh = useCallback(() => {
    if (!runtime.endpointUrl) return;
    setActionNotice(null);
    setRefreshNonce((current) => current + 1);
  }, [runtime.endpointUrl]);
  const invokeAction = useAddonActionInvoker({
    widget,
    endpointUrl: runtime.endpointUrl,
    collection: runtime.collection,
    handleRefresh,
    handleCycleCollection,
    setActionNotice,
    t: runtime.t,
  });
  const models = useAddonViewModelCollection({
    widget,
    runtime,
    collectionIndex,
    handleCycleCollection,
  });
  const remoteMetricsModel = useAddonRemoteMetricsModel({
    widget,
    runtime,
    response,
  });
  const activeDataSourceState =
    dataSourceState?.sourceKey === vaultSourceKey ? dataSourceState : undefined;
  return buildDynamicAddonViewModel({
    widgetId: widget.id,
    title: response.title,
    description: response.description,
    renderKind: runtime.renderKind,
    isRTL: runtime.isRTL,
    isCompact: runtime.isCompact,
    endpointUrl: runtime.endpointUrl,
    activeRemoteState: response.activeRemoteState,
    networkAvailable,
    requiresNetwork: widget.requiresNetwork,
    activeDataSourceState,
    actionNotice,
    actionLabels: models.actionLabels,
    remoteMetricsModel,
    collectionModel: models.collectionModel,
    scalarConfigEntries: models.scalarConfigEntries,
    invokeAction,
    handleRefresh,
    t: runtime.t,
  });
};
