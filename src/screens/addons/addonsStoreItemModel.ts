import {
  getAddonScreenPlacements,
  resolveAddonDefaultScreen,
} from "../../utils/addonManager";
import {
  getStoreCategoryDescriptor,
  resolveStoreCategory,
} from "../../utils/storeCategories";
import {
  getAddonScreenDestination,
  getDeliveryTarget,
  type StoreAddon,
} from "./localizationAndRouting";

interface InstalledAddonEntry {
  installed?: boolean;
  addon?: { version?: string };
}

type StandaloneWidgetLike = Parameters<typeof getAddonScreenPlacements>[0] &
  Parameters<typeof resolveAddonDefaultScreen>[0];

function resolveUpdateAvailable(params: {
  isInstalled: boolean | undefined;
  installedVersion: string | undefined;
  itemVersion: unknown;
}): boolean {
  if (!params.isInstalled) return false;
  if (typeof params.itemVersion !== "string") return false;
  if (params.itemVersion === "unknown") return false;
  if (typeof params.installedVersion !== "string") return false;
  return params.installedVersion !== params.itemVersion;
}

function resolveFallbackIcon(itemIcon: unknown, descriptorIcon: string): string {
  if (typeof itemIcon !== "string") return descriptorIcon;
  if (!itemIcon.trim()) return descriptorIcon;
  return itemIcon;
}

function resolveShowQuickAdd(params: {
  isInstalled: boolean | undefined;
  deliveryTarget: string;
  standaloneWidget: StandaloneWidgetLike | undefined;
}): boolean {
  if (!params.isInstalled) return false;
  if (params.deliveryTarget !== "standalone_widget") return false;
  return params.standaloneWidget !== undefined;
}

function resolvePlacedOnScreen(params: {
  targetScreen: string;
  standaloneWidget: StandaloneWidgetLike | undefined;
}): boolean {
  if (params.targetScreen === "") return false;
  if (params.standaloneWidget === undefined) return false;
  return (
    getAddonScreenPlacements(params.standaloneWidget, params.targetScreen)
      .length > 0
  );
}

function resolveTargetScreen(standaloneWidget: StandaloneWidgetLike | undefined): string {
  if (!standaloneWidget) return "";
  const requestedScreen = resolveAddonDefaultScreen(standaloneWidget);
  if (!requestedScreen) return "";
  return getAddonScreenDestination(requestedScreen).screenId;
}

export function resolveStoreAddonCardModel(params: {
  item: StoreAddon;
  installedEntry: InstalledAddonEntry | undefined;
  standaloneWidget: StandaloneWidgetLike | undefined;
}) {
  const { item, installedEntry, standaloneWidget } = params;
  const isInstalled = Boolean(installedEntry?.installed);
  const installedVersion = installedEntry?.addon?.version;
  const deliveryTarget = getDeliveryTarget(item);
  const categoryDescriptor = getStoreCategoryDescriptor(
    resolveStoreCategory(item, deliveryTarget),
  );
  const targetScreen = resolveTargetScreen(standaloneWidget);
  return {
    isInstalled,
    installedVersion,
    categoryDescriptor,
    updateAvailable: resolveUpdateAvailable({
      isInstalled,
      installedVersion,
      itemVersion: item.version,
    }),
    fallbackIconName: resolveFallbackIcon(
      item.icon,
      categoryDescriptor.iconName,
    ),
    showQuickAdd: resolveShowQuickAdd({
      isInstalled,
      deliveryTarget,
      standaloneWidget,
    }),
    placedOnScreen: resolvePlacedOnScreen({ targetScreen, standaloneWidget }),
  };
}
