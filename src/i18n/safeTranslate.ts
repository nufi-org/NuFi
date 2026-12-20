export type SafeTranslateFn = (
  key: string,
  options?: Record<string, unknown>,
) => string;

export interface MissingI18nKeyEntry {
  key: string;
  reason: "empty_or_malformed_key" | "raw_key_returned" | "invalid_value";
  count: number;
  lastSeenAt: string;
}

const missingKeyRegistry = new Map<string, MissingI18nKeyEntry>();

const RAW_DOT_PATH_REGEX = /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/;

const NEUTRAL_FALLBACK_BY_LANG = {
  en: "Pending review",
  ar: "قيد المراجعة",
} as const;

const recordMissingKey = (
  key: string,
  reason: MissingI18nKeyEntry["reason"],
): void => {
  const safeKey = String(key ?? "").trim() || "<empty>";
  const existing = missingKeyRegistry.get(safeKey);
  const nowIso = new Date().toISOString();
  if (existing) {
    existing.count += 1;
    existing.lastSeenAt = nowIso;
    existing.reason = reason;
    return;
  }
  missingKeyRegistry.set(safeKey, {
    key: safeKey,
    reason,
    count: 1,
    lastSeenAt: nowIso,
  });
};

export const getMissingI18nKeyDiagnostics = (): MissingI18nKeyEntry[] =>
  Array.from(missingKeyRegistry.values()).sort((a, b) =>
    a.key.localeCompare(b.key),
  );

export const resetMissingI18nKeyDiagnostics = (): void => {
  missingKeyRegistry.clear();
};

/**
 * Returns true if the rendered value looks like an unresolved translation key,
 * undefined/null literal, or object stringification leak.
 */
export const isRawTranslationKeyLeak = (
  value: unknown,
  requestedKey?: string,
): boolean => {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (
    trimmed === "undefined" ||
    trimmed === "null" ||
    trimmed === "[object Object]"
  ) {
    return true;
  }
  if (requestedKey && trimmed === requestedKey.trim()) return true;
  if (trimmed.startsWith("aiRecommendation.")) return true;
  if (RAW_DOT_PATH_REGEX.test(trimmed)) return true;
  return false;
};

const pickNeutralFallback = (
  explicitFallback?: string,
  language?: string,
): string => {
  if (
    typeof explicitFallback === "string" &&
    explicitFallback.trim().length > 0 &&
    !isRawTranslationKeyLeak(explicitFallback)
  ) {
    return explicitFallback;
  }
  return language?.startsWith("ar")
    ? NEUTRAL_FALLBACK_BY_LANG.ar
    : NEUTRAL_FALLBACK_BY_LANG.en;
};

/**
 * Safe UI & formatter localization guard:
 * - Never emits raw dot-paths (`aiRecommendation.mealTimes.*`), `undefined`, or untranslated keys.
 * - Records missing/malformed keys in dev/test diagnostics.
 * - Decouples fallback text from evaluation verdicts (neutral/cautious placeholder only;
 *   never emits synthetic "verified", "approved", or "evaluated" labels).
 */
export const safeTranslate = (
  t: unknown,
  key: string,
  params?: Record<string, string | number>,
  options?: { fallback?: string; language?: string },
): string => {
  const cleanKey = typeof key === "string" ? key.trim() : "";
  if (!cleanKey || cleanKey.includes("undefined") || cleanKey.includes("null")) {
    recordMissingKey(cleanKey, "empty_or_malformed_key");
    return pickNeutralFallback(options?.fallback, options?.language);
  }

  let raw: unknown;
  try {
    const translate = t as (key: string, options?: Record<string, unknown>) => unknown;
    raw = params ? translate(cleanKey, params) : translate(cleanKey);
  } catch {
    recordMissingKey(cleanKey, "invalid_value");
    return pickNeutralFallback(options?.fallback, options?.language);
  }

  if (isRawTranslationKeyLeak(raw, cleanKey)) {
    recordMissingKey(
      cleanKey,
      raw === cleanKey ? "raw_key_returned" : "invalid_value",
    );
    return pickNeutralFallback(options?.fallback, options?.language);
  }

  return String(raw);
};
