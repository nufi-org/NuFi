import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { isAddonCacheFresh } from "@/src/utils/addonRuntime";
import { removeStandaloneAddonFromScreen } from "@/src/utils/addonManager";

export const ADDON_RUNTIME_CACHE_PREFIX = "@addon_runtime_cache:";
export const LIVE_FETCH_TIMEOUT_MS = 10000;
const MS_PER_MINUTE = 60_000;

export interface CachedRemotePayload {
  payload: unknown;
  fetchedAt: number;
  expiresAt?: number;
}

export interface ReadRuntimeCacheOptions {
  rejectExpired?: boolean;
  now?: number;
}

export interface RuntimeCacheEvaluation {
  status: "miss" | "fresh" | "stale";
  entry?: CachedRemotePayload;
}

/**
 * Deterministic check for static web SSR renders where AsyncStorage and
 * browser window state must not be touched during initialization.
 */
export const isStaticWebRender = (): boolean =>
  Platform.OS === "web" && typeof window === "undefined";

const isValidTimestamp = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const isRecordObject = (value: unknown): value is Record<string, unknown> => {
  if (!value) return false;
  if (typeof value !== "object") return false;
  return !Array.isArray(value);
};

const hasValidPayloadField = (candidate: Record<string, unknown>): boolean => {
  if (!("payload" in candidate)) return false;
  return candidate.payload !== undefined;
};

const hasValidExpiry = (candidate: Record<string, unknown>): boolean => {
  if (candidate.expiresAt === undefined) return true;
  return isValidTimestamp(candidate.expiresAt);
};

export const isValidCachedPayload = (
  value: unknown,
): value is CachedRemotePayload => {
  if (!isRecordObject(value)) return false;
  if (!hasValidPayloadField(value)) return false;
  if (!isValidTimestamp(value.fetchedAt)) return false;
  return hasValidExpiry(value);
};

export const isCacheEntryExpired = (
  entry: CachedRemotePayload,
  now: number = Date.now(),
): boolean => {
  if (entry.expiresAt !== undefined && now > entry.expiresAt) {
    return true;
  }
  return entry.fetchedAt > now;
};

export const evaluateRuntimeCacheEntry = (
  entry: CachedRemotePayload | undefined,
  refreshIntervalMinutes: number,
  now: number = Date.now(),
): RuntimeCacheEvaluation => {
  if (!entry || !isValidCachedPayload(entry)) {
    return { status: "miss" };
  }
  if (entry.fetchedAt > now) {
    return { status: "miss" };
  }
  const withinExplicitExpiry =
    entry.expiresAt === undefined || now < entry.expiresAt;
  const fresh =
    withinExplicitExpiry &&
    isAddonCacheFresh(entry.fetchedAt, refreshIntervalMinutes, now);
  return {
    status: fresh ? "fresh" : "stale",
    entry,
  };
};

const parseCacheEntry = (
  raw: string,
  options: ReadRuntimeCacheOptions,
): CachedRemotePayload | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isValidCachedPayload(parsed)) return undefined;
  const now = options.now ?? Date.now();
  if (parsed.fetchedAt > now) return undefined;
  if (options.rejectExpired && isCacheEntryExpired(parsed, now)) return undefined;
  return {
    payload: parsed.payload,
    fetchedAt: parsed.fetchedAt,
    ...(parsed.expiresAt !== undefined ? { expiresAt: parsed.expiresAt } : {}),
  };
};

export const readRuntimeCache = async (
  cacheKey: string,
  options: ReadRuntimeCacheOptions = {},
): Promise<CachedRemotePayload | undefined> => {
  if (isStaticWebRender()) return undefined;
  if (!cacheKey.trim()) return undefined;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (!raw) return undefined;
    return parseCacheEntry(raw, options);
  } catch {
    return undefined;
  }
};

const resolveCacheExpiry = (
  entry: CachedRemotePayload,
  refreshIntervalMinutes?: number,
): number | undefined => {
  if (refreshIntervalMinutes === undefined) return entry.expiresAt;
  if (!Number.isFinite(refreshIntervalMinutes)) return entry.expiresAt;
  if (refreshIntervalMinutes <= 0) return entry.expiresAt;
  return entry.fetchedAt + refreshIntervalMinutes * MS_PER_MINUTE;
};

export const writeRuntimeCache = async (
  cacheKey: string,
  entry: CachedRemotePayload,
  refreshIntervalMinutes?: number,
): Promise<boolean> => {
  if (isStaticWebRender()) return false;
  if (!cacheKey.trim()) return false;
  if (!isValidCachedPayload(entry)) return false;
  const expiresAt = resolveCacheExpiry(entry, refreshIntervalMinutes);
  const serializedEntry: CachedRemotePayload = {
    payload: entry.payload,
    fetchedAt: entry.fetchedAt,
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
  try {
    await AsyncStorage.setItem(cacheKey, JSON.stringify(serializedEntry));
    return true;
  } catch {
    return false;
  }
};

export const formatUpdatedTime = (
  timestamp: string | number | undefined,
  language: string,
): string | undefined => {
  if (timestamp === undefined) return undefined;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return typeof timestamp === "string" ? timestamp : undefined;
  }
  try {
    return date.toLocaleTimeString(language || undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return `${String(date.getHours()).padStart(2, "0")}:${String(
      date.getMinutes(),
    ).padStart(2, "0")}`;
  }
};

export const hideStandaloneAddonSafely = async (params: {
  widgetId: string;
  screenId?: string;
  instanceId?: string;
  onHide: () => void;
}): Promise<boolean> => {
  try {
    if (params.screenId) {
      await removeStandaloneAddonFromScreen(
        params.widgetId,
        params.screenId,
        params.instanceId,
      );
    }
    params.onHide();
    return true;
  } catch {
    return false;
  }
};
