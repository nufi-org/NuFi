import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Storage from "@/src/storage";

export const ADDON_CATALOG_URL =
  "https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json";

const ADDONS_DIR = `${FileSystem.documentDirectory}addons/`;
const INSTALLED_ADDONS_KEY = "@installed_addons";
const ADDON_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ADDON_FILE_PATTERN = /^addons\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;

export interface AddonTranslation {
  title?: string;
  description?: string;
}

export interface AddonDefinition {
  id: string;
  requiresNetwork: boolean;
  translations?: Record<string, AddonTranslation>;
  [key: string]: unknown;
}

export interface AddonCatalogEntry {
  id: string;
  file: string;
}

export interface InstalledAddon {
  installed: boolean;
  localUri: string;
  installedAt?: number;
  file?: string;
  addon?: AddonDefinition;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const getAddonFileUrl = (file: string): string => {
  if (!ADDON_FILE_PATTERN.test(file)) {
    throw new Error("INVALID_ADDON_FILE_PATH");
  }

  const catalogUrl = new URL(ADDON_CATALOG_URL);
  const fileUrl = new URL(file, catalogUrl);
  const addonsPath = `${catalogUrl.pathname.slice(
    0,
    catalogUrl.pathname.lastIndexOf("/") + 1,
  )}addons/`;

  if (
    fileUrl.origin !== catalogUrl.origin ||
    !fileUrl.pathname.startsWith(addonsPath)
  ) {
    throw new Error("INVALID_ADDON_FILE_PATH");
  }

  return fileUrl.toString();
};

export const parseAddonCatalog = (value: unknown): AddonCatalogEntry[] => {
  if (!isRecord(value) || !Array.isArray(value.addons)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }

  const ids = new Set<string>();
  return value.addons.map((entry: unknown) => {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      !ADDON_ID_PATTERN.test(entry.id) ||
      typeof entry.file !== "string"
    ) {
      throw new Error("INVALID_ADDONS_CATALOG");
    }

    getAddonFileUrl(entry.file);
    if (ids.has(entry.id)) {
      throw new Error("DUPLICATE_ADDON_ID");
    }
    ids.add(entry.id);

    return { id: entry.id, file: entry.file };
  });
};

export const parseAddonDefinition = (
  value: unknown,
  expectedId: string,
): AddonDefinition => {
  if (
    !isRecord(value) ||
    value.id !== expectedId ||
    typeof value.requiresNetwork !== "boolean"
  ) {
    throw new Error("INVALID_ADDON_DEFINITION");
  }

  if (value.translations !== undefined) {
    if (!isRecord(value.translations)) {
      throw new Error("INVALID_ADDON_TRANSLATIONS");
    }
    for (const translation of Object.values(value.translations)) {
      if (
        !isRecord(translation) ||
        (translation.title !== undefined &&
          typeof translation.title !== "string") ||
        (translation.description !== undefined &&
          typeof translation.description !== "string")
      ) {
        throw new Error("INVALID_ADDON_TRANSLATIONS");
      }
    }
  }

  return value as AddonDefinition;
};

export const fetchAddonDefinition = async (
  entry: AddonCatalogEntry,
): Promise<AddonDefinition> => {
  const response = await fetch(getAddonFileUrl(entry.file));
  if (!response.ok) {
    throw new Error("ADDON_REQUEST_FAILED");
  }

  return parseAddonDefinition(await response.json(), entry.id);
};

export const ensureAddonsDirExists = async () => {
  const dirInfo = await FileSystem.getInfoAsync(ADDONS_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(ADDONS_DIR, { intermediates: true });
  }
};

export const downloadAddon = async (
  addonId: string,
  file: string,
  onProgress: (progress: number) => void,
): Promise<AddonDefinition> => {
  if (!ADDON_ID_PATTERN.test(addonId)) {
    throw new Error("INVALID_ADDON_ID");
  }

  const downloadUrl = getAddonFileUrl(file);
  await ensureAddonsDirExists();
  const fileUri = `${ADDONS_DIR}${addonId}.json`;
  const temporaryUri = `${ADDONS_DIR}${addonId}.${Date.now()}.download`;

  try {
    const downloadResumable = FileSystem.createDownloadResumable(
      downloadUrl,
      temporaryUri,
      {},
      (downloadProgress) => {
        const total = downloadProgress.totalBytesExpectedToWrite;
        const progress =
          total > 0
            ? Math.min(
                100,
                Math.round((downloadProgress.totalBytesWritten / total) * 100),
              )
            : 0;
        onProgress(progress);
      },
    );

    const result = await downloadResumable.downloadAsync();
    if (!result?.uri || result.status < 200 || result.status >= 300) {
      throw new Error("DOWNLOAD_FAILED");
    }

    const content = await FileSystem.readAsStringAsync(result.uri);
    const addon = parseAddonDefinition(JSON.parse(content), addonId);
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(addon));
    await markAddonAsInstalled(addonId, fileUri, file, addon);
    return addon;
  } finally {
    try {
      await FileSystem.deleteAsync(temporaryUri, { idempotent: true });
    } catch (error) {
      console.warn("Could not remove temporary addon file:", error);
    }
  }
};

const markAddonAsInstalled = async (
  addonId: string,
  localUri: string,
  file: string,
  addon: AddonDefinition,
) => {
  const existing = await getInstalledAddons();
  existing[addonId] = {
    installed: true,
    localUri,
    file,
    addon,
    installedAt: Date.now(),
  };
  await AsyncStorage.setItem(INSTALLED_ADDONS_KEY, JSON.stringify(existing));
  await syncAddonFlags(existing);
};

export const getInstalledAddons = async (): Promise<
  Record<string, InstalledAddon>
> => {
  const data = await AsyncStorage.getItem(INSTALLED_ADDONS_KEY);
  if (!data) return {};
  try {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? (parsed as Record<string, InstalledAddon>) : {};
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

const syncAddonFlags = async (installed: Record<string, InstalledAddon>) => {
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
