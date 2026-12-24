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

export const isValidCachedPayload = (
  value: unknown,
): value is CachedRemotePayload => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (!("payload" in candidate) || candidate.payload === undefined) {
    return false;
  }
  if (!isValidTimestamp(candidate.fetchedAt)) {
    return false;
  }
  if (candidate.expiresAt !== undefined && !isValidTimestamp(candidate.expiresAt)) {
    return false;
  }
  return true;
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

export const readRuntimeCache = async (
  cacheKey: string,
  options: ReadRuntimeCacheOptions = {},
): Promise<CachedRemotePayload | undefined> => {
  if (isStaticWebRender() || !cacheKey.trim()) return undefined;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidCachedPayload(parsed)) {
      return undefined;
    }
    const now = options.now ?? Date.now();
    if (parsed.fetchedAt > now) {
      return undefined;
    }
    if (options.rejectExpired && isCacheEntryExpired(parsed, now)) {
      return undefined;
    }
    return {
      payload: parsed.payload,
      fetchedAt: parsed.fetchedAt,
      ...(parsed.expiresAt !== undefined ? { expiresAt: parsed.expiresAt } : {}),
    };
  } catch {
    return undefined;
  }
};

export const writeRuntimeCache = async (
  cacheKey: string,
  entry: CachedRemotePayload,
  refreshIntervalMinutes?: number,
): Promise<boolean> => {
  if (isStaticWebRender() || !cacheKey.trim() || !isValidCachedPayload(entry)) {
    return false;
  }
  const serializedEntry: CachedRemotePayload = {
    payload: entry.payload,
    fetchedAt: entry.fetchedAt,
    ...(refreshIntervalMinutes !== undefined &&
    Number.isFinite(refreshIntervalMinutes) &&
    refreshIntervalMinutes > 0
      ? { expiresAt: entry.fetchedAt + refreshIntervalMinutes * MS_PER_MINUTE }
      : entry.expiresAt !== undefined
        ? { expiresAt: entry.expiresAt }
        : {}),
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
