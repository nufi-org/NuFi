import type { UnknownRecord } from "./types";
import { isRecord, pickString } from "./primitives";

export const FOOD_CONTAINER_KEYS = new Set([
  "foods",
  "food",
  "meals",
  "meal",
  "items",
  "recipes",
  "recipe",
  "dishes",
  "dish",
  "products",
  "product",
  "drinks",
  "drink",
  "beverages",
  "beverage",
  "snacks",
  "snack",
  "ingredients",
  "ingredient",
  "menu",
  "fooditems",
  "food_items",
  "entries",
  "catalog",
  "data",
]);

const STRICT_FOOD_CONTAINER_KEYS = new Set([
  "foods",
  "meals",
  "recipes",
  "dishes",
  "products",
  "drinks",
  "beverages",
  "snacks",
  "ingredients",
  "fooditems",
  "food_items",
]);

interface ContainerKeyParams {
  key: string;
}

export const normalizeContainerKey = ({ key }: ContainerKeyParams): string =>
  key.replace(/[-_\s]+/g, "").toLowerCase();

const FOOD_RECORD_SIGNAL_KEYS = [
  "calories",
  "kcal",
  "energy",
  "energy_kcal",
  "energyKcal",
  "protein",
  "proteins",
  "carbs",
  "carbohydrate",
  "carbohydrates",
  "fat",
  "total_fat",
  "totalFat",
  "nutrition",
  "nutrients",
  "macros",
  "macronutrients",
  "micronutrients",
  "micros",
  "vitamins",
  "minerals",
  "additionalNutrients",
  "nutritionFacts",
  "nutritionInfo",
  "servingGrams",
  "servingSizeGrams",
  "servingWeightGrams",
  "measurements",
  "portions",
  "portion",
  "foodId",
  "fdcId",
  "foodCode",
];

const hasFoodSignals = (record: UnknownRecord): boolean =>
  FOOD_RECORD_SIGNAL_KEYS.some(
    (key) => key in record && record[key] != null,
  );

const extractCandidateNameParts = (value: UnknownRecord): unknown[] => [
  typeof value.name_en === "string" ? value.name_en : undefined,
  typeof value.name_ar === "string" ? value.name_ar : undefined,
  typeof value.name === "string" ? value.name : undefined,
  typeof value.foodName === "string" ? value.foodName : undefined,
  typeof value.title === "string" ? value.title : undefined,
  typeof value.translationKey === "string" ? value.translationKey : undefined,
  isRecord(value.name) ? pickString(value.name.en, value.name.ar) : undefined,
];

const hasPotentialFoodName = (value: UnknownRecord): boolean =>
  Boolean(pickString(...extractCandidateNameParts(value)));

const hasContainerFoodDetails = (value: UnknownRecord): boolean => {
  if (value.measurements) return true;
  if (value.portions) return true;
  if (value.serving) return true;
  if (value.description) return true;
  if (value.calories !== undefined) return true;
  return value.energy !== undefined;
};

interface PotentialFoodParams {
  value: unknown;
  containerKey: string;
}

export const isPotentialFoodRecord = ({
  value,
  containerKey,
}: PotentialFoodParams): boolean => {
  if (!isRecord(value)) return false;
  if (!hasPotentialFoodName(value)) return false;
  const normalizedContainer = normalizeContainerKey({ key: containerKey });
  if (STRICT_FOOD_CONTAINER_KEYS.has(normalizedContainer)) return true;
  if (hasFoodSignals(value)) return true;
  if (FOOD_CONTAINER_KEYS.has(normalizedContainer)) {
    return hasContainerFoodDetails(value);
  }
  return false;
};

export interface RawFoodCandidate {
  addonId: string;
  addonName?: string;
  containerKey: string;
  rawIndex: number;
  value: UnknownRecord;
  path: string;
}

interface CandidateVisitContext {
  addonId: string;
  addonName?: string;
  candidates: RawFoodCandidate[];
  seenObjects: WeakSet<object>;
  seenPaths: Set<string>;
}

interface CandidateLocation {
  ctx: CandidateVisitContext;
  value: unknown;
  containerKey: string;
  rawIndex: number;
  path: string;
}

const pushCandidate = (location: CandidateLocation): void => {
  const { ctx, value, containerKey, rawIndex, path } = location;
  if (!isRecord(value)) return;
  if (!isPotentialFoodRecord({ value, containerKey })) return;
  const key = `${path}:${rawIndex}:${stableIdPreview({
    value,
    containerKey,
    addonId: ctx.addonId,
    index: rawIndex,
  })}`;
  if (ctx.seenPaths.has(key)) return;
  ctx.seenPaths.add(key);
  ctx.seenObjects.add(value);
  ctx.candidates.push({
    addonId: ctx.addonId,
    addonName: ctx.addonName,
    containerKey,
    rawIndex,
    value,
    path,
  });
};

const TRANSLATION_FIELD_KEYS = new Set([
  "translations",
  "config",
  "image",
  "icon",
]);

interface FoodContainerArrayParams {
  key: string;
  normalizedKey: string;
  child: unknown[];
}

const isFoodContainerArray = ({
  key,
  normalizedKey,
  child,
}: FoodContainerArrayParams): boolean => {
  if (FOOD_CONTAINER_KEYS.has(normalizedKey)) return true;
  return child.some((item) =>
    isPotentialFoodRecord({ value: item, containerKey: key }),
  );
};

const hasNestedFoodContainer = (child: UnknownRecord): boolean => {
  for (const nestedKey of Object.keys(child)) {
    const normalized = normalizeContainerKey({ key: nestedKey });
    if (FOOD_CONTAINER_KEYS.has(normalized)) return true;
    const nested = child[nestedKey];
    if (
      Array.isArray(nested) &&
      nested.some((item) =>
        isPotentialFoodRecord({ value: item, containerKey: nestedKey }),
      )
    ) {
      return true;
    }
  }
  return false;
};

interface CandidateFallbackKeyParams {
  value: UnknownRecord;
  path: string;
  containerKey: string;
}

const resolveCandidateFallbackKey = ({
  value,
  path,
  containerKey,
}: CandidateFallbackKeyParams): string => {
  if (typeof value.id === "string") return String(value.id);
  if (typeof value.id === "number") return String(value.id);
  return path.split(".").pop() ?? containerKey;
};

const visitArrayEntries = (params: {
  ctx: CandidateVisitContext;
  entries: unknown[];
  containerKey: string;
  path: string;
}): void => {
  params.entries.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    if (params.ctx.seenObjects.has(entry)) return;
    pushCandidate({
      ctx: params.ctx,
      value: entry,
      containerKey: params.containerKey,
      rawIndex: index,
      path: params.path,
    });
  });
};

interface ObjectVisitParams {
  ctx: CandidateVisitContext;
  container: UnknownRecord;
  containerKey: string;
  path: string;
  depth: number;
}

const pushDirectObjectCandidate = (params: ObjectVisitParams): boolean => {
  if (
    !isPotentialFoodRecord({
      value: params.container,
      containerKey: params.containerKey,
    })
  ) {
    return false;
  }
  params.ctx.seenObjects.add(params.container);
  const fallbackKey = resolveCandidateFallbackKey({
    value: params.container,
    path: params.path,
    containerKey: params.containerKey,
  });
  params.ctx.candidates.push({
    addonId: params.ctx.addonId,
    addonName: params.ctx.addonName,
    containerKey: params.containerKey,
    rawIndex: 0,
    value: params.container,
    path: `${params.path}.${fallbackKey}`,
  });
  return true;
};

interface ObjectChildParams extends ObjectVisitParams {
  key: string;
  child: unknown;
  normalizedKey: string;
  childPath: string;
}

const visitArrayChild = (params: ObjectChildParams): boolean => {
  if (!Array.isArray(params.child)) return false;
  if (
    isFoodContainerArray({
      key: params.key,
      normalizedKey: params.normalizedKey,
      child: params.child,
    })
  ) {
    visitContainer({
      ctx: params.ctx,
      value: params.child,
      containerKey: params.key,
      path: params.childPath,
      depth: params.depth + 1,
    });
  }
  return true;
};

const visitRecordChild = (params: ObjectChildParams): void => {
  if (!isRecord(params.child)) return;
  const shouldVisit =
    FOOD_CONTAINER_KEYS.has(params.normalizedKey) ||
    (params.depth < 3 && hasNestedFoodContainer(params.child));
  if (!shouldVisit) return;
  visitContainer({
    ctx: params.ctx,
    value: params.child,
    containerKey: params.key,
    path: params.childPath,
    depth: params.depth + 1,
  });
};

const visitObjectChild = (params: ObjectChildParams): void => {
  if (visitArrayChild(params)) return;
  visitRecordChild(params);
};

const visitObjectContainer = (params: ObjectVisitParams): void => {
  if (params.ctx.seenObjects.has(params.container)) return;
  if (pushDirectObjectCandidate(params)) return;
  for (const [key, child] of Object.entries(params.container)) {
    if (TRANSLATION_FIELD_KEYS.has(key)) continue;
    visitObjectChild({
      ...params,
      key,
      child,
      normalizedKey: normalizeContainerKey({ key }),
      childPath: params.path ? `${params.path}.${key}` : key,
    });
  }
};

interface VisitContainerParams {
  ctx: CandidateVisitContext;
  value: unknown;
  containerKey: string;
  path: string;
  depth: number;
}

const visitContainer = (params: VisitContainerParams): void => {
  if (params.depth > 6) return;
  if (params.value == null) return;
  if (Array.isArray(params.value)) {
    visitArrayEntries({
      ctx: params.ctx,
      entries: params.value,
      containerKey: params.containerKey,
      path: params.path,
    });
    return;
  }
  if (!isRecord(params.value)) return;
  visitObjectContainer({
    ctx: params.ctx,
    container: params.value,
    containerKey: params.containerKey,
    path: params.path,
    depth: params.depth,
  });
};

export const addonNameFromDefinition = (
  addon: UnknownRecord,
): string | undefined => {
  const transEn = isRecord(addon.translations)
    ? addon.translations.en
    : undefined;
  if (isRecord(transEn)) {
    const firstRecord = Object.values(transEn).find(isRecord);
    if (firstRecord) {
      const title = pickString(firstRecord.title, firstRecord.name);
      if (title) return title;
    }
    const direct = pickString(transEn.title, transEn.name);
    if (direct) return direct;
  }
  return pickString(addon.name, addon.id);
};

interface StableIdPreviewParams {
  value: UnknownRecord;
  containerKey: string;
  addonId: string;
  index: number;
}

const stableIdPreview = ({
  value,
  containerKey,
  addonId,
  index,
}: StableIdPreviewParams): string => {
  if (typeof value.id === "string") return String(value.id);
  if (typeof value.id === "number") return String(value.id);
  return `${addonId}_${normalizeContainerKey({ key: containerKey })}_${index}`;
};

export const extractCandidatesFromAddon = (
  addonId: string,
  addon: unknown,
): RawFoodCandidate[] => {
  if (!isRecord(addon)) return [];
  const config = isRecord(addon.config) ? addon.config : addon;
  const addonName = pickString(
    addonNameFromDefinition(addon),
    typeof addon.title === "string" ? addon.title : undefined,
  );
  const ctx: CandidateVisitContext = {
    addonId,
    addonName,
    candidates: [],
    seenObjects: new WeakSet<object>(),
    seenPaths: new Set<string>(),
  };
  if (isPotentialFoodRecord({ value: config, containerKey: "root" })) {
    pushCandidate({
      ctx,
      value: config,
      containerKey: "root",
      rawIndex: 0,
      path: "config",
    });
  }
  visitContainer({
    ctx,
    value: config,
    containerKey: "root",
    path: "config",
    depth: 1,
  });
  return ctx.candidates;
};

interface RecordIdParams {
  value: UnknownRecord;
  containerKey: string;
  addonId: string;
  rawIndex: number;
  occurrenceIndex: number;
}

export const buildRecordSlug = ({
  slugSource,
}: {
  slugSource: string | undefined;
}): string => {
  if (!slugSource) return "";
  const slug = slugSource
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-");
  let start = 0;
  let end = slug.length;
  while (start < end && slug[start] === "-") start += 1;
  while (end > start && slug[end - 1] === "-") end -= 1;
  return slug.slice(start, end).slice(0, 48);
};

interface RecordFallbackTailParams {
  normalizedContainer: string;
  rawIndex: number;
  occurrenceIndex: number;
}

const resolveRecordFallbackTail = ({
  normalizedContainer,
  rawIndex,
  occurrenceIndex,
}: RecordFallbackTailParams): string => {
  if (rawIndex) return `${normalizedContainer}_${rawIndex}`;
  return `${normalizedContainer}_${occurrenceIndex}`;
};

const resolveStringRecordId = (value: UnknownRecord): string | undefined => {
  if (typeof value.id !== "string") return undefined;
  return value.id.trim() || undefined;
};

const resolveNumericRecordId = (value: UnknownRecord): string | undefined => {
  if (typeof value.id !== "number") return undefined;
  return Number.isFinite(value.id) ? String(value.id) : undefined;
};

const resolveExplicitRecordId = (value: UnknownRecord): string | undefined =>
  resolveStringRecordId(value) ?? resolveNumericRecordId(value);

const DIRECT_FOOD_RECORD_CONTAINERS = new Set(["foods", "food"]);

interface FoodContainerRecordIdParams {
  normalizedContainer: string;
  addonId: string;
  rawIndex: number;
}

const resolveFoodContainerRecordId = ({
  normalizedContainer,
  addonId,
  rawIndex,
}: FoodContainerRecordIdParams): string | undefined =>
  DIRECT_FOOD_RECORD_CONTAINERS.has(normalizedContainer)
    ? `${addonId}_${rawIndex}`
    : undefined;

const resolveRecordSlugSource = (value: UnknownRecord): string | undefined =>
  pickString(
    typeof value.slug === "string" ? value.slug : undefined,
    typeof value.key === "string" ? value.key : undefined,
    typeof value.translationKey === "string"
      ? value.translationKey
      : undefined,
    typeof value.name_en === "string" ? value.name_en : undefined,
    typeof value.name === "string" ? value.name : undefined,
  );

export const resolveRecordId = (params: RecordIdParams): string => {
  const { value, containerKey, addonId, rawIndex, occurrenceIndex } = params;
  const explicitId = resolveExplicitRecordId(value);
  if (explicitId) return explicitId;
  const normalizedContainer = normalizeContainerKey({ key: containerKey });
  const directId = resolveFoodContainerRecordId({
    normalizedContainer,
    addonId,
    rawIndex,
  });
  if (directId) return directId;
  const slug = buildRecordSlug({
    slugSource: resolveRecordSlugSource(value),
  });
  if (slug) return `${addonId}_${slug}`;
  return `${addonId}_${resolveRecordFallbackTail({
    normalizedContainer,
    rawIndex,
    occurrenceIndex,
  })}`;
};
