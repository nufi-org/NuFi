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

const UNSAFE_IMAGE_SCHEMES = [
  "data:",
  "javascript:",
  "vbscript:",
  "file:",
  "blob:",
];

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

const hasUnsafeImageScheme = ({ lower }: { lower: string }): boolean =>
  UNSAFE_IMAGE_SCHEMES.some((scheme) => lower.startsWith(scheme));

const tryParseUrl = ({
  value,
  base,
}: {
  value: string;
  base?: URL;
}): URL | null => {
  try {
    return base ? new URL(value, base) : new URL(value);
  } catch {
    return null;
  }
};

const isSafeHttpCandidate = ({
  baseUrl,
  parsed,
}: {
  baseUrl: URL;
  parsed: URL;
}): boolean => {
  if (baseUrl.protocol !== "http:") return false;
  return parsed.origin === baseUrl.origin;
};

const hasUnsafeRelativePath = ({ value }: { value: string }): boolean => {
  if (value.startsWith("//")) return true;
  return value.includes("..");
};

const resolveHttpsCandidate = (value: string): string | undefined => {
  const parsed = tryParseUrl({ value });
  if (!parsed) return undefined;
  return parsed.toString();
};

const resolveHttpCandidate = ({
  value,
  baseUrl,
}: {
  value: string;
  baseUrl: URL;
}): string | undefined => {
  const parsed = tryParseUrl({ value });
  if (!parsed) return undefined;
  if (!isSafeHttpCandidate({ baseUrl, parsed })) return undefined;
  return parsed.toString();
};

const resolveRelativeImageUrl = ({
  value,
  baseUrl,
}: {
  value: string;
  baseUrl: URL;
}): string | undefined => {
  if (hasUnsafeRelativePath({ value })) return undefined;
  const resolved = tryParseUrl({ value, base: baseUrl });
  if (!resolved) return undefined;
  if (resolved.origin !== baseUrl.origin) return undefined;
  return resolved.toString();
};

const normalizeSafeImageUrl = (
  rawCandidate: string,
  catalogBaseUrl: string,
): string | undefined => {
  const trimmed = rawCandidate.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  if (hasUnsafeImageScheme({ lower })) return undefined;

  const baseUrl = tryParseUrl({ value: catalogBaseUrl });
  if (!baseUrl) return undefined;

  if (lower.startsWith("https://")) return resolveHttpsCandidate(trimmed);
  if (lower.startsWith("http://")) {
    return resolveHttpCandidate({ value: trimmed, baseUrl });
  }
  return resolveRelativeImageUrl({ value: trimmed, baseUrl });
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

const isPositiveFiniteNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  return value > 0;
};

const findFirstPositiveSize = ({
  candidates,
}: {
  candidates: (number | undefined)[];
}): number | undefined => {
  for (const candidate of candidates) {
    if (isPositiveFiniteNumber(candidate)) return candidate;
  }
  return undefined;
};

const resolveFallbackPayloadBytes = (
  fallbackPayload: unknown,
): number | undefined => {
  if (typeof fallbackPayload === "string") {
    return fallbackPayload.length > 0
      ? getUtf8ByteLength(fallbackPayload)
      : undefined;
  }
  if (isRecord(fallbackPayload)) {
    return getUtf8ByteLength(JSON.stringify(fallbackPayload));
  }
  return undefined;
};

export const resolveStoreItemSizeBytes = (
  item: StoreItemMetadataInput,
  fallbackPayload?: unknown,
): number | undefined => {
  const byteSize = findFirstPositiveSize({
    candidates: [item.sizeBytes, item.fileSizeBytes, item.payloadBytes],
  });
  if (byteSize !== undefined) return Math.round(byteSize);

  const kbSize = findFirstPositiveSize({
    candidates: [item.sizeKb, item.sizeKB],
  });
  if (kbSize !== undefined) return Math.round(kbSize * 1000);

  return resolveFallbackPayloadBytes(fallbackPayload);
};

const isValidStoreSize = (sizeBytes?: number | null): sizeBytes is number => {
  if (typeof sizeBytes !== "number") return false;
  if (!Number.isFinite(sizeBytes)) return false;
  return sizeBytes > 0;
};

export const formatStoreItemSize = (
  sizeBytes?: number | null,
): FormattedStoreItemSize => {
  if (!isValidStoreSize(sizeBytes)) {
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

const mentionsAnyKeyword = ({
  normalizedType,
  capabilities,
  keywords,
}: {
  normalizedType: string;
  capabilities: string[];
  keywords: string[];
}): boolean => {
  if (keywords.some((keyword) => normalizedType.includes(keyword))) return true;
  return capabilities.some((cap) =>
    keywords.some((keyword) => cap.includes(keyword)),
  );
};

const isShapeOnlyTheme = ({
  mentionsShape,
  mentionsTheme,
}: {
  mentionsShape: boolean;
  mentionsTheme: boolean;
}): boolean => {
  if (!mentionsShape) return false;
  return !mentionsTheme;
};

const isActionButtonType = ({
  normalizedRenderKind,
  normalizedType,
}: {
  normalizedRenderKind: string;
  normalizedType: string;
}): boolean => {
  if (normalizedRenderKind === "action_button") return true;
  if (normalizedType === "button") return true;
  return normalizedType === "action_button";
};

const isInteractiveScreenType = ({
  normalizedRenderKind,
  normalizedType,
}: {
  normalizedRenderKind: string;
  normalizedType: string;
}): boolean => {
  if (normalizedRenderKind === "interactive_screen") return true;
  if (normalizedType === "screen") return true;
  return normalizedType === "interactive_screen";
};

const isDataPackType = ({
  storeCategory,
  deliveryTarget,
  normalizedType,
}: {
  storeCategory: StoreCategoryId;
  deliveryTarget?: AddonDeliveryTarget;
  normalizedType: string;
}): boolean => {
  if (storeCategory === "data_packs") return true;
  if (deliveryTarget === "embedded_data") return true;
  return normalizedType === "data_pack";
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
    const mentionsShape = mentionsAnyKeyword({
      normalizedType,
      capabilities,
      keywords: ["shape"],
    });
    const mentionsTheme = mentionsAnyKeyword({
      normalizedType,
      capabilities,
      keywords: ["theme", "color"],
    });
    if (isShapeOnlyTheme({ mentionsShape, mentionsTheme })) {
      return "addonsStore.item_type_shape";
    }
    return "addonsStore.item_type_theme";
  }

  if (isActionButtonType({ normalizedRenderKind, normalizedType })) {
    return "addonsStore.item_type_button";
  }

  if (isInteractiveScreenType({ normalizedRenderKind, normalizedType })) {
    return "addonsStore.item_type_screen";
  }

  if (isDataPackType({ storeCategory, deliveryTarget, normalizedType })) {
    return "addonsStore.item_type_data_pack";
  }

  return "addonsStore.item_type_widget";
};
