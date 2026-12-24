import AsyncStorage from "@react-native-async-storage/async-storage";
import { syncAddonTranslations } from "../../i18n/addonTranslations";
import { isRecord } from "../addonManager.validation";
import {
  INSTALLED_ADDONS_KEY,
  INSTALLED_EMBEDDED_DATA_KEY,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  isStaticWebRender,
  type AddonDefinition,
  type InstalledAddon,
  type InstalledEmbeddedData,
  type InstalledStandaloneWidget,
} from "./contracts";

let addonStateQueue: Promise<void> = Promise.resolve();

export const withAddonStateLock = <T>(
  operation: () => Promise<T>,
): Promise<T> => {
  const result = addonStateQueue.then(operation, operation);
  addonStateQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
};

export const getAddonStorageItem = (key: string): Promise<string | null> =>
  isStaticWebRender() ? Promise.resolve(null) : AsyncStorage.getItem(key);

export const setAddonStorageItem = (
  key: string,
  value: string,
): Promise<void> =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.setItem(key, value);

export const removeAddonStorageItem = (key: string): Promise<void> =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.removeItem(key);

export const setAddonStorageItemIfChanged = async (
  key: string,
  value: unknown,
): Promise<boolean> => {
  const serialized = JSON.stringify(value);
  if ((await getAddonStorageItem(key)) === serialized) return false;
  await setAddonStorageItem(key, serialized);
  return true;
};

export const haveAddonTranslationsChanged = (
  previousAddon: unknown,
  addon: AddonDefinition,
): boolean =>
  !isRecord(previousAddon) ||
  JSON.stringify(previousAddon.translations) !==
    JSON.stringify(addon.translations);

export const syncTranslationsSafely = (
  installed: Record<string, InstalledAddon>,
): void => {
  try {
    syncAddonTranslations(installed);
  } catch (error) {
    console.warn("Could not synchronize addon translations:", error);
  }
};

export const persistInstalledState = async (
  installed: Record<string, InstalledAddon>,
  standaloneWidgets: Record<string, InstalledStandaloneWidget>,
  embeddedData: Record<string, InstalledEmbeddedData>,
): Promise<void> => {
  await setAddonStorageItemIfChanged(INSTALLED_ADDONS_KEY, installed);
  await setAddonStorageItemIfChanged(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    standaloneWidgets,
  );
  await setAddonStorageItemIfChanged(INSTALLED_EMBEDDED_DATA_KEY, embeddedData);
};
