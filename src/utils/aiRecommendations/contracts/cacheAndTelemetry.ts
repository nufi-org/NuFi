import { TAXONOMY_VERSION } from "@/src/utils/foodTaxonomy";
import type { Food, MealTime } from "@/src/screens/home/types";
import type {
  AdvisorTimeBasis,
  EvaluationScope,
  SurfaceConsumerScope,
  UsdaSourceDataType,
} from "../types";

export { TAXONOMY_VERSION };
export const SCHEMA_VERSION = "2.0.0";
export const RULESET_VERSION = "2026.12.r4";

export const TIMING_AND_PACING_THRESHOLDS = Object.freeze({
  rulesetVersion: RULESET_VERSION,
  activeDayStartHour: 7,
  activeDayEndHour: 23,
  maxValidSpacingHours: 36,
  clusteredGapHours: 1.75,
  longGapHours: 8.0,
  frontLoadedRemainingDayFraction: 0.25,
  frontLoadedConsumedBudgetPct: 70,
  earlyLightRemainingDayFraction: 0.5,
  earlyLightConsumedBudgetPct: 40,
  nearLimitRemainingRatio: 0.15,
  lateLowBudgetConsumedPct: 80,
  lateLowBudgetRemainingRatio: 0.25,
  overBudgetBufferKcal: 150,
  lateMealHeavyKcalFloor: 550,
  lateMealHeavyPctOfTarget: 0.3,
  lateMealHeavyFatGrams: 22,
  eveningHeavyKcalFloor: 700,
  eveningHeavyPctOfTarget: 0.48,
  lateCaffeineHour: 16,
  lateFirstMealTimeHHMM: "11:30",
});

export const ADVISOR_CACHE_TTL_MS = Object.freeze({
  dayPlanVerified: 1000 * 60 * 2,
  partialDayVerified: 1000 * 60 * 2,
  fullDayLive: 1000 * 60 * 5,
  pastDay: 1000 * 60 * 30,
  unverified: 1000 * 60 * 1,
});

export const resolveAdvisorCacheTtlMs = (
  evaluationScope?: EvaluationScope | null,
  timeBindingApplied?: boolean,
  timeBasis?: AdvisorTimeBasis | null,
): number => {
  if (timeBasis === "past_day") return ADVISOR_CACHE_TTL_MS.pastDay;
  if (!timeBindingApplied || timeBasis === "time_unverified") {
    return ADVISOR_CACHE_TTL_MS.unverified;
  }
  if (evaluationScope === "day_plan") return ADVISOR_CACHE_TTL_MS.dayPlanVerified;
  if (evaluationScope === "partial_day") {
    return ADVISOR_CACHE_TTL_MS.partialDayVerified;
  }
  if (evaluationScope === "full_day") return ADVISOR_CACHE_TTL_MS.fullDayLive;
  return ADVISOR_CACHE_TTL_MS.unverified;
};

export interface AdvisorContractVersions {
  schemaVersion: string;
  taxonomyVersion: string;
  rulesetVersion: string;
}

export const ADVISOR_CONTRACT_VERSIONS: Readonly<AdvisorContractVersions> = {
  schemaVersion: SCHEMA_VERSION,
  taxonomyVersion: TAXONOMY_VERSION,
  rulesetVersion: RULESET_VERSION,
};

export const DEPRECATED_ADVISOR_FIELDS = new Set<string>([
  "healthiness-point",
  "lookupStatus",
  "sourceName",
  "groundingStatus",
  "qualityTier",
  "timeOfDayPhase",
  "processedCaloriesPct",
]);

const deprecatedFieldCounters = new Map<string, number>();

export const isDeprecatedAdvisorField = (fieldName: string): boolean =>
  DEPRECATED_ADVISOR_FIELDS.has(fieldName);

export const recordDeprecatedFieldRead = (fieldName: string): void => {
  if (!fieldName) return;
  deprecatedFieldCounters.set(
    fieldName,
    (deprecatedFieldCounters.get(fieldName) ?? 0) + 1,
  );
};

export const getDeprecatedFieldCounters = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [k, v] of deprecatedFieldCounters.entries()) {
    out[k] = v;
  }
  return out;
};

export const resetDeprecatedFieldCounters = (): void => {
  deprecatedFieldCounters.clear();
};

const secondaryShimDiagnostics = new Map<
  string,
  { count: number; reasons: Set<string> }
>();

export const recordSecondaryShimUse = (surface: string, reason: string): void => {
  const key = surface.trim() || "unknown";
  const existing = secondaryShimDiagnostics.get(key);
  if (existing) {
    existing.count += 1;
    if (reason) existing.reasons.add(reason);
    return;
  }
  secondaryShimDiagnostics.set(key, {
    count: 1,
    reasons: new Set(reason ? [reason] : []),
  });
};

export const getSecondaryShimDiagnostics = (): Record<
  string,
  { count: number; reasons: string[] }
> => {
  const out: Record<string, { count: number; reasons: string[] }> = {};
  for (const [k, v] of secondaryShimDiagnostics.entries()) {
    out[k] = {
      count: v.count,
      reasons: Array.from(v.reasons).sort((left, right) => left.localeCompare(right)),
    };
  }
  return out;
};

export const resetSecondaryShimDiagnostics = (): void => {
  secondaryShimDiagnostics.clear();
};

export interface AdvisorCacheEnvelope<T> {
  schemaVersion: string;
  taxonomyVersion: string;
  rulesetVersion: string;
  cacheKey: string;
  serializedAt?: string;
  payload: T;
}

export interface AdvisorCacheKeyInput {
  date: string;
  language?: string;
  stateUpdatedAt?: string | null;
  usageSignalsRevision?: number | string | null;
  evaluationScope?: EvaluationScope | null;
  surfaceScope?: SurfaceConsumerScope | null;
  mealSnapshotHash?: string | null;
  timeBucket?: string | null;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
}

export interface LookupCacheKeyInput {
  name: string;
  categoryId?: number;
  fdcId?: number | null;
  dataType?: UsdaSourceDataType | string | null;
  ingredientsText?: string | null;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
}

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const canonicalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (!isPlainObject(value)) return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort((left, right) => left.localeCompare(right))) {
    const prop = value[key];
    if (prop !== undefined) sorted[key] = canonicalizeValue(prop);
  }
  return sorted;
};

export const canonicalStableStringify = (value: unknown): string =>
  JSON.stringify(canonicalizeValue(value));

const fnv1aHex = (input: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

const formatMealSnapshotItemToken = (food: Food, slotTs: string): string => {
  const mult =
    typeof food.multiplier === "number" && Number.isFinite(food.multiplier)
      ? Math.round(food.multiplier * 1000) / 1000
      : 1;
  const kcal = Math.round((Number(food.energy) || 0) * mult);
  const p = Math.round((Number(food.protein) || 0) * mult);
  const c = Math.round((Number(food.carbohydrate) || 0) * mult);
  const fat = Math.round(
    (Number(food.total_fat ?? (food as { fat?: number }).fat) || 0) * mult,
  );
  const id = String(food.id ?? food.name ?? "");
  const loggedAt = String(food.consumedAt ?? food.loggedAt ?? slotTs ?? "");
  return `${id}:${kcal}:${p}:${c}:${fat}:${mult}:${loggedAt}`;
};

function collectMealSnapshotTokens(params: {
  meals: Partial<Record<MealTime | string, Food[]>> | null | undefined;
  mealTimestamps?: Partial<Record<MealTime | string, string>>;
}): string[] {
  const { meals, mealTimestamps } = params;
  const tokens: string[] = [];
  if (!meals || typeof meals !== "object") return tokens;
  for (const slot of Object.keys(meals).sort((left, right) => left.localeCompare(right))) {
    const items = meals[slot];
    if (!Array.isArray(items) || items.length === 0) continue;
    const slotTs = (mealTimestamps?.[slot] ?? "").trim();
    const itemTokens = items
      .filter((f): f is Food => Boolean(f))
      .map((f) => formatMealSnapshotItemToken(f, slotTs))
      .sort((left, right) => left.localeCompare(right));
    tokens.push(`${slot}[${slotTs}]=${itemTokens.join(",")}`);
  }
  return tokens;
}

function resolveSafeWaterMl(waterMl: number): number {
  if (!Number.isFinite(waterMl)) return 0;
  return Math.round(Math.max(0, waterMl));
}

function buildTargetSignatureToken(targetSignature?: string | null): string[] {
  return targetSignature ? [`t:${targetSignature}`] : [];
}

export const computeMealSnapshotHash = (
  meals: Partial<Record<MealTime | string, Food[]>> | null | undefined,
  waterMl = 0,
  mealTimestamps?: Partial<Record<MealTime | string, string>>,
  targetSignature?: string | null,
): string => {
  const tokens = collectMealSnapshotTokens({ meals, mealTimestamps });
  const sig = [
    tokens.join(";"),
    `w:${resolveSafeWaterMl(waterMl)}`,
    ...buildTargetSignatureToken(targetSignature),
  ].join("|");
  return fnv1aHex(sig);
};

interface NormalizedAdvisorKeyParts {
  schemaVersion: string;
  taxonomyVersion: string;
  rulesetVersion: string;
  datePart: string;
  langPart: string;
  updatedPart: string;
}

const extractAdvisorKeyParts = (
  input: AdvisorCacheKeyInput,
): NormalizedAdvisorKeyParts => ({
  schemaVersion: input.schemaVersion ?? SCHEMA_VERSION,
  taxonomyVersion: input.taxonomyVersion ?? TAXONOMY_VERSION,
  rulesetVersion: input.rulesetVersion ?? RULESET_VERSION,
  datePart: /^\d{4}-\d{2}-\d{2}/.test(input.date)
    ? input.date.slice(0, 10)
    : input.date.trim(),
  langPart: (input.language ?? "en").trim().toLowerCase(),
  updatedPart: (input.stateUpdatedAt ?? "").trim(),
});

export const buildAdvisorCacheKey = (input: AdvisorCacheKeyInput): string => {
  const {
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
    datePart,
    langPart,
    updatedPart,
  } = extractAdvisorKeyParts(input);
  const revPart =
    input.usageSignalsRevision === null || input.usageSignalsRevision === undefined
      ? ""
      : String(input.usageSignalsRevision);

  const parts = [
    "advisor",
    `s:${schemaVersion}`,
    `t:${taxonomyVersion}`,
    `r:${rulesetVersion}`,
    `d:${datePart}`,
    `l:${langPart}`,
    `u:${updatedPart}`,
    `v:${revPart}`,
  ];
  if (input.evaluationScope) parts.push(`es:${input.evaluationScope}`);
  if (input.surfaceScope) parts.push(`sf:${input.surfaceScope}`);
  if (input.mealSnapshotHash) parts.push(`mh:${input.mealSnapshotHash}`);
  if (input.timeBucket) parts.push(`tb:${input.timeBucket}`);
  return parts.join("|");
};

export const buildAdvisorQueryKey = (
  input: AdvisorCacheKeyInput,
): readonly (string | number)[] => {
  const {
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
    datePart,
    langPart,
    updatedPart,
  } = extractAdvisorKeyParts(input);
  const revPart = input.usageSignalsRevision ?? 0;

  const base: (string | number)[] = [
    "aiRecommendation",
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
    datePart,
    langPart,
    updatedPart,
    revPart,
  ];
  const hasExtendedScope =
    Boolean(input.evaluationScope) ||
    Boolean(input.surfaceScope) ||
    Boolean(input.mealSnapshotHash) ||
    Boolean(input.timeBucket);
  if (hasExtendedScope) {
    base.push(
      `es:${input.evaluationScope ?? "any"}`,
      `sf:${input.surfaceScope ?? "primary_advisor"}`,
      `mh:${input.mealSnapshotHash ?? ""}`,
      `tb:${input.timeBucket ?? ""}`,
    );
  }
  return base;
};

export const buildLookupCacheKey = (input: LookupCacheKeyInput): string => {
  const schemaVersion = input.schemaVersion ?? SCHEMA_VERSION;
  const taxonomyVersion = input.taxonomyVersion ?? TAXONOMY_VERSION;
  const rulesetVersion = input.rulesetVersion ?? RULESET_VERSION;
  const namePart = (input.name ?? "").trim().toLowerCase();
  const catPart = input.categoryId === undefined ? "" : String(input.categoryId);
  const fdcPart =
    input.fdcId === null || input.fdcId === undefined ? "" : String(input.fdcId);
  const dataTypePart = (input.dataType ?? "").trim().toLowerCase();
  const ingPart = (input.ingredientsText ?? "").trim().toLowerCase();

  return [
    "lookup",
    `s:${schemaVersion}`,
    `t:${taxonomyVersion}`,
    `r:${rulesetVersion}`,
    `n:${namePart}`,
    `c:${catPart}`,
    `f:${fdcPart}`,
    `dt:${dataTypePart}`,
    `i:${ingPart}`,
  ].join("|");
};

export const isCacheEnvelopeCurrent = (
  envelope: Partial<AdvisorContractVersions> | null | undefined,
  expected: AdvisorContractVersions = ADVISOR_CONTRACT_VERSIONS,
): boolean => {
  if (!envelope) return false;
  return (
    envelope.schemaVersion === expected.schemaVersion &&
    envelope.taxonomyVersion === expected.taxonomyVersion &&
    envelope.rulesetVersion === expected.rulesetVersion
  );
};

export const invalidateVersionedAdvisorCache = <T>(
  cache: Map<string, Partial<AdvisorContractVersions> & { value?: T }>,
  expected: AdvisorContractVersions = ADVISOR_CONTRACT_VERSIONS,
): number => {
  let evicted = 0;
  for (const [key, entry] of cache.entries()) {
    if (!isCacheEnvelopeCurrent(entry, expected)) {
      cache.delete(key);
      evicted += 1;
    }
  }
  return evicted;
};
