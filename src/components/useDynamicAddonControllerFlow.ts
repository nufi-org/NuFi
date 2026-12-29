import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import { extractVaultDataSourceNames } from "@/src/utils/addonRuntime";
import {
  useAddonActionInvoker,
  useAddonRemoteData,
  useAddonRemoteMetricsModel,
  useAddonResponseData,
  useAddonVaultDataSources,
  useAddonViewModelCollection,
  useAddonWidgetRuntime,
} from "./useDynamicAddonControllerHooks";

export function useDynamicAddonRefreshState(endpointUrl: string | undefined) {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const handleRefresh = useCallback(() => {
    if (!endpointUrl) return;
    setActionNotice(null);
    setRefreshNonce((current) => current + 1);
  }, [endpointUrl]);
  return { refreshNonce, actionNotice, setActionNotice, handleRefresh };
}

export function useDynamicAddonDataSourceFlow(params: {
  widget: InstalledStandaloneWidget;
  runtime: ReturnType<typeof useAddonWidgetRuntime>;
  remoteState: ReturnType<typeof useAddonRemoteData>;
}) {
  const { widget, runtime, remoteState } = params;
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
  const activeDataSourceState =
    dataSourceState?.sourceKey === vaultSourceKey ? dataSourceState : undefined;
  return { response, activeDataSourceState };
}

export function useDynamicAddonDerivedModels(params: {
  widget: InstalledStandaloneWidget;
  runtime: ReturnType<typeof useAddonWidgetRuntime>;
  collectionIndex: number;
  handleCycleCollection: (delta: number) => void;
  handleRefresh: () => void;
  setActionNotice: Dispatch<SetStateAction<string | null>>;
  response: ReturnType<typeof useAddonResponseData>;
}) {
  const {
    widget,
    runtime,
    collectionIndex,
    handleCycleCollection,
    handleRefresh,
    setActionNotice,
    response,
  } = params;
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
  return { invokeAction, models, remoteMetricsModel };
}
