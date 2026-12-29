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

const recordMissingKey = ({
  key,
  reason,
}: {
  key: string;
  reason: MissingI18nKeyEntry["reason"];
}): void => {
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
const LEAK_LITERAL_VALUES = new Set(["undefined", "null", "[object Object]"]);

const matchesRequestedKey = ({
  trimmed,
  requestedKey,
}: {
  trimmed: string;
  requestedKey?: string;
}): boolean => {
  if (!requestedKey) return false;
  return trimmed === requestedKey.trim();
};

export const isRawTranslationKeyLeak = (
  value: unknown,
  requestedKey?: string,
): boolean => {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (LEAK_LITERAL_VALUES.has(trimmed)) return true;
  if (matchesRequestedKey({ trimmed, requestedKey })) return true;
  if (trimmed.startsWith("aiRecommendation.")) return true;
  if (RAW_DOT_PATH_REGEX.test(trimmed)) return true;
  return false;
};

const isUsableExplicitFallback = ({
  fallback,
}: {
  fallback?: string;
}): boolean => {
  if (typeof fallback !== "string") return false;
  if (!fallback.trim()) return false;
  return !isRawTranslationKeyLeak(fallback);
};

const pickNeutralFallback = ({
  explicitFallback,
  language,
}: {
  explicitFallback?: string;
  language?: string;
}): string => {
  if (isUsableExplicitFallback({ fallback: explicitFallback })) {
    return explicitFallback as string;
  }
  return language?.startsWith("ar")
    ? NEUTRAL_FALLBACK_BY_LANG.ar
    : NEUTRAL_FALLBACK_BY_LANG.en;
};

const normalizeSafeKey = ({ key }: { key: string }): string =>
  typeof key === "string" ? key.trim() : "";

const hasMalformedKeyContent = ({ key }: { key: string }): boolean => {
  if (!key) return true;
  if (key.includes("undefined")) return true;
  return key.includes("null");
};

const resolveMissingTranslationFallback = ({
  cleanKey,
  reason,
  options,
}: {
  cleanKey: string;
  reason: MissingI18nKeyEntry["reason"];
  options?: { fallback?: string; language?: string };
}): string => {
  recordMissingKey({ key: cleanKey, reason });
  return pickNeutralFallback({
    explicitFallback: options?.fallback,
    language: options?.language,
  });
};

const attemptTranslate = ({
  t,
  key,
  params,
}: {
  t: unknown;
  key: string;
  params?: Record<string, string | number>;
}): { ok: true; raw: unknown } | { ok: false } => {
  try {
    const translate = t as (
      key: string,
      options?: Record<string, unknown>,
    ) => unknown;
    const raw = params ? translate(key, params) : translate(key);
    return { ok: true, raw };
  } catch {
    return { ok: false };
  }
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
  const cleanKey = normalizeSafeKey({ key });
  if (hasMalformedKeyContent({ key: cleanKey })) {
    return resolveMissingTranslationFallback({
      cleanKey,
      reason: "empty_or_malformed_key",
      options,
    });
  }
  const attempt = attemptTranslate({ t, key: cleanKey, params });
  if (!attempt.ok) {
    return resolveMissingTranslationFallback({
      cleanKey,
      reason: "invalid_value",
      options,
    });
  }
  if (isRawTranslationKeyLeak(attempt.raw, cleanKey)) {
    const reason =
      attempt.raw === cleanKey ? "raw_key_returned" : "invalid_value";
    return resolveMissingTranslationFallback({ cleanKey, reason, options });
  }
  return String(attempt.raw);
};
