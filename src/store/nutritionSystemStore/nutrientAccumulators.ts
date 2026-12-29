import type { SupplementEntryMeta } from "@/src/screens/home/types";
import type { DailyTrackedNutritionTotals } from "@/src/utils/nutritionSystem";

export interface RawAdditionalNutrient {
  id?: number;
  name_en?: string;
  name_ar?: string;
  name?: string;
  value?: number;
  amount?: number;
  unit_en?: string;
  unit_ar?: string;
  group?: string;
}

export type NutrientMergeMode =
  | "scalar"
  | "vitamin_a_rae"
  | "vitamin_a_retinol"
  | "vitamin_a_iu"
  | "vitamin_d_combined"
  | "vitamin_d_component"
  | "vitamin_d_iu"
  | "folate_dfe"
  | "folate_natural"
  | "copper_mcg";

export interface NutrientSpec {
  targetId: string;
  mode: NutrientMergeMode;
  factor?: number;
}

export const SCALAR_FOOD_MICRO_FIELDS: readonly { targetId: string; field: string }[] = [
  { targetId: "sodium", field: "sodium" },
  { targetId: "potassium", field: "potassium" },
  { targetId: "magnesium", field: "magnesium" },
  { targetId: "iron", field: "iron" },
  { targetId: "zinc", field: "zinc" },
  { targetId: "vitamin_b1", field: "vitamin_b_1" },
  { targetId: "vitamin_b2", field: "vitamin_b_2" },
  { targetId: "vitamin_b3", field: "vitamin_b_3" },
  { targetId: "vitamin_b5", field: "vitamin_b_5" },
  { targetId: "vitamin_b6", field: "vitamin_b_6" },
  { targetId: "vitamin_b12", field: "vitamin_b_12" },
  { targetId: "folate", field: "folate" },
  { targetId: "vitamin_a", field: "vitamin_a" },
  { targetId: "vitamin_d", field: "vitamin_d" },
  { targetId: "vitamin_e", field: "vitamin_e" },
  { targetId: "vitamin_k", field: "vitamin_k" },
  { targetId: "vitamin_c", field: "vitamin_c" },
  { targetId: "calcium", field: "calcium" },
  { targetId: "phosphorus", field: "phosphorus" },
  { targetId: "iodine", field: "iodine" },
  { targetId: "selenium", field: "selenium" },
  { targetId: "copper", field: "copper" },
];

export const NutrientSpecTable: Readonly<Record<number, NutrientSpec>> = {
  1093: { targetId: "sodium", mode: "scalar" },
  1092: { targetId: "potassium", mode: "scalar" },
  1090: { targetId: "magnesium", mode: "scalar" },
  1089: { targetId: "iron", mode: "scalar" },
  1095: { targetId: "zinc", mode: "scalar" },
  1165: { targetId: "vitamin_b1", mode: "scalar" },
  1166: { targetId: "vitamin_b2", mode: "scalar" },
  1167: { targetId: "vitamin_b3", mode: "scalar" },
  1170: { targetId: "vitamin_b5", mode: "scalar" },
  1175: { targetId: "vitamin_b6", mode: "scalar" },
  1178: { targetId: "vitamin_b12", mode: "scalar" },
  1106: { targetId: "vitamin_a", mode: "vitamin_a_rae" },
  1105: { targetId: "vitamin_a", mode: "vitamin_a_retinol" },
  1104: { targetId: "vitamin_a", mode: "vitamin_a_iu", factor: 0.3 },
  1114: { targetId: "vitamin_d", mode: "vitamin_d_combined" },
  1111: { targetId: "vitamin_d", mode: "vitamin_d_component" },
  1112: { targetId: "vitamin_d", mode: "vitamin_d_component" },
  1110: { targetId: "vitamin_d", mode: "vitamin_d_iu", factor: 1 / 40 },
  1109: { targetId: "vitamin_e", mode: "scalar" },
  2068: { targetId: "vitamin_e", mode: "scalar" },
  1185: { targetId: "vitamin_k", mode: "scalar" },
  1162: { targetId: "vitamin_c", mode: "scalar" },
  1190: { targetId: "folate", mode: "folate_dfe" },
  1177: { targetId: "folate", mode: "folate_natural" },
  1087: { targetId: "calcium", mode: "scalar" },
  1091: { targetId: "phosphorus", mode: "scalar" },
  1100: { targetId: "iodine", mode: "scalar" },
  1103: { targetId: "selenium", mode: "scalar" },
  1098: { targetId: "copper", mode: "copper_mcg", factor: 1000 },
};

export const ADDED_FORTIFIED_USDA_IDS: Readonly<Record<number, string>> = {
  1186: "folate",
  1242: "vitamin_e",
  1246: "vitamin_b12",
};

export const addRecordValue = (
  target: Partial<Record<string, number>>,
  key: string,
  delta: number,
): void => {
  target[key] = (target[key] ?? 0) + delta;
};

export const ensureRecord = (
  dayLog: DailyTrackedNutritionTotals,
  key:
    | "addedOrSupplementTotals"
    | "supplementMicronutrientTotals"
    | "foodMicronutrientTotals",
): Partial<Record<string, number>> => {
  const existing = dayLog[key];
  if (existing) return existing;
  const fresh: Partial<Record<string, number>> = {};
  dayLog[key] = fresh;
  return fresh;
};

export interface AdditionalNutrientAccumulator {
  perFoodMicros: Record<string, number>;
  folateDfeFound: boolean;
  copperMcgFound: boolean;
  vitARaeFound: boolean;
  vitAAltPriority: number;
  vitDCombinedFound: boolean;
  vitDComponentsSum: number;
  hasVitDComponent: boolean;
  vitDIuMcg: number;
  retinolFromUsda1105: number;
  foodCaffeine: number;
}

export interface NutrientMergeEntry {
  mode: NutrientMergeMode;
  targetId: string;
  scaledAmount: number;
}

export interface AdditionalNutrientContext {
  extras: RawAdditionalNutrient[];
  perFoodMicros: Record<string, number>;
  initialCaffeine: number;
  multiplier: number;
  isExplicitSupplement: boolean;
  dayLog: DailyTrackedNutritionTotals;
}

export interface InitialRetinolContext {
  food: Record<string, unknown>;
  perFoodMicros: Record<string, number>;
  isExplicitSupplement: boolean;
  supplementMeta: SupplementEntryMeta | undefined;
  multiplier: number;
}

export interface RecordExtractedMicrosContext {
  dayLog: DailyTrackedNutritionTotals;
  extractedEntries: [string, number][];
  hasAdditionalList: boolean;
  isExplicitSupplement: boolean;
  supplementMeta: SupplementEntryMeta | undefined;
  multiplier: number;
  hasExplicitRetinolSource: boolean;
  foodRetinolMcg: number;
}

export const applyVitaminAAdditional = (
  acc: AdditionalNutrientAccumulator,
  entry: NutrientMergeEntry,
): void => {
  if (acc.vitARaeFound) return;
  if (entry.mode === "vitamin_a_rae") {
    acc.perFoodMicros.vitamin_a = entry.scaledAmount;
    acc.vitARaeFound = true;
    return;
  }
  if (entry.mode === "vitamin_a_retinol") {
    acc.perFoodMicros.vitamin_a = entry.scaledAmount;
    acc.vitAAltPriority = 2;
    return;
  }
  if (entry.mode === "vitamin_a_iu" && acc.vitAAltPriority < 1) {
    acc.perFoodMicros.vitamin_a = entry.scaledAmount;
    acc.vitAAltPriority = 1;
  }
};

export const applyVitaminDAdditional = (
  acc: AdditionalNutrientAccumulator,
  entry: NutrientMergeEntry,
): void => {
  if (acc.vitDCombinedFound) return;
  if (entry.mode === "vitamin_d_combined") {
    acc.perFoodMicros.vitamin_d = entry.scaledAmount;
    acc.vitDCombinedFound = true;
    return;
  }
  if (entry.mode === "vitamin_d_component") {
    acc.vitDComponentsSum += entry.scaledAmount;
    acc.hasVitDComponent = true;
    return;
  }
  if (entry.mode === "vitamin_d_iu") {
    acc.vitDIuMcg = entry.scaledAmount;
  }
};

const shouldApplyFolateEntry = (
  acc: AdditionalNutrientAccumulator,
  isDfe: boolean,
): boolean => {
  if (acc.perFoodMicros.folate === undefined) return true;
  return isDfe && !acc.folateDfeFound;
};

const applyFolateAdditional = (
  acc: AdditionalNutrientAccumulator,
  entry: NutrientMergeEntry,
): void => {
  const isDfe = entry.mode === "folate_dfe";
  if (!shouldApplyFolateEntry(acc, isDfe)) return;
  acc.perFoodMicros.folate = entry.scaledAmount;
  if (isDfe) acc.folateDfeFound = true;
};

const applyCopperAdditional = (
  acc: AdditionalNutrientAccumulator,
  entry: NutrientMergeEntry,
): void => {
  if (acc.copperMcgFound || acc.perFoodMicros.copper !== undefined) return;
  acc.perFoodMicros.copper = entry.scaledAmount;
  acc.copperMcgFound = true;
};

const MERGE_HANDLERS: Record<
  NutrientMergeMode,
  (acc: AdditionalNutrientAccumulator, entry: NutrientMergeEntry) => void
> = {
  scalar: (acc, entry) => {
    if (acc.perFoodMicros[entry.targetId] === undefined) {
      acc.perFoodMicros[entry.targetId] = entry.scaledAmount;
    }
  },
  vitamin_a_rae: applyVitaminAAdditional,
  vitamin_a_retinol: applyVitaminAAdditional,
  vitamin_a_iu: applyVitaminAAdditional,
  vitamin_d_combined: applyVitaminDAdditional,
  vitamin_d_component: applyVitaminDAdditional,
  vitamin_d_iu: applyVitaminDAdditional,
  folate_dfe: applyFolateAdditional,
  folate_natural: applyFolateAdditional,
  copper_mcg: applyCopperAdditional,
};

export const applySpecAdditionalNutrient = (
  acc: AdditionalNutrientAccumulator,
  spec: NutrientSpec,
  scaledAmount: number,
): void => {
  MERGE_HANDLERS[spec.mode](acc, {
    mode: spec.mode,
    targetId: spec.targetId,
    scaledAmount,
  });
};

const createAdditionalAccumulator = (
  context: AdditionalNutrientContext,
): AdditionalNutrientAccumulator => ({
  perFoodMicros: context.perFoodMicros,
  folateDfeFound: false,
  copperMcgFound: false,
  vitARaeFound: context.perFoodMicros.vitamin_a !== undefined,
  vitAAltPriority: 0,
  vitDCombinedFound: context.perFoodMicros.vitamin_d !== undefined,
  vitDComponentsSum: 0,
  hasVitDComponent: false,
  vitDIuMcg: 0,
  retinolFromUsda1105: 0,
  foodCaffeine: context.initialCaffeine,
});

const finalizeVitaminD = (acc: AdditionalNutrientAccumulator): void => {
  if (acc.vitDCombinedFound) return;
  if (acc.hasVitDComponent && acc.vitDComponentsSum > 0) {
    acc.perFoodMicros.vitamin_d = acc.vitDComponentsSum;
  } else if (acc.vitDIuMcg > 0) {
    acc.perFoodMicros.vitamin_d = acc.vitDIuMcg;
  }
};

const ADDITIONAL_NUTRIENT_NAME_RULES: readonly {
  pattern: RegExp;
  usdaId: number;
  unitFactor?: Record<string, number>;
}[] = [
  { pattern: /\b(caffeine)\b|كافيين/i, usdaId: 1057 },
  { pattern: /\b(sodium)\b|صوديوم/i, usdaId: 1093 },
  { pattern: /\b(potassium)\b|بوتاسيوم/i, usdaId: 1092 },
  { pattern: /\b(magnesium)\b|مغنيسيوم/i, usdaId: 1090 },
  { pattern: /\b(iron)\b|حديد/i, usdaId: 1089 },
  { pattern: /\b(zinc)\b|زنك/i, usdaId: 1095 },
  { pattern: /\b(vitamin\s*b\s*-?\s*1|thiamin|thiamine)\b|فيتامين\s*ب\s*-?\s*1|ثيامين/i, usdaId: 1165 },
  { pattern: /\b(vitamin\s*b\s*-?\s*2|riboflavin)\b|فيتامين\s*ب\s*-?\s*2|ريبوفلافين/i, usdaId: 1166 },
  { pattern: /\b(vitamin\s*b\s*-?\s*3|niacin|nicotinic acid)\b|فيتامين\s*ب\s*-?\s*3|نياسين/i, usdaId: 1167 },
  { pattern: /\b(vitamin\s*b\s*-?\s*5|pantothenic)\b|فيتامين\s*ب\s*-?\s*5|بانتوثينيك/i, usdaId: 1170 },
  { pattern: /\b(vitamin\s*b\s*-?\s*6|pyridoxine)\b|فيتامين\s*ب\s*-?\s*6|بيريدوكسين/i, usdaId: 1175 },
  { pattern: /\b(vitamin\s*b\s*-?\s*12|cobalamin|cyanocobalamin)\b|فيتامين\s*ب\s*-?\s*12|كوبالامين/i, usdaId: 1178 },
  { pattern: /\b(folate|folic\s+acid|folacin)\b|فولات|حمض\s*الفوليك/i, usdaId: 1190 },
  { pattern: /\b(vitamin\s*a|retinol|retinyl)\b|فيتامين\s*أ|فيتامين\s*ا|ريتينول/i, usdaId: 1106 },
  { pattern: /\b(vitamin\s*d\s*-?\s*3|cholecalciferol)\b|فيتامين\s*د\s*-?\s*3/i, usdaId: 1112 },
  { pattern: /\b(vitamin\s*d\s*-?\s*2|ergocalciferol)\b|فيتامين\s*د\s*-?\s*2/i, usdaId: 1111 },
  { pattern: /\b(vitamin\s*d|calciferol|d3|d2)\b|فيتامين\s*د/i, usdaId: 1114 },
  { pattern: /\b(vitamin\s*e|tocopherol)\b|فيتامين\s*هـ|فيتامين\s*ه|توكوفيرول/i, usdaId: 1109 },
  { pattern: /\b(vitamin\s*k|phylloquinone|menaquinone)\b|فيتامين\s*ك|فيلوكينون/i, usdaId: 1185 },
  { pattern: /\b(vitamin\s*c|ascorbic\s+acid|ascorbate)\b|فيتامين\s*سي|فيتامين\s*ج|حمض\s*الأسكوربيك/i, usdaId: 1162 },
  { pattern: /\b(calcium)\b|كالسيوم/i, usdaId: 1087 },
  { pattern: /\b(phosphorus|phosphate)\b|فوسفور/i, usdaId: 1091 },
  { pattern: /\b(iodine|iodide)\b|يود/i, usdaId: 1100 },
  { pattern: /\b(selenium|selenite|selenate)\b|سيلينيوم/i, usdaId: 1103 },
  { pattern: /\b(copper)\b|نحاس/i, usdaId: 1098, unitFactor: { mcg: 1, ug: 1, "µg": 1 } },
];

const resolveAdditionalNameSpec = (
  extra: RawAdditionalNutrient,
): { usdaId: number; factor?: number } | undefined => {
  const name = [extra.name_en, extra.name_ar, extra.name]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ");
  if (!name) return undefined;
  for (const rule of ADDITIONAL_NUTRIENT_NAME_RULES) {
    if (!rule.pattern.test(name)) continue;
    let factor: number | undefined;
    if (rule.unitFactor) {
      const unit = (extra.unit_en ?? extra.unit_ar ?? "").trim().toLowerCase();
      factor = unit in rule.unitFactor ? rule.unitFactor[unit] : 1000;
    }
    return { usdaId: rule.usdaId, factor };
  }
  return undefined;
};

const resolveExtraIdInfo = (extra: RawAdditionalNutrient) => {
  const rawNid = extra.id;
  const rawNidHasSpec =
    rawNid !== undefined && Boolean(NutrientSpecTable[rawNid]);
  const nameFallback = rawNidHasSpec
    ? undefined
    : resolveAdditionalNameSpec(extra);
  const nid = rawNidHasSpec ? rawNid : (nameFallback?.usdaId ?? rawNid);
  return { nid, nameFallback };
};

const applyExtraCaffeineAndRetinol = ({
  acc,
  nid,
  scaled,
}: {
  acc: AdditionalNutrientAccumulator;
  nid: number | undefined;
  scaled: number;
}): void => {
  if (nid === 1057 && acc.foodCaffeine === 0) acc.foodCaffeine = scaled;
  if (nid === 1105) acc.retinolFromUsda1105 += scaled;
};

const recordFortifiedExtra = ({
  context,
  nid,
  scaled,
}: {
  context: AdditionalNutrientContext;
  nid: number | undefined;
  scaled: number;
}): void => {
  if (context.isExplicitSupplement || nid === undefined) return;
  const targetId = ADDED_FORTIFIED_USDA_IDS[nid];
  if (!targetId) return;
  addRecordValue(
    ensureRecord(context.dayLog, "addedOrSupplementTotals"),
    targetId,
    scaled,
  );
};

const applyResolvedExtraSpec = ({
  acc,
  extra,
  nid,
  nameFallback,
  scaled,
}: {
  acc: AdditionalNutrientAccumulator;
  extra: RawAdditionalNutrient;
  nid: number | undefined;
  nameFallback: { factor?: number } | undefined;
  scaled: number;
}): void => {
  const spec = nid !== undefined ? NutrientSpecTable[nid] : undefined;
  if (spec) {
    const factor = nameFallback?.factor ?? spec.factor ?? 1;
    applySpecAdditionalNutrient(acc, spec, scaled * factor);
    return;
  }
  if (acc.perFoodMicros.folate !== undefined) return;
  if (!extra.name_en?.toLowerCase().includes("folate")) return;
  acc.perFoodMicros.folate = scaled;
};

export const applyAdditionalNutrients = (
  context: AdditionalNutrientContext,
): { foodCaffeine: number; retinolFromUsda1105: number } => {
  const acc = createAdditionalAccumulator(context);
  for (const extra of context.extras) {
    if (!extra) continue;
    const rawAmount = Number(extra.amount ?? extra.value) || 0;
    if (rawAmount <= 0) continue;
    const scaled = rawAmount * context.multiplier;
    const { nid, nameFallback } = resolveExtraIdInfo(extra);
    applyExtraCaffeineAndRetinol({ acc, nid, scaled });
    recordFortifiedExtra({ context, nid, scaled });
    applyResolvedExtraSpec({
      acc,
      extra,
      nid,
      nameFallback,
      scaled,
    });
  }
  finalizeVitaminD(acc);
  return {
    foodCaffeine: acc.foodCaffeine,
    retinolFromUsda1105: acc.retinolFromUsda1105,
  };
};
const resolveHasExplicitRetinolSource = ({
  isExplicitSupplement,
  rawRetinol,
  perFoodMicros,
  supplementMeta,
}: {
  isExplicitSupplement: boolean;
  rawRetinol: number;
  perFoodMicros: Record<string, number>;
  supplementMeta: SupplementEntryMeta | undefined;
}): boolean => {
  if (!isExplicitSupplement) return Number.isFinite(rawRetinol) && rawRetinol >= 0;
  return (
    perFoodMicros.vitamin_a !== undefined ||
    typeof supplementMeta?.preformedRetinolMcg === "number"
  );
};

const resolveSupplementPreformedRetinol = (
  supplementMeta: SupplementEntryMeta | undefined,
  multiplier: number,
): number | undefined => {
  if (typeof supplementMeta?.preformedRetinolMcg !== "number") return undefined;
  return supplementMeta.preformedRetinolMcg * multiplier;
};

const resolveFoodRetinol = (
  rawRetinol: number,
  multiplier: number,
): number | undefined => {
  if (!Number.isFinite(rawRetinol) || rawRetinol <= 0) return undefined;
  return rawRetinol * multiplier;
};

const resolveSupplementVitaminARetinol = (
  supplementMeta: SupplementEntryMeta | undefined,
  perFoodMicros: Record<string, number>,
): number =>
  supplementMeta?.isPreformedRetinol === false ? 0 : perFoodMicros.vitamin_a;

export const resolveInitialRetinol = ({
  food,
  perFoodMicros,
  isExplicitSupplement,
  supplementMeta,
  multiplier,
}: InitialRetinolContext): {
  foodRetinolMcg: number;
  hasExplicitRetinolSource: boolean;
} => {
  const rawRetinol = Number(food.retinol);
  const hasExplicitRetinolSource = resolveHasExplicitRetinolSource({
    isExplicitSupplement,
    rawRetinol,
    perFoodMicros,
    supplementMeta,
  });
  const preformedRetinol = resolveSupplementPreformedRetinol(
    supplementMeta,
    multiplier,
  );
  if (preformedRetinol !== undefined) {
    return { foodRetinolMcg: preformedRetinol, hasExplicitRetinolSource };
  }
  const foodRetinol = resolveFoodRetinol(rawRetinol, multiplier);
  if (foodRetinol !== undefined) {
    return { foodRetinolMcg: foodRetinol, hasExplicitRetinolSource };
  }
  if (isExplicitSupplement && perFoodMicros.vitamin_a !== undefined) {
    return {
      foodRetinolMcg: resolveSupplementVitaminARetinol(
        supplementMeta,
        perFoodMicros,
      ),
      hasExplicitRetinolSource,
    };
  }
  return { foodRetinolMcg: 0, hasExplicitRetinolSource };
};
export const extractScalarMicros = (
  food: Record<string, unknown>,
  multiplier: number,
): Record<string, number> => {
  const perFoodMicros: Record<string, number> = {};
  for (const { targetId, field } of SCALAR_FOOD_MICRO_FIELDS) {
    const rawVal = Number(food[field]);
    if (Number.isFinite(rawVal) && rawVal > 0) {
      perFoodMicros[targetId] = rawVal * multiplier;
    }
  }
  return perFoodMicros;
};

interface RecordSupplementMicroArgs {
  dayLog: DailyTrackedNutritionTotals;
  targetId: string;
  val: number;
  supplementMeta: SupplementEntryMeta | undefined;
  multiplier: number;
}

const resolveSupplementUlPortion = ({
  targetId,
  supplementMeta,
  multiplier,
  fallbackVal,
}: {
  targetId: string;
  supplementMeta: SupplementEntryMeta | undefined;
  multiplier: number;
  fallbackVal: number;
}): number => {
  if (targetId !== "folate") return fallbackVal;
  const synthetic = supplementMeta?.syntheticFolicAcidMcg;
  if (typeof synthetic !== "number") return fallbackVal;
  return synthetic * multiplier;
};

const recordSupplementMicro = ({
  dayLog,
  targetId,
  val,
  supplementMeta,
  multiplier,
}: RecordSupplementMicroArgs): void => {
  addRecordValue(ensureRecord(dayLog, "supplementMicronutrientTotals"), targetId, val);
  if (!dayLog.supplementedNutrientIds) dayLog.supplementedNutrientIds = [];
  if (!dayLog.supplementedNutrientIds.includes(targetId)) {
    dayLog.supplementedNutrientIds.push(targetId);
  }
  const ulPortion = resolveSupplementUlPortion({
    targetId,
    supplementMeta,
    multiplier,
    fallbackVal: val,
  });
  addRecordValue(ensureRecord(dayLog, "addedOrSupplementTotals"), targetId, ulPortion);
};
export const recordExtractedMicros = ({
  dayLog,
  extractedEntries,
  hasAdditionalList,
  isExplicitSupplement,
  supplementMeta,
  multiplier,
  hasExplicitRetinolSource,
  foodRetinolMcg,
}: RecordExtractedMicrosContext): void => {
  if (extractedEntries.length === 0 && !hasAdditionalList) return;

  dayLog.hasMicronutrientData = true;
  if (isExplicitSupplement) {
    dayLog.hasSupplementData = true;
  } else {
    dayLog.hasFoodMicronutrientData = true;
    dayLog.foodsWithMicroDataCount = (dayLog.foodsWithMicroDataCount ?? 0) + 1;
  }

  if (hasExplicitRetinolSource) {
    dayLog.hasRetinolAssayData = true;
    dayLog.preformedRetinolMcg =
      (dayLog.preformedRetinolMcg ?? 0) + foodRetinolMcg;
  }

  for (const [targetId, val] of extractedEntries) {
    addRecordValue(dayLog.micronutrientTotals, targetId, val);
    if (!isExplicitSupplement) {
      addRecordValue(ensureRecord(dayLog, "foodMicronutrientTotals"), targetId, val);
      continue;
    }
    recordSupplementMicro({
      dayLog,
      targetId,
      val,
      supplementMeta,
      multiplier,
    });
  }
};
