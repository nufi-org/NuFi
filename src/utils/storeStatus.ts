import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import {
  addOfflineRequest,
  parseOfflineRequests,
  removeOfflineRequest,
  type OfflinePendingRequest,
} from "./storeStatusLogic";

export const OFFLINE_REQUEST_QUEUE_KEY = "@offline_pending_requests";

export interface StoreConnectivityProbe {
  isOnline: boolean;
  catalogReachable: boolean;
  hasHttpOrServerError: boolean;
  latencyMs: number | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
}

interface NavigatorNetworkInformation {
  effectiveType?: unknown;
  downlink?: unknown;
  rtt?: unknown;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

const isStaticWebRender = () =>
  Platform.OS === "web" && typeof window === "undefined";

const readQueueItem = (key: string) =>
  isStaticWebRender() ? Promise.resolve(null) : AsyncStorage.getItem(key);

const writeQueueItem = (key: string, value: string) =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.setItem(key, value);

type OfflineQueueListener = (queue: OfflinePendingRequest[]) => void;
const listeners = new Set<OfflineQueueListener>();
let queueWriteLock: Promise<unknown> = Promise.resolve();

const notifyListeners = (queue: OfflinePendingRequest[]) => {
  listeners.forEach((listener) => {
    try {
      listener(queue);
    } catch (error) {
      console.warn("Offline queue listener error:", error);
    }
  });
};

const withQueueLock = <T>(operation: () => Promise<T>): Promise<T> => {
  const next = queueWriteLock.then(operation, operation);
  queueWriteLock = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
};

export const subscribeOfflineRequests = (
  listener: OfflineQueueListener,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getPendingOfflineRequests = async (): Promise<
  OfflinePendingRequest[]
> => {
  try {
    const raw = await readQueueItem(OFFLINE_REQUEST_QUEUE_KEY);
    return parseOfflineRequests(raw);
  } catch (error) {
    console.warn("Could not read pending offline requests:", error);
    return [];
  }
};

const updatePendingOfflineRequests = ({
  transform,
  persistWhenUnchanged = true,
}: {
  transform: (current: OfflinePendingRequest[]) => OfflinePendingRequest[];
  persistWhenUnchanged?: boolean;
}): Promise<OfflinePendingRequest[]> =>
  withQueueLock(async () => {
    const current = await getPendingOfflineRequests();
    const updated = transform(current);
    const changed = updated.length !== current.length;
    if (!changed && !persistWhenUnchanged) return updated;
    await writeQueueItem(OFFLINE_REQUEST_QUEUE_KEY, JSON.stringify(updated));
    notifyListeners(updated);
    return updated;
  });

export const enqueuePendingOfflineRequest = (
  request: OfflinePendingRequest,
): Promise<OfflinePendingRequest[]> =>
  updatePendingOfflineRequests({
    transform: (current) => addOfflineRequest(current, request),
  });

export const removePendingOfflineRequest = (
  id: string,
): Promise<OfflinePendingRequest[]> =>
  updatePendingOfflineRequests({
    transform: (current) => removeOfflineRequest(current, id),
    persistWhenUnchanged: false,
  });

type NavigatorConnectionHost = Navigator & {
  connection?: NavigatorNetworkInformation;
  mozConnection?: NavigatorNetworkInformation;
  webkitConnection?: NavigatorNetworkInformation;
};

const readStringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

const readFiniteNumberOrNull = (value: unknown): number | null => {
  if (typeof value !== "number") return null;
  if (!Number.isFinite(value)) return null;
  return value;
};

const resolveNavigatorConnection = (
  nav: NavigatorConnectionHost,
): NavigatorNetworkInformation | null =>
  nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;

const emptyNavigatorNetworkInfo = () => ({
  navigatorOnline: null,
  effectiveType: null,
  downlinkMbps: null,
  rttMs: null,
  connection: null,
});

export const getNavigatorNetworkInfo = (): {
  navigatorOnline: boolean | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  connection: NavigatorNetworkInformation | null;
} => {
  if (typeof navigator === "undefined") {
    return emptyNavigatorNetworkInfo();
  }
  const nav = navigator as NavigatorConnectionHost;
  const connection = resolveNavigatorConnection(nav);
  return {
    navigatorOnline: typeof nav.onLine === "boolean" ? nav.onLine : null,
    effectiveType: readStringOrNull(connection?.effectiveType),
    downlinkMbps: readFiniteNumberOrNull(connection?.downlink),
    rttMs: readFiniteNumberOrNull(connection?.rtt),
    connection,
  };
};

export const probeStoreConnectivity = async (
  catalogUrl: string,
  timeoutMs = 5000,
): Promise<StoreConnectivityProbe> => {
  const navInfo = getNavigatorNetworkInfo();

  if (navInfo.navigatorOnline === false) {
    return {
      isOnline: false,
      catalogReachable: false,
      hasHttpOrServerError: false,
      latencyMs: null,
      effectiveType: navInfo.effectiveType,
      downlinkMbps: navInfo.downlinkMbps,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch(catalogUrl, {
      method: "HEAD",
      signal: controller.signal,
    });
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const refreshedNav = getNavigatorNetworkInfo();

    if (response.ok) {
      return {
        isOnline: true,
        catalogReachable: true,
        hasHttpOrServerError: false,
        latencyMs,
        effectiveType: refreshedNav.effectiveType,
        downlinkMbps: refreshedNav.downlinkMbps,
      };
    }

    return {
      isOnline: true,
      catalogReachable: false,
      hasHttpOrServerError: true,
      latencyMs,
      effectiveType: refreshedNav.effectiveType,
      downlinkMbps: refreshedNav.downlinkMbps,
    };
  } catch {
    const refreshedNav = getNavigatorNetworkInfo();
    const browserOffline = refreshedNav.navigatorOnline === false;
    const browserExplicitlyOnline = refreshedNav.navigatorOnline === true;
    return {
      isOnline: browserExplicitlyOnline,
      catalogReachable: false,
      hasHttpOrServerError: !browserOffline && browserExplicitlyOnline,
      latencyMs: null,
      effectiveType: refreshedNav.effectiveType,
      downlinkMbps: refreshedNav.downlinkMbps,
    };
  } finally {
    clearTimeout(timer);
  }
};
