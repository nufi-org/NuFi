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

type AddonScalarValue = string | number | boolean;

export interface AddonEndpointConfig {
  endpoint: string;
  queryParams: Record<string, AddonScalarValue>;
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

const isScalarValue = (value: unknown): value is AddonScalarValue =>
  typeof value === "string" ||
  (typeof value === "number" && Number.isFinite(value)) ||
  typeof value === "boolean";

const firstStringValue = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    if (typeof value === "string") return value;
  }
  return undefined;
};

const isPositiveFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const VALID_RENDER_KINDS = new Set<AddonRenderKind>([
  "action_button",
  "static_widget",
  "dynamic_widget",
  "interactive_screen",
]);

const normalizeScreenAlias = (screen: string): string => {
  const trimmed = screen.trim().toLowerCase();
  if (trimmed === "achivements") return "achievements";
  return trimmed;
};

export const resolveAddonRenderKind = (
  widget: Pick<InstalledStandaloneWidget, "renderKind" | "type">,
): AddonRenderKind => {
  if (widget.renderKind && VALID_RENDER_KINDS.has(widget.renderKind)) {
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
  if (isPositiveFiniteNumber(value.refreshIntervalMinutes)) {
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
  if (!isPositiveFiniteNumber(value)) {
    return DEFAULT_REFRESH_INTERVAL_MINUTES;
  }
  return Math.min(
    MAX_REFRESH_INTERVAL_MINUTES,
    Math.max(MIN_REFRESH_INTERVAL_MINUTES, value),
  );
};

const collectScalarParams = (source: unknown): Record<string, AddonScalarValue> => {
  if (!isPlainRecord(source)) return {};
  const result: Record<string, AddonScalarValue> = {};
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

const resolveWidgetEndpointSources = (
  widget: Pick<InstalledStandaloneWidget, "dataSources" | "config">,
) => ({
  config: isPlainRecord(widget.config) ? widget.config : {},
  dataSourceObj: isPlainRecord(widget.dataSources)
    ? widget.dataSources
    : undefined,
});

const pickRawAddonEndpoint = (
  dataSourceObj: Record<string, unknown> | undefined,
  config: Record<string, unknown>,
): unknown =>
  dataSourceObj?.endpoint ??
  config.endpoint ??
  config.apiUrl ??
  config.api_url ??
  config.url;

export const resolveAddonEndpointConfig = (
  widget: Pick<InstalledStandaloneWidget, "dataSources" | "config">,
): AddonEndpointConfig | undefined => {
  const { config, dataSourceObj } = resolveWidgetEndpointSources(widget);
  const rawEndpoint = pickRawAddonEndpoint(dataSourceObj, config);
  if (!isSafeExternalUrl(rawEndpoint)) {
    return undefined;
  }
  return buildAddonEndpointConfig(rawEndpoint, config, dataSourceObj);
};

const resolveEndpointQueryParams = ({
  config,
  dataSourceObj,
}: {
  config: Record<string, unknown>;
  dataSourceObj: Record<string, unknown> | undefined;
}) => ({
  ...collectScalarParams(dataSourceObj?.queryParams),
  ...collectScalarParams(config.queryParams ?? config.query_params),
});

const resolveEndpointRefreshInterval = ({
  config,
  dataSourceObj,
}: {
  config: Record<string, unknown>;
  dataSourceObj: Record<string, unknown> | undefined;
}) =>
  clampRefreshInterval(
    dataSourceObj?.refreshIntervalMinutes ??
      config.refreshIntervalMinutes ??
      config.refresh_interval_minutes,
  );

const resolveEndpointStringPath = ({
  config,
  dataSourceObj,
  key,
}: {
  config: Record<string, unknown>;
  dataSourceObj: Record<string, unknown> | undefined;
  key: "dataPath" | "unitsPath";
}) => firstStringValue(dataSourceObj?.[key], config[key]);

const buildAddonEndpointConfig = (
  rawEndpoint: string,
  config: Record<string, unknown>,
  dataSourceObj: Record<string, unknown> | undefined,
): AddonEndpointConfig => {
  const queryParams = resolveEndpointQueryParams({ config, dataSourceObj });
  const refreshIntervalMinutes = resolveEndpointRefreshInterval({
    config,
    dataSourceObj,
  });
  const dataPath = resolveEndpointStringPath({
    config,
    dataSourceObj,
    key: "dataPath",
  });
  const unitsPath = resolveEndpointStringPath({
    config,
    dataSourceObj,
    key: "unitsPath",
  });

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
  input.replace(/([-_]+)([A-Za-z0-9])?/g, (_match, separators, next) =>
    next ? String(next).toUpperCase() : separators,
  );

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
    const lastPart = parts.at(-1);
    if (lastPart) candidates.add(lastPart);
  }
  return [...candidates].filter(Boolean);
};

const formatNumericMetricValue = (value: number): string => {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
};

const formatStringMetricValue = (value: string): string | undefined => {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const formatMetricValue = (value: unknown): string | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return formatNumericMetricValue(value);
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "string") return formatStringMetricValue(value);
  return undefined;
};

const formatMetricUnit = (unit: unknown): string | undefined => {
  if (typeof unit !== "string") return undefined;
  const trimmed = unit.trim();
  if (!trimmed || trimmed.toLowerCase() === "iso8601") return undefined;
  return trimmed;
};

interface PayloadContainerInput {
  data: Record<string, unknown>;
  units: unknown;
  timestampSource: Record<string, unknown>;
  fallbackTimestamp?: string;
}

const firstStringField = (
  record: Record<string, unknown>,
  keys: readonly string[],
): string | undefined => {
  for (const key of keys) {
    if (typeof record[key] === "string") return record[key];
  }
  return undefined;
};

const createPayloadContainer = ({
  data,
  units,
  timestampSource,
  fallbackTimestamp,
}: PayloadContainerInput): {
  data: Record<string, unknown>;
  units: Record<string, unknown>;
  timestamp?: string;
} => ({
  data,
  units: isPlainRecord(units) ? units : {},
  timestamp:
    firstStringField(timestampSource, ["time", "timestamp", "updated_at"]) ??
    fallbackTimestamp,
});

const pickExplicitPayloadContainer = (
  payload: Record<string, unknown>,
  dataPath: string | undefined,
  unitsPath: string | undefined,
) => {
  if (!dataPath) return undefined;
  const data = getByDotPath(payload, dataPath);
  if (!isPlainRecord(data)) return undefined;
  return createPayloadContainer({
    data,
    units: getByDotPath(payload, unitsPath),
    timestampSource: data,
  });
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
  const explicit = pickExplicitPayloadContainer(
    payload,
    explicitDataPath,
    explicitUnitsPath,
  );
  if (explicit) return explicit;

  for (const key of ["current", "data", "result", "metrics", "values"]) {
    const candidate = payload[key];
    if (!isPlainRecord(candidate)) continue;
    const companionUnits =
      getByDotPath(payload, explicitUnitsPath) ??
      payload[`${key}_units`] ??
      payload.units;
    return createPayloadContainer({
      data: candidate,
      units: companionUnits,
      timestampSource: candidate,
      fallbackTimestamp: firstStringField(payload, ["time"]),
    });
  }

  const companionUnits =
    getByDotPath(payload, explicitUnitsPath) ?? payload.units;
  return createPayloadContainer({
    data: payload,
    units: companionUnits,
    timestampSource: payload,
  });
};

interface DisplayFieldSpec {
  key: string;
  labelKey?: string;
  unit?: string;
}

const parseStringDisplayFieldSpec = (item: string): DisplayFieldSpec | undefined => {
  const key = item.trim();
  return key ? { key } : undefined;
};

const parseRecordDisplayFieldSpec = (
  item: Record<string, unknown>,
): DisplayFieldSpec | undefined => {
  const key = firstStringValue(item.key)?.trim();
  if (!key) return undefined;
  return {
    key,
    ...(typeof item.labelKey === "string" ? { labelKey: item.labelKey } : {}),
    ...(typeof item.unit === "string" ? { unit: item.unit } : {}),
  };
};

const parseDisplayFieldSpec = (item: unknown): DisplayFieldSpec | undefined => {
  if (typeof item === "string") return parseStringDisplayFieldSpec(item);
  if (!isPlainRecord(item)) return undefined;
  return parseRecordDisplayFieldSpec(item);
};

const parseDisplayFields = (
  config: Record<string, unknown>,
): DisplayFieldSpec[] | undefined => {
  const raw = config.displayFields ?? config.display_fields;
  if (!Array.isArray(raw)) return undefined;
  const specs = raw
    .map(parseDisplayFieldSpec)
    .filter((spec): spec is DisplayFieldSpec => Boolean(spec));
  return specs.length > 0 ? specs : undefined;
};

const findTranslatedMetricLabel = (
  key: string,
  translateAddon: AddonTranslatorLike["t"],
): string | undefined => {
  for (const candidate of getLabelCandidates(key)) {
    const translated = translateAddon(candidate, { defaultValue: "" });
    if (translated) return translated;
  }
  return undefined;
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
  return (
    findTranslatedMetricLabel(key, translateAddon) ?? humanizeKey(key)
  );
};

const createAddonMetricItem = ({
  key,
  label,
  value,
  unit,
}: {
  key: string;
  label: string;
  value: string;
  unit?: string;
}): AddonMetricItem => ({
  key,
  label,
  value,
  ...(unit ? { unit } : {}),
});

const collectAddonRawValues = (
  data: Record<string, unknown>,
): Record<string, AddonScalarValue> => {
  const rawValues: Record<string, AddonScalarValue> = {};
  Object.entries(data).forEach(([key, value]) => {
    if (!UNSAFE_KEYS.has(key) && isScalarValue(value)) {
      rawValues[key] = value;
    }
  });
  return rawValues;
};

const buildDisplayFieldMetrics = ({
  data,
  units,
  translateAddon,
  displayFields,
  maxMetrics,
}: {
  data: Record<string, unknown>;
  units: Record<string, unknown>;
  translateAddon: AddonTranslatorLike["t"];
  displayFields: DisplayFieldSpec[];
  maxMetrics: number;
}): AddonMetricItem[] => {
  const metrics: AddonMetricItem[] = [];
  for (const spec of displayFields) {
    if (metrics.length >= maxMetrics) break;
    const value = formatMetricValue(data[spec.key]);
    if (value === undefined) continue;
    const unit = formatMetricUnit(spec.unit ?? units[spec.key]);
    metrics.push(
      createAddonMetricItem({
        key: spec.key,
        label: resolveMetricLabel(spec.key, translateAddon, spec.labelKey),
        value,
        unit,
      }),
    );
  }
  return metrics;
};

const isSkippedAutoMetricKey = (key: string): boolean =>
  UNSAFE_KEYS.has(key) || RESPONSE_META_KEYS.has(key);

const buildAutoDetectedMetrics = ({
  data,
  units,
  translateAddon,
  maxMetrics,
}: {
  data: Record<string, unknown>;
  units: Record<string, unknown>;
  translateAddon: AddonTranslatorLike["t"];
  maxMetrics: number;
}): AddonMetricItem[] => {
  const metrics: AddonMetricItem[] = [];
  for (const [key, rawVal] of Object.entries(data)) {
    if (metrics.length >= maxMetrics) break;
    if (isSkippedAutoMetricKey(key)) continue;
    const value = formatMetricValue(rawVal);
    if (value === undefined) continue;
    const unit = formatMetricUnit(units[key]);
    metrics.push(
      createAddonMetricItem({
        key,
        label: resolveMetricLabel(key, translateAddon),
        value,
        unit,
      }),
    );
  }
  return metrics;
};

export const extractAddonResponseMetrics = (
  payload: unknown,
  translateAddon: AddonTranslatorLike["t"],
  config: Record<string, unknown> = {},
  options?: { dataPath?: string; unitsPath?: string; maxMetrics?: number },
): {
  metrics: AddonMetricItem[];
  rawValues: Record<string, AddonScalarValue>;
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
  const rawValues = collectAddonRawValues(data);
  const maxMetrics = options?.maxMetrics ?? 8;
  const displayFields = parseDisplayFields(config);
  const metrics = displayFields
    ? buildDisplayFieldMetrics({
        data,
        units,
        translateAddon,
        displayFields,
        maxMetrics,
      })
    : buildAutoDetectedMetrics({
        data,
        units,
        translateAddon,
        maxMetrics,
      });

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

const getCollectionItemId = (
  raw: Record<string, unknown>,
  index: number,
): string => {
  const rawId = raw.id;
  return typeof rawId === "string" || typeof rawId === "number"
    ? String(rawId)
    : String(index);
};

const getCollectionTranslationKey = (
  raw: Record<string, unknown>,
  addonId: string,
): string | undefined => {
  const key = firstStringValue(raw.translationKey, raw.translation_key);
  return key ? stripAddonTranslationPrefix(key, addonId) : undefined;
};

const extractCollectionExtraFields = (
  raw: Record<string, unknown>,
): Record<string, string> => {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (UNSAFE_KEYS.has(key) || SKIPPED_COLLECTION_SCALAR_KEYS.has(key)) {
      continue;
    }
    const formatted = formatMetricValue(value);
    if (formatted !== undefined) fields[key] = formatted;
  }
  return fields;
};

const toAddonCollectionItem = (
  raw: Record<string, unknown>,
  index: number,
  addonId: string,
): AddonCollectionItem => {
  const id = getCollectionItemId(raw, index);
  const translationKey = getCollectionTranslationKey(raw, addonId);
  const primaryText = firstNonEmptyString(raw, PRIMARY_TEXT_KEYS);
  const secondaryText = firstNonEmptyString(raw, SECONDARY_TEXT_KEYS);

  return {
    id,
    ...(translationKey ? { translationKey } : {}),
    ...(primaryText ? { primaryText } : {}),
    ...(secondaryText ? { secondaryText } : {}),
    extraFields: extractCollectionExtraFields(raw),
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

const buildCollectionTranslationCandidates = (
  collectionKey: string,
  item: AddonCollectionItem,
): string[] =>
  [
    item.translationKey,
    `${collectionKey}.${item.id}`,
    `${collectionKey}.${item.id}.text`,
  ].filter((candidate): candidate is string => Boolean(candidate));

const isUsableTranslation = (value: string | undefined): value is string =>
  Boolean(value && value !== "[object Object]");

const findTranslatedField = (
  candidate: string,
  fields: readonly string[],
  translator: AddonTranslatorLike,
): string | undefined =>
  fields
    .map((field) =>
      translator.t(`${candidate}.${field}`, { defaultValue: "" }),
    )
    .find(isUsableTranslation);

const resolveRawCollectionTranslation = (
  candidates: readonly string[],
  item: AddonCollectionItem,
  translator: AddonTranslatorLike,
): AddonDisplayText | undefined => {
  if (!translator.getRaw) return undefined;
  for (const candidate of candidates) {
    const extracted = extractDisplayFromObject(translator.getRaw(candidate));
    if (extracted?.primary) {
      return {
        primary: extracted.primary,
        secondary: extracted.secondary ?? item.secondaryText,
      };
    }
  }
  return undefined;
};

const resolveDirectCollectionTranslation = (
  candidate: string,
  item: AddonCollectionItem,
  translator: AddonTranslatorLike,
): AddonDisplayText | undefined => {
  const primary = translator.t(candidate, { defaultValue: "" });
  if (!isUsableTranslation(primary)) return undefined;
  const secondary =
    findTranslatedField(candidate, SECONDARY_TEXT_KEYS, translator) ??
    item.secondaryText;
  return {
    primary,
    ...(secondary ? { secondary } : {}),
  };
};

const resolveNestedCollectionTranslation = (
  candidate: string,
  item: AddonCollectionItem,
  translator: AddonTranslatorLike,
): AddonDisplayText | undefined => {
  const primary = findTranslatedField(candidate, PRIMARY_TEXT_KEYS, translator);
  if (!primary) return undefined;
  const secondary =
    findTranslatedField(candidate, SECONDARY_TEXT_KEYS, translator) ??
    item.secondaryText;
  return {
    primary,
    ...(secondary ? { secondary } : {}),
  };
};

export const resolveCollectionItemDisplay = (
  collectionKey: string,
  item: AddonCollectionItem,
  translator: AddonTranslatorLike,
): AddonDisplayText => {
  const candidates = buildCollectionTranslationCandidates(collectionKey, item);
  const rawDisplay = resolveRawCollectionTranslation(
    candidates,
    item,
    translator,
  );
  if (rawDisplay) return rawDisplay;

  for (const candidate of candidates) {
    const directDisplay = resolveDirectCollectionTranslation(
      candidate,
      item,
      translator,
    );
    if (directDisplay) return directDisplay;
    const nestedDisplay = resolveNestedCollectionTranslation(
      candidate,
      item,
      translator,
    );
    if (nestedDisplay) return nestedDisplay;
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

interface AddonTemplateContext {
  config: Record<string, unknown>;
  widget: Record<string, unknown>;
  extraValues: Record<string, AddonScalarValue>;
  count: AddonScalarValue | undefined;
}

const resolveAddonTemplateValue = (
  token: string,
  context: AddonTemplateContext,
): string | undefined => {
  if (UNSAFE_KEYS.has(token)) return undefined;
  if (token === "count" && context.count !== undefined) {
    return String(context.count);
  }

  const fromExtra = context.extraValues[token];
  if (fromExtra !== undefined) return String(fromExtra);
  const fromConfig = token.includes(".")
    ? getByDotPath(context.config, token)
    : context.config[token];
  if (isScalarValue(fromConfig)) return String(fromConfig);
  const fromWidget = context.widget[token];
  return isScalarValue(fromWidget) ? String(fromWidget) : undefined;
};

export const interpolateAddonTemplate = (
  template: string,
  widget: Pick<InstalledStandaloneWidget, "config"> & Record<string, unknown>,
  extraValues: Record<string, AddonScalarValue> = {},
): string => {
  if (!template.includes("{{")) return template;
  const config = isPlainRecord(widget.config) ? widget.config : {};
  const context: AddonTemplateContext = {
    config,
    widget,
    extraValues,
    count: extraValues.count ?? resolveAddonCollectionCount(config),
  };

  return template
    .replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, token: string) => {
      return (
        resolveAddonTemplateValue(token, context) ??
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

const ACTION_TYPE_LABEL_KEYS: Partial<Record<AddonAction["type"], string>> = {
  open_store: "addonsStore.title",
  refresh: "customization.addonRuntime.refresh",
  open_url: "customization.addonRuntime.openLink",
};

const resolveDirectActionLabel = (
  action: AddonAction,
  translateAddon: AddonTranslatorLike["t"],
  t: (key: string, options?: Record<string, unknown>) => string,
): string | undefined => {
  if (action.labelKey) {
    const addonLabel = translateAddon(action.labelKey, { defaultValue: "" });
    if (addonLabel) return addonLabel;
    const appLabel = t(action.labelKey, { defaultValue: "" });
    if (appLabel) return appLabel;
  }
  if (typeof action.label === "string" && action.label.trim().length > 0) {
    return action.label.trim();
  }
  return undefined;
};

const resolveActionScreenLabel = (
  screen: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string => {
  const normalized = normalizeScreenAlias(screen);
  const localizedScreen = t(`customization.screenNames.${normalized}`, {
    defaultValue: "",
  });
  return localizedScreen || humanizeKey(screen);
};

export const resolveAddonActionLabel = (
  action: AddonAction,
  translateAddon: AddonTranslatorLike["t"],
  t: (key: string, options?: Record<string, unknown>) => string,
): string => {
  const directLabel = resolveDirectActionLabel(action, translateAddon, t);
  if (directLabel) return directLabel;
  const typeLabelKey = ACTION_TYPE_LABEL_KEYS[action.type];
  if (typeLabelKey) return t(typeLabelKey);
  if (action.screen) return resolveActionScreenLabel(action.screen, t);
  return t("customization.openScreen");
};
