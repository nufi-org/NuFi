import type { StoreAddon, StoreLabels } from "./localizationAndRouting";

export interface AddonStoreCardProps {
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
  labels: StoreLabels;
  isDark: boolean;
  onOpenDetails: (item: StoreAddon) => void;
  onDownload: (item: StoreAddon) => void;
  onDelete: (item: StoreAddon) => void;
  onQuickAdd: (item: StoreAddon) => void;
}
