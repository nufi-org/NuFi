import type {
  BasePresetId,
  ModeContextOverride,
  ModeContextTokens,
  ModeId,
} from "./types";

export const CARD_ORDER_IDS = ["primary", "macro", "stepper"] as const;
export const SECTION_ORDER_IDS = ["calorie", "macros", "status"] as const;
export const ACTION_PRIORITY_IDS = [
  "filter",
  "voice",
  "camera",
  "secondary",
  "favorite",
] as const;
export const FIELD_ORDER_IDS = ["fiber", "satFat"] as const;

export const SPATIAL_ANCHORS = [
  "home-header",
  "home-daily-targets",
  "home-overview",
  "home-meals",
  "home-water",
] as const;

export type ContextOrderKey =
  | "cardOrder"
  | "sectionOrder"
  | "actionPriority"
  | "fieldOrder";

const ORDER_IDS: Record<ContextOrderKey, readonly string[]> = {
  cardOrder: CARD_ORDER_IDS,
  sectionOrder: SECTION_ORDER_IDS,
  actionPriority: ACTION_PRIORITY_IDS,
  fieldOrder: FIELD_ORDER_IDS,
};

type ContextRecipe = Record<ContextOrderKey, readonly string[]>;

export const CONTEXT_RECIPES: Record<BasePresetId, ContextRecipe> = {
  fast: {
    cardOrder: ["primary", "stepper", "macro"],
    sectionOrder: ["calorie", "status", "macros"],
    actionPriority: ["voice", "camera", "filter", "secondary", "favorite"],
    fieldOrder: ["fiber", "satFat"],
  },
  balanced: {
    cardOrder: ["primary", "macro", "stepper"],
    sectionOrder: ["calorie", "macros", "status"],
    actionPriority: ["filter", "voice", "camera", "secondary", "favorite"],
    fieldOrder: ["fiber", "satFat"],
  },
  precision: {
    cardOrder: ["primary", "macro", "stepper"],
    sectionOrder: ["macros", "calorie", "status"],
    actionPriority: ["filter", "camera", "voice", "secondary", "favorite"],
    fieldOrder: ["satFat", "fiber"],
  },
  medical: {
    cardOrder: ["primary", "stepper", "macro"],
    sectionOrder: ["calorie", "status", "macros"],
    actionPriority: ["filter", "camera", "voice", "favorite", "secondary"],
    fieldOrder: ["fiber", "satFat"],
  },
};

export const CONTEXT_ORDER_KEYS: readonly ContextOrderKey[] = [
  "cardOrder",
  "sectionOrder",
  "actionPriority",
  "fieldOrder",
];

function sanitizeOrderList(
  key: ContextOrderKey,
  raw: unknown,
): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const allowed = ORDER_IDS[key];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string" || !allowed.includes(value)) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result.length > 0 ? result : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object") return false;
  if (value === null) return false;
  return !Array.isArray(value);
}

export function sanitizeModeContextOverride(
  raw: unknown,
): ModeContextOverride {
  if (!isPlainRecord(raw)) return {};
  const record = raw;
  const result: ModeContextOverride = {};
  for (const key of CONTEXT_ORDER_KEYS) {
    const sanitized = sanitizeOrderList(key, record[key]);
    if (sanitized) result[key] = sanitized as never;
  }
  return result;
}

export function hasContextOverrideKeys(
  override: ModeContextOverride | undefined,
): boolean {
  if (!override) return false;
  return CONTEXT_ORDER_KEYS.some(
    (key) => Array.isArray(override[key]) && override[key]!.length > 0,
  );
}

export function mergeOrder(
  order: readonly string[],
  fallback: readonly string[],
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const id of [...order, ...fallback]) {
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  return merged;
}

export function orderItems<T extends string>(
  preferred: readonly string[],
  items: readonly T[],
): T[] {
  const rank = new Map(preferred.map((id, index) => [id, index]));
  return [...items].sort((left, right) => {
    const leftRank = rank.get(left) ?? Number.MAX_SAFE_INTEGER;
    const rightRank = rank.get(right) ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank;
  });
}

function resolveOrder(
  key: ContextOrderKey,
  base: readonly string[],
  override: readonly string[] | undefined,
): string[] {
  const allowed = ORDER_IDS[key];
  const validOverride = (override ?? []).filter((id) => allowed.includes(id));
  return mergeOrder(validOverride, base);
}

export function resolveModeContext(
  basePreset: BasePresetId,
  modeId: ModeId,
  override: ModeContextOverride | undefined,
): ModeContextTokens {
  const recipe = CONTEXT_RECIPES[basePreset];
  return {
    cardOrder: resolveOrder("cardOrder", recipe.cardOrder, override?.cardOrder),
    sectionOrder: resolveOrder(
      "sectionOrder",
      recipe.sectionOrder,
      override?.sectionOrder,
    ),
    actionPriority: resolveOrder(
      "actionPriority",
      recipe.actionPriority,
      override?.actionPriority,
    ),
    fieldOrder: resolveOrder(
      "fieldOrder",
      recipe.fieldOrder,
      override?.fieldOrder,
    ),
    anchors: SPATIAL_ANCHORS,
    rationaleKey: `modes.context.rationales.${modeId === "custom" ? "custom" : basePreset}`,
  };
}
