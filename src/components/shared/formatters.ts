export type UnitSystem = "metric" | "imperial";

export interface FormatNumberOptions {
  locale?: string;
  maxFractionDigits?: number;
  minFractionDigits?: number;
  unitSystem?: UnitSystem;
  fallback?: string;
}

const DEFAULT_FALLBACK = "0";

export const toFiniteNumber = (value: unknown, fallback = 0): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
};

const formatNumberForLocale = (
  normalized: number,
  locale: string | undefined,
  minFractionDigits: number,
  maxFractionDigits: number,
): string | null => {
  if (!locale) return null;
  if (typeof Intl === "undefined") return null;
  if (!Intl.NumberFormat) return null;
  try {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: minFractionDigits,
      maximumFractionDigits: maxFractionDigits,
      numberingSystem: "latn",
    }).format(normalized);
  } catch {
    // Fall through to plain formatting on unsupported locale tags
    return null;
  }
};

export const formatNumber = (
  value: number | null | undefined,
  options: FormatNumberOptions = {},
): string => {
  const {
    locale,
    maxFractionDigits = 1,
    minFractionDigits = 0,
    fallback = DEFAULT_FALLBACK,
  } = options;

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  const factor = 10 ** Math.max(0, maxFractionDigits);
  const rounded = Math.round(value * factor) / factor;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;

  const localized = formatNumberForLocale(
    normalized,
    locale,
    minFractionDigits,
    maxFractionDigits,
  );
  if (localized !== null) return localized;

  if (Number.isInteger(normalized) && minFractionDigits === 0) {
    return String(normalized);
  }
  if (minFractionDigits > 0) {
    return normalized.toFixed(Math.max(minFractionDigits, maxFractionDigits));
  }
  return String(normalized);
};

export const formatWeightForUnitSystem = (
  grams: number | null | undefined,
  unitSystem: UnitSystem = "metric",
  locale?: string,
): { value: string; unit: "g" | "oz" } => {
  const safeGrams = Math.max(0, toFiniteNumber(grams, 0));
  if (unitSystem === "imperial") {
    return {
      value: formatNumber(safeGrams / 28.349523125, {
        locale,
        maxFractionDigits: 1,
      }),
      unit: "oz",
    };
  }
  return {
    value: formatNumber(safeGrams, { locale, maxFractionDigits: 1 }),
    unit: "g",
  };
};

export const formatPercentage = (
  value: number | null | undefined,
  locale?: string,
): string => `${formatNumber(toFiniteNumber(value, 0), { locale, maxFractionDigits: 0 })}%`;
