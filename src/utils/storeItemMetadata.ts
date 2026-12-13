import type { AddonDeliveryTarget } from "./addonManager";
import type { StoreCategoryId } from "./storeCategories";

export const DEFAULT_LIVE_STORE_BASE_URL =
  "https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json";

export interface StoreItemMetadataInput {
  id?: string;
  type?: string;
  renderKind?: string;
  category?: string;
  domain?: string;
  deliveryTarget?: AddonDeliveryTarget;
  capabilities?: readonly string[];
  image?: string;
  imageUrl?: string;
  iconUrl?: string;
  thumbnail?: string;
  thumbnailUrl?: string;
  preview?: Record<string, unknown>;
  sizeBytes?: number;
  fileSizeBytes?: number;
  payloadBytes?: number;
  sizeKb?: number;
  sizeKB?: number;
}

export interface FormattedStoreItemSize {
  unit: "kb" | "mb" | "unknown";
  value: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const getUtf8ByteLength = (text: string): number => {
  if (!text) return 0;
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return unescape(encodeURIComponent(text)).length;
};

const extractImageCandidates = (item: StoreItemMetadataInput): unknown[] => {
  const preview = isRecord(item.preview) ? item.preview : undefined;
  return [
    item.imageUrl,
    item.image,
    item.iconUrl,
    item.thumbnailUrl,
    item.thumbnail,
    preview?.imageUrl,
    preview?.image,
    preview?.iconUrl,
    preview?.thumbnailUrl,
    preview?.thumbnail,
  ];
};

const normalizeSafeImageUrl = (
  rawCandidate: string,
  catalogBaseUrl: string,
): string | undefined => {
  const trimmed = rawCandidate.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("data:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:") ||
    lower.startsWith("blob:")
  ) {
    return undefined;
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(catalogBaseUrl);
  } catch {
    return undefined;
  }

  if (lower.startsWith("https://")) {
    try {
      return new URL(trimmed).toString();
    } catch {
      return undefined;
    }
  }

  if (lower.startsWith("http://")) {
    try {
      const parsed = new URL(trimmed);
      return baseUrl.protocol === "http:" && parsed.origin === baseUrl.origin
        ? parsed.toString()
        : undefined;
    } catch {
      return undefined;
    }
  }

  if (trimmed.startsWith("//") || trimmed.includes("..")) {
    return undefined;
  }

  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.origin !== baseUrl.origin) {
      return undefined;
    }
    return resolved.toString();
  } catch {
    return undefined;
  }
};

export const resolveLiveStoreImageUrl = (
  item: StoreItemMetadataInput,
  catalogBaseUrl = DEFAULT_LIVE_STORE_BASE_URL,
): string | undefined => {
  for (const candidate of extractImageCandidates(item)) {
    if (typeof candidate !== "string") continue;
    const resolved = normalizeSafeImageUrl(candidate, catalogBaseUrl);
    if (resolved) return resolved;
  }
  return undefined;
};

export const resolveStoreItemSizeBytes = (
  item: StoreItemMetadataInput,
  fallbackPayload?: unknown,
): number | undefined => {
  const byteCandidates = [
    item.sizeBytes,
    item.fileSizeBytes,
    item.payloadBytes,
  ];
  for (const candidate of byteCandidates) {
    if (
      typeof candidate === "number" &&
      Number.isFinite(candidate) &&
      candidate > 0
    ) {
      return Math.round(candidate);
    }
  }

  const kbCandidates = [item.sizeKb, item.sizeKB];
  for (const candidate of kbCandidates) {
    if (
      typeof candidate === "number" &&
      Number.isFinite(candidate) &&
      candidate > 0
    ) {
      return Math.round(candidate * 1000);
    }
  }

  if (typeof fallbackPayload === "string" && fallbackPayload.length > 0) {
    return getUtf8ByteLength(fallbackPayload);
  }
  if (isRecord(fallbackPayload)) {
    return getUtf8ByteLength(JSON.stringify(fallbackPayload));
  }

  return undefined;
};

export const formatStoreItemSize = (
  sizeBytes?: number | null,
): FormattedStoreItemSize => {
  if (
    typeof sizeBytes !== "number" ||
    !Number.isFinite(sizeBytes) ||
    sizeBytes <= 0
  ) {
    return { unit: "unknown", value: "" };
  }

  const kb = sizeBytes / 1000;
  if (kb > 1000) {
    const mb = kb / 1000;
    const rounded =
      mb >= 10 ? Number(mb.toFixed(1)) : Number(mb.toFixed(2));
    return {
      unit: "mb",
      value: String(rounded),
    };
  }

  const roundedKb =
    kb >= 100 ? Math.round(kb) : Number(Math.max(0.1, kb).toFixed(1));
  return {
    unit: "kb",
    value: String(roundedKb),
  };
};

export const resolveStoreItemTypeKey = (
  item: StoreItemMetadataInput,
  storeCategory: StoreCategoryId,
  deliveryTarget?: AddonDeliveryTarget,
): string => {
  const normalizedType = (item.type ?? "").trim().toLowerCase();
  const normalizedRenderKind = (item.renderKind ?? "").trim().toLowerCase();
  const capabilities = Array.isArray(item.capabilities)
    ? item.capabilities.map((cap) => cap.trim().toLowerCase())
    : [];

  if (storeCategory === "modes") {
    return "addonsStore.item_type_mode";
  }

  if (storeCategory === "themes") {
    const mentionsShape =
      normalizedType.includes("shape") ||
      capabilities.some((cap) => cap.includes("shape"));
    const mentionsTheme =
      normalizedType.includes("theme") ||
      normalizedType.includes("color") ||
      capabilities.some((cap) => cap.includes("theme") || cap.includes("color"));
    if (mentionsShape && !mentionsTheme) {
      return "addonsStore.item_type_shape";
    }
    return "addonsStore.item_type_theme";
  }

  if (
    normalizedRenderKind === "action_button" ||
    normalizedType === "button" ||
    normalizedType === "action_button"
  ) {
    return "addonsStore.item_type_button";
  }

  if (
    normalizedRenderKind === "interactive_screen" ||
    normalizedType === "screen" ||
    normalizedType === "interactive_screen"
  ) {
    return "addonsStore.item_type_screen";
  }

  if (
    storeCategory === "data_packs" ||
    deliveryTarget === "embedded_data" ||
    normalizedType === "data_pack"
  ) {
    return "addonsStore.item_type_data_pack";
  }

  return "addonsStore.item_type_widget";
};
