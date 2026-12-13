export type SignalQuality = "offline" | "weak" | "good" | "optimal";
export type SignalBarCount = 0 | 1 | 2 | 3;
export type SignalColorHex = "#EF4444" | "#22C55E" | "#3B82F6";

export type StoreConnectionStatus =
  | "checking"
  | "connected"
  | "disconnected"
  | "error";

export interface NetworkSignalInput {
  isOnline: boolean;
  latencyMs?: number | null;
  effectiveType?: string | null;
  downlinkMbps?: number | null;
}

export interface SignalStatus {
  quality: SignalQuality;
  bars: SignalBarCount;
  color: SignalColorHex;
}

export interface StoreConnectionInput {
  isChecking: boolean;
  isOnline: boolean;
  catalogNetworkOk: boolean;
  hasHttpOrServerError: boolean;
}

export type OfflineRequestType = "meal_lookup" | "addon_download";

export interface OfflinePendingRequest {
  id: string;
  type: OfflineRequestType;
  createdAt: number;
  payload: Record<string, unknown>;
}

const isFinitePositiveOrZero = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export const classifySignalQuality = (
  input: NetworkSignalInput,
): SignalStatus => {
  if (!input.isOnline) {
    return {
      quality: "offline",
      bars: 0,
      color: "#EF4444",
    };
  }

  const effectiveType = input.effectiveType?.trim().toLowerCase() ?? "";
  const latencyMs = isFinitePositiveOrZero(input.latencyMs)
    ? input.latencyMs
    : undefined;
  const downlinkMbps = isFinitePositiveOrZero(input.downlinkMbps)
    ? input.downlinkMbps
    : undefined;

  if (
    effectiveType === "slow-2g" ||
    effectiveType === "2g" ||
    (downlinkMbps !== undefined && downlinkMbps < 1) ||
    (latencyMs !== undefined && latencyMs >= 1200)
  ) {
    return {
      quality: "weak",
      bars: 1,
      color: "#EF4444",
    };
  }

  if (
    effectiveType === "3g" ||
    (downlinkMbps !== undefined && downlinkMbps < 5) ||
    (latencyMs !== undefined && latencyMs >= 350)
  ) {
    return {
      quality: "good",
      bars: 2,
      color: "#22C55E",
    };
  }

  return {
    quality: "optimal",
    bars: 3,
    color: "#3B82F6",
  };
};

export const resolveStoreConnectionStatus = (
  input: StoreConnectionInput,
): StoreConnectionStatus => {
  if (input.isChecking) {
    return "checking";
  }
  if (!input.isOnline) {
    return "disconnected";
  }
  if (input.hasHttpOrServerError) {
    return "error";
  }
  if (input.catalogNetworkOk) {
    return "connected";
  }
  return "disconnected";
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isOfflineRequestType = (value: unknown): value is OfflineRequestType =>
  value === "meal_lookup" || value === "addon_download";

export const parseOfflineRequests = (
  raw: string | null | undefined,
): OfflinePendingRequest[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is OfflinePendingRequest =>
        isPlainObject(entry) &&
        typeof entry.id === "string" &&
        entry.id.length > 0 &&
        isOfflineRequestType(entry.type) &&
        typeof entry.createdAt === "number" &&
        Number.isFinite(entry.createdAt) &&
        isPlainObject(entry.payload),
    );
  } catch {
    return [];
  }
};

export const addOfflineRequest = (
  queue: OfflinePendingRequest[],
  request: OfflinePendingRequest,
): OfflinePendingRequest[] => {
  const withoutExisting = queue.filter((item) => item.id !== request.id);
  return [...withoutExisting, request];
};

export const removeOfflineRequest = (
  queue: OfflinePendingRequest[],
  id: string,
): OfflinePendingRequest[] => queue.filter((item) => item.id !== id);

export const countPendingRequests = (queue: OfflinePendingRequest[]): number =>
  queue.length;

export const countActiveDownloads = (
  progressMap: Record<string, number>,
): number =>
  Object.values(progressMap).filter(
    (value) => typeof value === "number" && Number.isFinite(value),
  ).length;
