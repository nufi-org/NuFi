import type {
  AddonCollectionItem,
  AddonDisplayText,
  AddonMetricItem,
} from "@/src/utils/addonRuntime";

export type ResponsiveSizeFn = (
  base: number,
  bounds?: { min?: number; max?: number },
) => number;

export interface AddonActionsViewModel {
  widgetId: string;
  labels: string[];
  primary: boolean;
  isCompact: boolean;
  onInvoke: (index: number) => void;
}

export interface AddonRemoteMetricsViewModel {
  widgetId: string;
  visible: boolean;
  loading: boolean;
  failed: boolean;
  isCached: boolean;
  loadingLabel: string;
  errorLabel: string;
  updatedLabel?: string;
  metrics: AddonMetricItem[];
  isCompact: boolean;
  isRTL: boolean;
}

export interface AddonCollectionViewModel {
  widgetId: string;
  item: AddonCollectionItem;
  display: AddonDisplayText;
  extraEntries: { key: string; label: string }[];
  safeIndex: number;
  total: number;
  prevLabel: string;
  nextLabel: string;
  counterLabel: string;
  isCompact: boolean;
  isRTL: boolean;
  onCycle: (delta: number) => void;
}

export interface AddonScalarConfigViewModel {
  widgetId: string;
  entries: AddonMetricItem[];
  isRTL: boolean;
}
