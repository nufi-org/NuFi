import { getInstalledStandaloneWidgets } from "@/src/utils/addonManager";
import type { CustomizationScreenId } from "@/src/store/customizationStore";
import { toAddonWidget } from "./addonWidgetMapper";
import {
  BUILT_IN_WIDGETS,
  normalizeScreenId,
  type CustomizableWidget,
} from "./widgetFactory";

export const normalizeCustomizationScreen = (
  screenId: string | undefined,
): CustomizationScreenId => normalizeScreenId(screenId);

export const getBuiltInWidgets = (
  screenId?: string,
): CustomizableWidget[] => {
  const normalized = screenId
    ? normalizeCustomizationScreen(screenId)
    : undefined;
  return BUILT_IN_WIDGETS.filter(
    (item) => !normalized || item.screenId === normalized,
  );
};

const resolveAddonScreenScopes = (
  item: CustomizableWidget,
): CustomizationScreenId[] => {
  const addon = item.installedWidget;
  const targetScreens = addon?.targetScreens?.map(normalizeCustomizationScreen);
  if (targetScreens?.length) return targetScreens;

  const placedScreens = Object.keys(addon?.screenPlacements ?? {}).map(
    normalizeCustomizationScreen,
  );
  if (placedScreens.length) return placedScreens;

  return [item.screenId];
};

const addonMatchesScreen = (
  item: CustomizableWidget,
  screenId: CustomizationScreenId | undefined,
): boolean => {
  if (!screenId) return true;
  return resolveAddonScreenScopes(item).includes(screenId);
};

export const getUnifiedWidgetRegistry = async (
  screenId?: string,
): Promise<CustomizableWidget[]> => {
  const normalized = screenId
    ? normalizeCustomizationScreen(screenId)
    : undefined;
  const installed = Object.values(await getInstalledStandaloneWidgets()).map(
    toAddonWidget,
  );
  const addons = installed.filter((item) =>
    addonMatchesScreen(item, normalized),
  );
  return [...getBuiltInWidgets(normalized), ...addons];
};
