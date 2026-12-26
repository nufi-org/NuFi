import type {
  AddonAction,
  AddonRenderKind,
  InstalledStandaloneWidget,
} from "./addonManager";

export interface AddonDataSourceObject {
  endpoint?: string;
  refreshIntervalMinutes?: number;
  queryParams?: Record<string, unknown>;
  method?: string;
  dataPath?: string;
  unitsPath?: string;
  [key: string]: unknown;
}

export type AddonDataSources = string[] | AddonDataSourceObject;

export interface AddonEndpointConfig {
  endpoint: string;
  queryParams: Record<string, string | number | boolean>;
  refreshIntervalMinutes: number;
  dataPath?: string;
  unitsPath?: string;
}

export interface AddonMetricItem {
  key: string;
  label: string;
  value: string;
  unit?: string;
}

export interface AddonCollectionItem {
  id: string;
  translationKey?: string;
  primaryText?: string;
  secondaryText?: string;
  extraFields: Record<string, string>;
  raw: Record<string, unknown>;
}

export interface AddonCollection {
  collectionKey: string;
  items: AddonCollectionItem[];
}

export interface AddonDisplayText {
  primary?: string;
  secondary?: string;
}

export interface AddonTranslatorLike {
  t: (
    key: string,
    options?: Record<string, unknown>,
  ) => string;
  getRaw?: (key: string) => unknown;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const DEFAULT_REFRESH_INTERVAL_MINUTES = 30;
const MIN_REFRESH_INTERVAL_MINUTES = 1;
const MAX_REFRESH_INTERVAL_MINUTES = 24 * 60;

const RENDER_KIND_BY_TYPE: Record<string, AddonRenderKind> = {
  button: "action_button",
  action_button: "action_button",
  screen: "interactive_screen",
  interactive_screen: "interactive_screen",
  dynamic_card: "dynamic_widget",
  dynamic_widget: "dynamic_widget",
  widget: "dynamic_widget",
  builtin_component: "static_widget",
  static_widget: "static_widget",
};

const TECHNICAL_CONFIG_KEYS = new Set([
  "endpoint",
  "url",
  "apiUrl",
  "api_url",
  "queryParams",
  "query_params",
  "refreshIntervalMinutes",
  "refresh_interval_minutes",
  "contentSource",
  "content_source",
  "displayFields",
  "display_fields",
  "dataPath",
  "data_path",
  "unitsPath",
  "units_path",
  "title",
  "description",
  "latitude",
  "longitude",
  "lat",
  "lon",
  "lng",
  "count",
  "limit",
]);

const RESPONSE_META_KEYS = new Set([
  "id",
  "version",
  "time",
  "timestamp",
  "date",
  "interval",
  "updated_at",
  "updatedAt",
  "timezone",
  "utc_offset_seconds",
  "generationtime_ms",
]);

const PRIMARY_TEXT_KEYS = [
  "text",
  "title",
  "name",
  "label",
  "message",
  "body",
  "content",
  "headline",
  "value",
] as const;

const SECONDARY_TEXT_KEYS = [
  "subtitle",
  "author",
  "detail",
  "description",
  "caption",
  "source",
  "summary",
  "unit",
  "meta",
] as const;

const SKIPPED_COLLECTION_SCALAR_KEYS = new Set([
  "id",
  "translationKey",
  "translation_key",
  "icon",
  "image",
  "imageUrl",
  "color",
  "type",
  ...PRIMARY_TEXT_KEYS,
  ...SECONDARY_TEXT_KEYS,
]);

const BASE_TAB_ROUTES: Record<string, string> = {
  home: "/(auth)/(tabs)/(home)",
  foods: "/(auth)/(tabs)/(foods)",
  transformation: "/(auth)/(tabs)/(transformation)",
  achievements: "/(auth)/(tabs)/(achievements)",
  profile: "/(auth)/(tabs)/(profile)",
};

const ADDITIONAL_SCREEN_ROUTES: Record<string, string> = {
  addons_store: "/addonsStore",
  addonsstore: "/addonsStore",
  store: "/addonsStore",
  customization: "/customization",
  add_meal: "/(auth)/(tabs)/(home)/addMeal",
  addmeal: "/(auth)/(tabs)/(home)/addMeal",
  add_water: "/(auth)/(tabs)/(home)/addWater",
  addwater: "/(auth)/(tabs)/(home)/addWater",
  meal_history: "/(auth)/(tabs)/(home)/mealHistory",
  mealhistory: "/(auth)/(tabs)/(home)/mealHistory",
  day_summary: "/(auth)/(tabs)/(home)/daySummary",
  daysummary: "/(auth)/(tabs)/(home)/daySummary",
  measurement: "/(auth)/(tabs)/(home)/measurement",
  micronutrients: "/(auth)/(tabs)/(home)/micronutrients",
  ai_recommendation: "/(auth)/(tabs)/(home)/aiRecommendation",
  airecommendation: "/(auth)/(tabs)/(home)/aiRecommendation",
  language: "/(auth)/(tabs)/(profile)/language",
  personal_details: "/(auth)/(tabs)/(profile)/personalDetails",
  personaldetails: "/(auth)/(tabs)/(profile)/personalDetails",
  nutrition_system: "/(auth)/(tabs)/(profile)/nutritionSystem",
  nutritionsystem: "/(auth)/(tabs)/(profile)/nutritionSystem",
  weight: "/(auth)/(tabs)/(profile)/weight",
  update: "/(auth)/(tabs)/(profile)/update",
  camera: "/camera",
  photo_upload: "/photoUpload",
  photoupload: "/photoUpload",
};

const sanitizeAddonKey = (addonId: string): string =>
  addonId.replace(/[^A-Za-z0-9_-]/g, "_");

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isScalarValue = (value: unknown): value is string | number | boolean =>
  typeof value === "string" ||
  (typeof value === "number" && Number.isFinite(value)) ||
  typeof value === "boolean";

const normalizeScreenAlias = (screen: string): string => {
  const trimmed = screen.trim().toLowerCase();
  if (trimmed === "achivements") return "achievements";
  return trimmed;
};

export const resolveAddonRenderKind = (
  widget: Pick<InstalledStandaloneWidget, "renderKind" | "type">,
): AddonRenderKind => {
  if (
    widget.renderKind === "action_button" ||
    widget.renderKind === "static_widget" ||
    widget.renderKind === "dynamic_widget" ||
    widget.renderKind === "interactive_screen"
  ) {
    return widget.renderKind;
  }
  const normalizedType =
    typeof widget.type === "string" ? widget.type.trim().toLowerCase() : "";
  return RENDER_KIND_BY_TYPE[normalizedType] ?? "static_widget";
};

export const isSafeExternalUrl = (url: unknown): url is string => {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};

export const extractVaultDataSourceNames = (dataSources: unknown): string[] => {
  if (!Array.isArray(dataSources)) return [];
  return dataSources.filter(
    (entry): entry is string =>
      typeof entry === "string" && entry.trim().length > 0,
  );
};

export const sanitizeDataSourceObject = (
  value: Record<string, unknown>,
): AddonDataSourceObject => {
  const result: AddonDataSourceObject = {};
  if (typeof value.endpoint === "string") {
    result.endpoint = value.endpoint;
  }
  if (
    typeof value.refreshIntervalMinutes === "number" &&
    Number.isFinite(value.refreshIntervalMinutes) &&
    value.refreshIntervalMinutes > 0
  ) {
    result.refreshIntervalMinutes = value.refreshIntervalMinutes;
  }
  if (isPlainRecord(value.queryParams)) {
    result.queryParams = { ...value.queryParams };
  }
  if (typeof value.method === "string") {
    result.method = value.method;
  }
  if (typeof value.dataPath === "string") {
    result.dataPath = value.dataPath;
  }
  if (typeof value.unitsPath === "string") {
    result.unitsPath = value.unitsPath;
  }
  return result;
};

const clampRefreshInterval = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_REFRESH_INTERVAL_MINUTES;
  }
  return Math.min(
    MAX_REFRESH_INTERVAL_MINUTES,
    Math.max(MIN_REFRESH_INTERVAL_MINUTES, value),
  );
};

const collectScalarParams = (
  source: unknown,
): Record<string, string | number | boolean> => {
  if (!isPlainRecord(source)) return {};
  const result: Record<string, string | number | boolean> = {};
  Object.entries(source).forEach(([key, value]) => {
    if (UNSAFE_KEYS.has(key)) return;
    if (isScalarValue(value)) {
      result[key] = value;
    } else if (Array.isArray(value) && value.every(isScalarValue)) {
      result[key] = value.map(String).join(",");
    }
  });
  return result;
};

export const resolveAddonEndpointConfig = (
  widget: Pick<InstalledStandaloneWidget, "dataSources" | "config">,
): AddonEndpointConfig | undefined => {
  const config = isPlainRecord(widget.config) ? widget.config : {};
  const dataSourceObj = isPlainRecord(widget.dataSources)
    ? widget.dataSources
    : undefined;

  const rawEndpoint =
    dataSourceObj?.endpoint ??
    config.endpoint ??
    config.apiUrl ??
    config.api_url ??
    config.url;

  if (!isSafeExternalUrl(rawEndpoint)) {
    return undefined;
  }

  const queryParams = {
    ...collectScalarParams(dataSourceObj?.queryParams),
    ...collectScalarParams(config.queryParams ?? config.query_params),
  };

  const refreshIntervalMinutes = clampRefreshInterval(
    dataSourceObj?.refreshIntervalMinutes ??
      config.refreshIntervalMinutes ??
      config.refresh_interval_minutes,
  );

  const dataPath =
    typeof dataSourceObj?.dataPath === "string"
      ? dataSourceObj.dataPath
      : typeof config.dataPath === "string"
        ? config.dataPath
        : undefined;

  const unitsPath =
    typeof dataSourceObj?.unitsPath === "string"
      ? dataSourceObj.unitsPath
      : typeof config.unitsPath === "string"
        ? config.unitsPath
        : undefined;

  return {
    endpoint: rawEndpoint.trim(),
    queryParams,
    refreshIntervalMinutes,
    ...(dataPath ? { dataPath } : {}),
    ...(unitsPath ? { unitsPath } : {}),
  };
};

export const buildAddonEndpointUrl = (
  endpointConfig: AddonEndpointConfig,
): string => {
  const url = new URL(endpointConfig.endpoint);
  Object.entries(endpointConfig.queryParams).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });
  return url.toString();
};

export const isAddonCacheFresh = (
  fetchedAt: number | undefined,
  refreshIntervalMinutes: number,
  now: number = Date.now(),
): boolean => {
  if (typeof fetchedAt !== "number" || !Number.isFinite(fetchedAt)) {
    return false;
  }
  const ttlMs = clampRefreshInterval(refreshIntervalMinutes) * 60 * 1000;
  return now - fetchedAt >= 0 && now - fetchedAt < ttlMs;
};

const getByDotPath = (
  root: unknown,
  path: string | undefined,
): unknown => {
  if (!path || !isPlainRecord(root)) return undefined;
  const parts = path.split(".").filter(Boolean);
  let current: unknown = root;
  for (const part of parts) {
    if (UNSAFE_KEYS.has(part) || !isPlainRecord(current)) return undefined;
    current = current[part];
  }
  return current;
};

const toCamelCase = (input: string): string =>
  input.replace(/[_-]+([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());

const humanizeKey = (key: string): string => {
  const cleaned = key
    .replace(/_\d+[a-z]{0,2}$/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!cleaned) return key;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

const getLabelCandidates = (key: string): string[] => {
  const stripped = key.replace(/_\d+[a-z]{0,2}$/i, "");
  const parts = stripped.split("_").filter(Boolean);
  const candidates = new Set<string>([
    key,
    toCamelCase(key),
    stripped,
    toCamelCase(stripped),
  ]);
  if (parts.length > 1) {
    candidates.add(parts[parts.length - 1]);
  }
  return [...candidates].filter(Boolean);
};

const formatMetricValue = (value: unknown): string | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (Number.isInteger(value)) return String(value);
    const rounded = Math.round(value * 10) / 10;
    return String(rounded);
  }
  if (typeof value === "boolean") {
    return value ? "1" : "0";
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
};

const formatMetricUnit = (unit: unknown): string | undefined => {
  if (typeof unit !== "string") return undefined;
  const trimmed = unit.trim();
  if (!trimmed || trimmed.toLowerCase() === "iso8601") return undefined;
  return trimmed;
};

const pickPayloadContainer = (
  payload: Record<string, unknown>,
  explicitDataPath?: string,
  explicitUnitsPath?: string,
): {
  data: Record<string, unknown>;
  units: Record<string, unknown>;
  timestamp?: string;
} => {
  if (explicitDataPath) {
    const explicitData = getByDotPath(payload, explicitDataPath);
    const explicitUnits = getByDotPath(payload, explicitUnitsPath);
    if (isPlainRecord(explicitData)) {
      const ts =
        typeof explicitData.time === "string"
          ? explicitData.time
          : typeof explicitData.timestamp === "string"
            ? explicitData.timestamp
            : typeof explicitData.updated_at === "string"
              ? explicitData.updated_at
              : undefined;
      return {
        data: explicitData,
        units: isPlainRecord(explicitUnits) ? explicitUnits : {},
        timestamp: ts,
      };
    }
  }

  for (const key of ["current", "data", "result", "metrics", "values"]) {
    const candidate = payload[key];
    if (isPlainRecord(candidate)) {
      const companionUnits =
        getByDotPath(payload, explicitUnitsPath) ??
        payload[`${key}_units`] ??
        payload.units;
      const ts =
        typeof candidate.time === "string"
          ? candidate.time
          : typeof candidate.timestamp === "string"
            ? candidate.timestamp
            : typeof candidate.updated_at === "string"
              ? candidate.updated_at
              : typeof payload.time === "string"
                ? payload.time
                : undefined;
      return {
        data: candidate,
        units: isPlainRecord(companionUnits) ? companionUnits : {},
        timestamp: ts,
      };
    }
  }

  const companionUnits =
    getByDotPath(payload, explicitUnitsPath) ?? payload.units;
  const ts =
    typeof payload.time === "string"
      ? payload.time
      : typeof payload.timestamp === "string"
        ? payload.timestamp
        : typeof payload.updated_at === "string"
          ? payload.updated_at
          : undefined;
  return {
    data: payload,
    units: isPlainRecord(companionUnits) ? companionUnits : {},
    timestamp: ts,
  };
};

interface DisplayFieldSpec {
  key: string;
  labelKey?: string;
  unit?: string;
}

const parseDisplayFields = (
  config: Record<string, unknown>,
): DisplayFieldSpec[] | undefined => {
  const raw = config.displayFields ?? config.display_fields;
  if (!Array.isArray(raw)) return undefined;
  const specs: DisplayFieldSpec[] = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      specs.push({ key: item.trim() });
    } else if (isPlainRecord(item) && typeof item.key === "string" && item.key.trim()) {
      specs.push({
        key: item.key.trim(),
        ...(typeof item.labelKey === "string" ? { labelKey: item.labelKey } : {}),
        ...(typeof item.unit === "string" ? { unit: item.unit } : {}),
      });
    }
  }
  return specs.length > 0 ? specs : undefined;
};

const resolveMetricLabel = (
  key: string,
  translateAddon: AddonTranslatorLike["t"],
  labelKey?: string,
): string => {
  if (labelKey) {
    const explicit = translateAddon(labelKey, { defaultValue: "" });
    if (explicit) return explicit;
  }
  for (const candidate of getLabelCandidates(key)) {
    const translated = translateAddon(candidate, { defaultValue: "" });
    if (translated) return translated;
  }
  return humanizeKey(key);
};

export const extractAddonResponseMetrics = (
  payload: unknown,
  translateAddon: AddonTranslatorLike["t"],
  config: Record<string, unknown> = {},
  options?: { dataPath?: string; unitsPath?: string; maxMetrics?: number },
): {
  metrics: AddonMetricItem[];
  rawValues: Record<string, string | number | boolean>;
  timestamp?: string;
} => {
  if (!isPlainRecord(payload)) {
    return { metrics: [], rawValues: {} };
  }

  const { data, units, timestamp } = pickPayloadContainer(
    payload,
    options?.dataPath,
    options?.unitsPath,
  );
  const rawValues: Record<string, string | number | boolean> = {};
  Object.entries(data).forEach(([key, value]) => {
    if (!UNSAFE_KEYS.has(key) && isScalarValue(value)) {
      rawValues[key] = value;
    }
  });

  const maxMetrics = options?.maxMetrics ?? 8;
  const displayFields = parseDisplayFields(config);
  const metrics: AddonMetricItem[] = [];

  if (displayFields) {
    for (const spec of displayFields) {
      if (metrics.length >= maxMetrics) break;
      const value = formatMetricValue(data[spec.key]);
      if (value === undefined) continue;
      const unit = formatMetricUnit(spec.unit ?? units[spec.key]);
      metrics.push({
        key: spec.key,
        label: resolveMetricLabel(spec.key, translateAddon, spec.labelKey),
        value,
        ...(unit ? { unit } : {}),
      });
    }
  } else {
    for (const [key, rawVal] of Object.entries(data)) {
      if (metrics.length >= maxMetrics) break;
      if (UNSAFE_KEYS.has(key) || RESPONSE_META_KEYS.has(key)) continue;
      const value = formatMetricValue(rawVal);
      if (value === undefined) continue;
      const unit = formatMetricUnit(units[key]);
      metrics.push({
        key,
        label: resolveMetricLabel(key, translateAddon),
        value,
        ...(unit ? { unit } : {}),
      });
    }
  }

  return {
    metrics,
    rawValues,
    ...(timestamp ? { timestamp } : {}),
  };
};

export const stripAddonTranslationPrefix = (
  key: string,
  addonId: string,
): string => {
  const sanitizedKey = sanitizeAddonKey(addonId);
  for (const prefix of [`${sanitizedKey}.`, `${addonId}.`]) {
    if (key.startsWith(prefix)) {
      return key.slice(prefix.length);
    }
  }
  return key;
};

const firstNonEmptyString = (
  record: Record<string, unknown>,
  keys: readonly string[],
): string | undefined => {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
};

const toAddonCollectionItem = (
  raw: Record<string, unknown>,
  index: number,
  addonId: string,
): AddonCollectionItem => {
  const rawId = raw.id;
  const id =
    typeof rawId === "string" || typeof rawId === "number"
      ? String(rawId)
      : String(index);
  const rawTranslationKey =
    typeof raw.translationKey === "string"
      ? raw.translationKey
      : typeof raw.translation_key === "string"
        ? raw.translation_key
        : undefined;
  const translationKey = rawTranslationKey
    ? stripAddonTranslationPrefix(rawTranslationKey, addonId)
    : undefined;
  const primaryText = firstNonEmptyString(raw, PRIMARY_TEXT_KEYS);
  const secondaryText = firstNonEmptyString(raw, SECONDARY_TEXT_KEYS);
  const extraFields: Record<string, string> = {};

  Object.entries(raw).forEach(([fieldKey, fieldValue]) => {
    if (
      UNSAFE_KEYS.has(fieldKey) ||
      SKIPPED_COLLECTION_SCALAR_KEYS.has(fieldKey)
    ) {
      return;
    }
    const formatted = formatMetricValue(fieldValue);
    if (formatted !== undefined) extraFields[fieldKey] = formatted;
  });

  return {
    id,
    ...(translationKey ? { translationKey } : {}),
    ...(primaryText ? { primaryText } : {}),
    ...(secondaryText ? { secondaryText } : {}),
    extraFields,
    raw,
  };
};

export const extractAddonCollection = (
  config: Record<string, unknown>,
  addonId: string,
): AddonCollection | undefined => {
  for (const [collectionKey, candidate] of Object.entries(config)) {
    if (UNSAFE_KEYS.has(collectionKey)) continue;
    if (!Array.isArray(candidate) || candidate.length === 0) continue;
    if (!candidate.every(isPlainRecord)) continue;

    const items = candidate.map((raw, index) =>
      toAddonCollectionItem(raw, index, addonId),
    );

    return { collectionKey, items };
  }
  return undefined;
};

const extractDisplayFromObject = (value: unknown): AddonDisplayText | undefined => {
  if (typeof value === "string" && value.trim().length > 0) {
    return { primary: value.trim() };
  }
  if (!isPlainRecord(value)) return undefined;
  const primary = firstNonEmptyString(value, PRIMARY_TEXT_KEYS);
  const secondary = firstNonEmptyString(value, SECONDARY_TEXT_KEYS);
  if (!primary && !secondary) return undefined;
  return {
    ...(primary ? { primary } : {}),
    ...(secondary ? { secondary } : {}),
  };
};

export const resolveCollectionItemDisplay = (
  collectionKey: string,
  item: AddonCollectionItem,
  translator: AddonTranslatorLike,
): AddonDisplayText => {
  const keyCandidates = [
    item.translationKey,
    `${collectionKey}.${item.id}`,
    `${collectionKey}.${item.id}.text`,
  ].filter((candidate): candidate is string => Boolean(candidate));

  if (translator.getRaw) {
    for (const candidate of keyCandidates) {
      const extracted = extractDisplayFromObject(translator.getRaw(candidate));
      if (extracted?.primary) {
        return {
          primary: extracted.primary,
          secondary: extracted.secondary ?? item.secondaryText,
        };
      }
    }
  }

  for (const candidate of keyCandidates) {
    const direct = translator.t(candidate, { defaultValue: "" });
    if (direct && direct !== "[object Object]") {
      const secondary =
        SECONDARY_TEXT_KEYS.map((secKey) =>
          translator.t(`${candidate}.${secKey}`, { defaultValue: "" }),
        ).find((val) => val && val !== "[object Object]") ??
        item.secondaryText;
      return {
        primary: direct,
        ...(secondary ? { secondary } : {}),
      };
    }
    const nestedPrimary = PRIMARY_TEXT_KEYS.map((pKey) =>
      translator.t(`${candidate}.${pKey}`, { defaultValue: "" }),
    ).find((val) => val && val !== "[object Object]");
    if (nestedPrimary) {
      const nestedSecondary =
        SECONDARY_TEXT_KEYS.map((secKey) =>
          translator.t(`${candidate}.${secKey}`, { defaultValue: "" }),
        ).find((val) => val && val !== "[object Object]") ??
        item.secondaryText;
      return {
        primary: nestedPrimary,
        ...(nestedSecondary ? { secondary: nestedSecondary } : {}),
      };
    }
  }

  return {
    ...(item.primaryText ? { primary: item.primaryText } : {}),
    ...(item.secondaryText ? { secondary: item.secondaryText } : {}),
  };
};

export const getDailyCollectionIndex = (
  length: number,
  date: Date = new Date(),
): number => {
  if (length <= 0) return 0;
  const dayNumber = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) /
      (24 * 60 * 60 * 1000),
  );
  return ((dayNumber % length) + length) % length;
};

export const resolveAddonCollectionCount = (
  config: Record<string, unknown>,
): number | undefined => {
  if (typeof config.count === "number" && Number.isFinite(config.count)) {
    return config.count;
  }
  for (const [key, value] of Object.entries(config)) {
    if (UNSAFE_KEYS.has(key)) continue;
    if (Array.isArray(value) && value.length > 0) {
      return value.length;
    }
  }
  return undefined;
};

const resolveAddonTemplateValue = (
  token: string,
  config: Record<string, unknown>,
  widget: Record<string, unknown>,
  extraValues: Record<string, string | number | boolean>,
  count: string | number | boolean | undefined,
): string | undefined => {
  if (UNSAFE_KEYS.has(token)) return undefined;
  if (token === "count" && count !== undefined) return String(count);

  const fromExtra = extraValues[token];
  if (fromExtra !== undefined) return String(fromExtra);
  const fromConfig = token.includes(".")
    ? getByDotPath(config, token)
    : config[token];
  if (isScalarValue(fromConfig)) return String(fromConfig);
  const fromWidget = widget[token];
  return isScalarValue(fromWidget) ? String(fromWidget) : undefined;
};

export const interpolateAddonTemplate = (
  template: string,
  widget: Pick<InstalledStandaloneWidget, "config"> & Record<string, unknown>,
  extraValues: Record<string, string | number | boolean> = {},
): string => {
  if (!template || !template.includes("{{")) return template;
  const config = isPlainRecord(widget.config) ? widget.config : {};
  const count =
    extraValues.count !== undefined
      ? extraValues.count
      : resolveAddonCollectionCount(config);

  return template
    .replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, token: string) => {
      return (
        resolveAddonTemplateValue(token, config, widget, extraValues, count) ??
        (UNSAFE_KEYS.has(token) ? match : "")
      );
    })
    .replace(/\s{2,}/g, " ")
    .trim();
};

export const extractAddonScalarConfigEntries = (
  config: Record<string, unknown>,
  translateAddon: AddonTranslatorLike["t"],
): AddonMetricItem[] => {
  const entries: AddonMetricItem[] = [];
  for (const [key, rawValue] of Object.entries(config)) {
    if (UNSAFE_KEYS.has(key) || TECHNICAL_CONFIG_KEYS.has(key)) continue;
    const value = formatMetricValue(rawValue);
    if (value === undefined) continue;
    entries.push({
      key,
      label: resolveMetricLabel(key, translateAddon),
      value,
    });
  }
  return entries;
};

export const resolveAddonActionRoute = (
  screen: string | undefined,
): string | undefined => {
  if (typeof screen !== "string" || !screen.trim()) return undefined;
  const normalized = normalizeScreenAlias(screen);
  return BASE_TAB_ROUTES[normalized] ?? ADDITIONAL_SCREEN_ROUTES[normalized];
};

export const resolveAddonActionLabel = (
  action: AddonAction,
  translateAddon: AddonTranslatorLike["t"],
  t: (key: string, options?: Record<string, unknown>) => string,
): string => {
  if (action.labelKey) {
    const addonLabel = translateAddon(action.labelKey, { defaultValue: "" });
    if (addonLabel) return addonLabel;
    const appLabel = t(action.labelKey, { defaultValue: "" });
    if (appLabel) return appLabel;
  }
  if (typeof action.label === "string" && action.label.trim().length > 0) {
    return action.label.trim();
  }
  if (action.type === "open_store") {
    return t("addonsStore.title");
  }
  if (action.type === "refresh") {
    return t("customization.addonRuntime.refresh");
  }
  if (action.type === "open_url") {
    return t("customization.addonRuntime.openLink");
  }
  if (action.screen) {
    const normalized = normalizeScreenAlias(action.screen);
    const localizedScreen = t(`customization.screenNames.${normalized}`, {
      defaultValue: "",
    });
    if (localizedScreen) return localizedScreen;
    return humanizeKey(action.screen);
  }
  return t("customization.openScreen");
};
