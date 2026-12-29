import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { getFallbackAddonDefinition } from "../addonFallbacks";
import { buildStandaloneWidgetIndexEntry } from "../addonManager.index";
import { isRecord, isValidAddonId } from "../addonManager.validation";
import {
  ADDONS_DIR,
  INSTALLED_ADDONS_KEY,
  INSTALLED_EMBEDDED_DATA_KEY,
  WEB_ADDON_STORAGE_PREFIX,
  isValidAddonBase,
  isValidAddonTranslations,
  isValidInstalledAddonStatus,
  type AddonDefinition,
  type AddonTranslation,
  type InstalledAddon,
  type InstalledEmbeddedData,
  type InstalledStandaloneWidget,
  getAddonDomain,
  resolveAddonDeliveryTarget,
} from "./contracts";
import {
  archiveAddonPlacements,
  getPreservedPlacement,
  readStoredStandaloneWidgets,
} from "./standalonePlacementState";
import {
  getAddonStorageItem,
  haveAddonTranslationsChanged,
  persistInstalledState,
  removeAddonStorageItem,
  syncTranslationsSafely,
  withAddonStateLock,
} from "./storageAndTranslations";

let scheduledAddonAudit: Promise<Record<string, InstalledAddon>> | undefined;

interface EntryInspectionResult {
  installed?: InstalledAddon;
  shouldSyncTranslations: boolean;
}

const stringOrDefault = (params: { value: unknown; fallback: string }): string =>
  typeof params.value === "string" ? params.value : params.fallback;

const recordOrEmpty = <T,>(value: unknown): T =>
  (isRecord(value) ? value : {}) as T;

export const parseAddonDefinition = (
  value: unknown,
  expectedId: string,
): AddonDefinition => {
  if (!isValidAddonBase(value, expectedId)) {
    throw new Error("INVALID_ADDON_DEFINITION");
  }
  if (!isValidAddonTranslations(value.translations)) {
    throw new Error("INVALID_ADDON_TRANSLATIONS");
  }
  return {
    ...value,
    schemaVersion: (value.schemaVersion as string | number | undefined) ?? 1,
    id: expectedId,
    version: stringOrDefault({ value: value.version, fallback: "1.0.0" }),
    type: stringOrDefault({ value: value.type, fallback: "addon" }),
    requiresNetwork: Boolean(value.requiresNetwork),
    translations: recordOrEmpty<Record<string, AddonTranslation>>(value.translations),
    config: recordOrEmpty<Record<string, unknown>>(value.config),
  };
};

type ParseAddonFileContentArgs = [content: string, expectedId: string];

export const parseAddonFileContent = (
  ...args: ParseAddonFileContentArgs
): AddonDefinition => {
  const [content, expectedId] = args;
  try {
    return parseAddonDefinition(JSON.parse(content), expectedId);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("INVALID_ADDON_DEFINITION");
    }
    throw error;
  }
};

export const ensureAddonsDirExists = async (): Promise<void> => {
  if (Platform.OS === "web") return;
  const dirInfo = await FileSystem.getInfoAsync(ADDONS_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(ADDONS_DIR, { intermediates: true });
  }
};

const removeLocalAddonFile = async (addonId: string): Promise<void> => {
  if (Platform.OS === "web") {
    try {
      await removeAddonStorageItem(`${WEB_ADDON_STORAGE_PREFIX}${addonId}`);
    } catch (error) {
      console.warn(`Could not remove web addon ${addonId}:`, error);
    }
    return;
  }
  try {
    await FileSystem.deleteAsync(`${ADDONS_DIR}${addonId}.json`, {
      idempotent: true,
    });
  } catch (error) {
    console.warn(`Could not remove invalid addon file ${addonId}:`, error);
  }
};

export const createAddonIndexes = (
  installed: Record<string, InstalledAddon>,
  previousWidgets: Record<string, InstalledStandaloneWidget>,
): {
  standaloneWidgets: Record<string, InstalledStandaloneWidget>;
  embeddedData: Record<string, InstalledEmbeddedData>;
} => {
  const standaloneWidgets: Record<string, InstalledStandaloneWidget> = {};
  const embeddedData: Record<string, InstalledEmbeddedData> = {};

  for (const [id, status] of Object.entries(installed)) {
    const addon = status.addon;
    if (!addon) continue;
    try {
      if (resolveAddonDeliveryTarget(addon) === "standalone_widget") {
        standaloneWidgets[id] = buildStandaloneWidgetIndexEntry(
          addon,
          getPreservedPlacement(previousWidgets[id], addon.id),
        );
      } else {
        const domain = getAddonDomain(addon);
        embeddedData[domain] ??= {};
        embeddedData[domain][id] = addon;
      }
    } catch (error) {
      console.warn(`Could not index installed addon ${id}:`, error);
    }
  }

  return { standaloneWidgets, embeddedData };
};

export const saveInstalledState = async (
  installed: Record<string, InstalledAddon>,
  previousWidgets: Record<string, InstalledStandaloneWidget>,
): Promise<void> => {
  const { standaloneWidgets, embeddedData } = createAddonIndexes(
    installed,
    previousWidgets,
  );
  await persistInstalledState(installed, standaloneWidgets, embeddedData);
};

// Stage 1: build normalized inspection output once metadata + payload pass.
const buildInspectedAddonResult = (
  localUri: string,
  status: Record<string, unknown>,
  addon: AddonDefinition,
): EntryInspectionResult => ({
  installed: {
    installed: true,
    localUri,
    ...(typeof status.file === "string" ? { file: status.file } : {}),
    ...(typeof status.installedAt === "number"
      ? { installedAt: status.installedAt }
      : {}),
    addon,
  },
  shouldSyncTranslations: haveAddonTranslationsChanged(status.addon, addon),
});

// Stage 2 (web): inline addon -> web storage -> bundled fallback.
const resolveWebAddonDefinition = async (
  id: string,
  status: Record<string, unknown>,
): Promise<AddonDefinition | undefined> => {
  if (isRecord(status.addon)) {
    return status.addon as unknown as AddonDefinition;
  }
  try {
    const stored = await getAddonStorageItem(`${WEB_ADDON_STORAGE_PREFIX}${id}`);
    if (stored) return parseAddonFileContent(stored, id);
  } catch {
    // Fall through to bundled definition lookup
  }
  return getFallbackAddonDefinition(id);
};

const inspectWebAddonEntry = async (
  id: string,
  status: Record<string, unknown>,
): Promise<EntryInspectionResult> => {
  const addon = await resolveWebAddonDefinition(id, status);
  if (!addon) {
    await removeLocalAddonFile(id);
    return { shouldSyncTranslations: true };
  }
  const localUri =
    typeof status.localUri === "string" ? status.localUri : `web://${id}.json`;
  return buildInspectedAddonResult(localUri, status, addon);
};

// Stage 3 (native): file existence check -> file read & manifest parse.
const readVerifiedNativeAddon = async (params: {
  id: string;
  localUri: string;
}): Promise<{ status: "valid"; addon: AddonDefinition } | { status: "missing" } | { status: "corrupt" }> => {
  const { id, localUri } = params;
  try {
    const fileInfo = await FileSystem.getInfoAsync(localUri);
    if (!fileInfo.exists) return { status: "missing" };
    const content = await FileSystem.readAsStringAsync(localUri);
    return { status: "valid", addon: parseAddonFileContent(content, id) };
  } catch (error) {
    console.warn(`Removing invalid installed addon ${id}:`, error);
    return { status: "corrupt" };
  }
};

const inspectNativeAddonEntry = async (
  id: string,
  status: Record<string, unknown> & { localUri: string },
): Promise<EntryInspectionResult> => {
  const verification = await readVerifiedNativeAddon({
    id,
    localUri: status.localUri,
  });
  if (verification.status === "missing") {
    return { shouldSyncTranslations: true };
  }
  if (verification.status === "corrupt") {
    await removeLocalAddonFile(id);
    return { shouldSyncTranslations: true };
  }
  return buildInspectedAddonResult(status.localUri, status, verification.addon);
};

// Explicit staged evaluator: ID/metadata -> install status -> file integrity.
const inspectInstalledAddonEntry = async (
  id: string,
  status: unknown,
): Promise<EntryInspectionResult> => {
  if (!isValidAddonId(id)) {
    return { shouldSyncTranslations: true };
  }
  if (!isRecord(status) || !isValidInstalledAddonStatus(id, status)) {
    await removeLocalAddonFile(id);
    return { shouldSyncTranslations: true };
  }
  return Platform.OS === "web"
    ? inspectWebAddonEntry(id, status)
    : inspectNativeAddonEntry(id, status);
};

const readInstalledAddonsRaw = async (): Promise<unknown> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_ADDONS_KEY);
    return data ? JSON.parse(data) : {};
  } catch (error) {
    console.warn("Could not read installed addons:", error);
    throw new Error("INSTALLED_ADDONS_READ_FAILED");
  }
};

const clearInvalidInstalledList = async (): Promise<void> => {
  try {
    await removeAddonStorageItem(INSTALLED_ADDONS_KEY);
  } catch (error) {
    console.warn("Could not clear the invalid installed addon list:", error);
  }
};

export const auditInstalledAddonsInternal = async (): Promise<
  Record<string, InstalledAddon>
> => {
  const parsed = await readInstalledAddonsRaw();
  const installed: Record<string, InstalledAddon> = {};
  let shouldSyncTranslations = false;

  if (isRecord(parsed)) {
    for (const [id, status] of Object.entries(parsed)) {
      const inspection = await inspectInstalledAddonEntry(id, status);
      shouldSyncTranslations ||= inspection.shouldSyncTranslations;
      if (inspection.installed) installed[id] = inspection.installed;
    }
  } else {
    shouldSyncTranslations = true;
    await clearInvalidInstalledList();
  }

  const previousWidgets = await readStoredStandaloneWidgets();
  await saveInstalledState(installed, previousWidgets);
  if (shouldSyncTranslations) syncTranslationsSafely(installed);
  return installed;
};

export const auditInstalledAddons = (): Promise<
  Record<string, InstalledAddon>
> => withAddonStateLock(auditInstalledAddonsInternal);

export const scheduleAddonAudit = (): Promise<
  Record<string, InstalledAddon>
> => {
  if (scheduledAddonAudit) return scheduledAddonAudit;
  const audit = withAddonStateLock(auditInstalledAddonsInternal);
  const tracked = audit.finally(() => {
    if (scheduledAddonAudit === tracked) scheduledAddonAudit = undefined;
  });
  scheduledAddonAudit = tracked;
  return tracked;
};

const parseFastInstalledEntry = (
  id: string,
  status: unknown,
): InstalledAddon | undefined => {
  if (!isValidAddonId(id) || !isRecord(status)) return undefined;
  if (!isValidInstalledAddonStatus(id, status) || !isRecord(status.addon)) {
    return undefined;
  }
  return {
    installed: true,
    localUri: status.localUri,
    ...(typeof status.file === "string" ? { file: status.file } : {}),
    ...(typeof status.installedAt === "number"
      ? { installedAt: status.installedAt }
      : {}),
    addon: parseAddonDefinition(status.addon, id),
  };
};

export const readFastInstalledAddons = async (): Promise<
  Record<string, InstalledAddon> | undefined
> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_ADDONS_KEY);
    if (!data) return undefined;
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return undefined;

    const installed: Record<string, InstalledAddon> = {};
    for (const [id, status] of Object.entries(parsed)) {
      const entry = parseFastInstalledEntry(id, status);
      if (!entry) return undefined;
      installed[id] = entry;
    }
    return installed;
  } catch (error) {
    console.warn("Could not read the installed addon cache:", error);
    return undefined;
  }
};

export const getInstalledAddons = async (): Promise<
  Record<string, InstalledAddon>
> => {
  const cached = await readFastInstalledAddons();
  if (!cached) return auditInstalledAddons();
  void scheduleAddonAudit().catch((error) => {
    console.warn("Could not audit installed addons in the background:", error);
  });
  return cached;
};

const parseFastEmbeddedData = (
  value: unknown,
): InstalledEmbeddedData | undefined => {
  if (!isRecord(value)) return undefined;
  const parsed: InstalledEmbeddedData = {};
  try {
    for (const [id, addon] of Object.entries(value)) {
      if (!isValidAddonId(id)) return undefined;
      parsed[id] = parseAddonDefinition(addon, id);
    }
    return parsed;
  } catch {
    return undefined;
  }
};

const readCachedEmbeddedDomain = async (
  normalizedDomain: string,
): Promise<InstalledEmbeddedData | undefined> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_EMBEDDED_DATA_KEY);
    if (!data) return undefined;
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return undefined;
    const domainData = parsed[normalizedDomain];
    return domainData === undefined ? {} : parseFastEmbeddedData(domainData);
  } catch (error) {
    console.warn("Could not read the embedded addon cache:", error);
    return undefined;
  }
};

export const getInstalledEmbeddedData = async (
  domain: string,
): Promise<InstalledEmbeddedData> => {
  const normalizedDomain = domain.toLowerCase();
  const cached = await readCachedEmbeddedDomain(normalizedDomain);
  if (cached) {
    void scheduleAddonAudit().catch((error) => {
      console.warn("Could not audit installed addons in the background:", error);
    });
    return cached;
  }
  const installed = await auditInstalledAddons();
  return (
    createAddonIndexes(installed, await readStoredStandaloneWidgets())
      .embeddedData[normalizedDomain] ?? {}
  );
};

type RemoveAddonArgs = [addonId: string, localUri: string];

export const removeAddon = async (
  ...args: RemoveAddonArgs
): Promise<void> =>
  withAddonStateLock(async () => {
    const [addonId, localUri] = args;
    if (!isValidAddonId(addonId)) throw new Error("INVALID_ADDON_ID");
    const expectedUri = `${ADDONS_DIR}${addonId}.json`;
    if (Platform.OS !== "web" && localUri !== expectedUri) {
      throw new Error("INVALID_ADDON_LOCAL_PATH");
    }

    const existing = await auditInstalledAddonsInternal();
    const previousWidgets = await readStoredStandaloneWidgets();
    await archiveAddonPlacements(addonId, previousWidgets[addonId]);
    if (Platform.OS === "web") {
      await removeAddonStorageItem(`${WEB_ADDON_STORAGE_PREFIX}${addonId}`);
    } else {
      await FileSystem.deleteAsync(expectedUri, { idempotent: true });
    }
    const wasInstalled = existing[addonId] !== undefined;
    delete existing[addonId];
    delete previousWidgets[addonId];
    await saveInstalledState(existing, previousWidgets);
    if (wasInstalled) syncTranslationsSafely(existing);
  });
