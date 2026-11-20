import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Storage from "@/src/storage";

const ADDONS_DIR = `${FileSystem.documentDirectory}addons/`;
const INSTALLED_ADDONS_KEY = '@installed_addons';

export const ensureAddonsDirExists = async () => {
  const dirInfo = await FileSystem.getInfoAsync(ADDONS_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(ADDONS_DIR, { intermediates: true });
  }
};

export const downloadAddon = async (
  addonId: string,
  downloadUrl: string,
  fileName: string,
  onProgress: (progress: number) => void
) => {
  await ensureAddonsDirExists();
  const fileUri = `${ADDONS_DIR}${fileName}`;

  const downloadResumable = FileSystem.createDownloadResumable(
    downloadUrl,
    fileUri,
    {},
    (downloadProgress) => {
      const progress =
        downloadProgress.totalBytesWritten /
        downloadProgress.totalBytesExpectedToWrite;
      onProgress(Math.round(progress * 100));
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (result && result.uri) {
    await markAddonAsInstalled(addonId, result.uri);
    return result.uri;
  }
  throw new Error('DOWNLOAD_FAILED');
};

const markAddonAsInstalled = async (addonId: string, localUri: string) => {
  const existing = await getInstalledAddons();
  existing[addonId] = { installed: true, localUri, installedAt: Date.now() };
  await AsyncStorage.setItem(INSTALLED_ADDONS_KEY, JSON.stringify(existing));
  await syncAddonFlags(existing);
};

export const getInstalledAddons = async () => {
  const data = await AsyncStorage.getItem(INSTALLED_ADDONS_KEY);
  if (!data) return {};
  try {
    const parsed: unknown = JSON.parse(data);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<
          string,
          { installed: boolean; localUri: string; installedAt?: number }
        >)
      : {};
  } catch {
    await AsyncStorage.removeItem(INSTALLED_ADDONS_KEY);
    return {};
  }
};

export const removeAddon = async (addonId: string, localUri: string) => {
  await FileSystem.deleteAsync(localUri, { idempotent: true });
  const existing = await getInstalledAddons();
  delete existing[addonId];
  await AsyncStorage.setItem(INSTALLED_ADDONS_KEY, JSON.stringify(existing));
  await syncAddonFlags(existing);
};

const syncAddonFlags = async (installed: Record<string, { installed: boolean }>) => {
  const installedIds = Object.entries(installed)
    .filter(([, status]) => status.installed)
    .map(([id]) => id);
  Storage.setItem("DOWNLOADED_ADDONS_LIST", JSON.stringify(installedIds));
  Storage.setItem(
    "CLOUD_AI_ADDON_ENABLED",
    installedIds.some((id) => id.includes("cloud") || id.includes("ai"))
      ? "true"
      : "false",
  );
};