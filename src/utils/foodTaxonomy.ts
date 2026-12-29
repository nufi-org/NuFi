/**
 * Decoupled Food Taxonomy, USDA Record Intent Gate, Lightweight Branded Schema,
 * and Cognitive-Load-Aware Display-Name Utilities (Phase 1).
 *
 * Strictly pure TypeScript (Android / iOS / Web compatible, zero external
 * server or network dependencies). Never mutates raw USDA descriptions,
 * `fdcId`, or search aliases.
 */

export const TAXONOMY_VERSION = "2026.12.p1";

export const REF_FAO_NOVA_2019 = "FAO 2019 (Monteiro et al.)";
export const REF_FAO_WHO_FRAMEWORK = "FAO 2019 (Monteiro et al.) / WHO 2023";
export const REF_FAO_USDA_FRAMEWORK = "FAO 2019 (Monteiro et al.) / USDA";
export const REF_WHO_2023 = "WHO 2023";

export type UsdaDataType =
  | "foundation"
  | "sr_legacy"
  | "fndds"
  | "branded"
  | "local_catalog"
  | "custom_user"
  | "unknown";

export type PreparationOrigin =
  | "homemade"
  | "whole_or_minimal"
  | "commercial_standard"
  | "commercial_ultra_processed"
  | "unknown_origin";

export type RecordGroundingStatus =
  | "verified_item"
  | "low_confidence"
  | "ambiguous"
  | "unverified_item"
  | "needs_ingredient_check";

export type UpfAdditiveFlag =
  | "modified_starch"
  | "guar_gum"
  | "xanthan_gum"
  | "carrageenan"
  | "polysorbate"
  | "maltodextrin"
  | "artificial_flavor"
  | "artificial_color"
  | "high_fructose_syrup"
  | "hydrogenated_oil"
  | "stabilizer"
  | "emulsifier"
  | "preservative"
  | "non_nutritive_sweetener";

export interface NormalizedBrandedFoodRecord {
  fdcId: number | null;
  dataType: UsdaDataType;
  brandOwner: string | null;
  ingredientsSummary: string | null;
  upfAdditiveFlags: UpfAdditiveFlag[];
  groundingStatus: RecordGroundingStatus;
  preparationOrigin: PreparationOrigin;
  novaGroup: 1 | 2 | 3 | 4 | null;
  suppressVerifiedBadge: boolean;
  referenceCitation: string | null;
  taxonomyVersion: string;
}

export interface FoodRecordIntentInput {
  fdcId?: number | null;
  dataType?: UsdaDataType | string | null;
  description: string;
  foodCategoryId?: number;
  brandOwner?: string | null;
  ingredients?: string | null;
  hasNutrientData?: boolean;
  nutrientCompletenessCount?: number;
}

export interface FoodRecordIntentResult {
  dataType: UsdaDataType;
  novaGroup: 1 | 2 | 3 | 4 | null;
  preparationOrigin: PreparationOrigin;
  groundingStatus: RecordGroundingStatus;
  suppressVerifiedBadge: boolean;
  upfAdditiveFlags: UpfAdditiveFlag[];
  isLoqOrIncomplete: boolean;
  reasonCode: string;
  referenceCitation: string | null;
  taxonomyVersion: string;
}

const UPF_ADDITIVE_PATTERNS: readonly {
  flag: UpfAdditiveFlag;
  regex: RegExp;
}[] = [
  { flag: "modified_starch", regex: /(modified\s+(?:food\s+)?starch|نشا\s*معدل)/i },
  { flag: "guar_gum", regex: /(guar\s+gum|صمغ\s*الجوار)/i },
  { flag: "xanthan_gum", regex: /(xanthan(?:\s+gum)?|صمغ\s*الزانثان)/i },
  { flag: "carrageenan", regex: /(carrageenan|كاراجينان)/i },
  { flag: "polysorbate", regex: /(polysorbate|بوليسوربات)/i },
  { flag: "maltodextrin", regex: /(maltodextrin|مالتوديكسترين)/i },
  { flag: "artificial_flavor", regex: /(artificial\s+flavou?r|نكهة\s*صناعية)/i },
  { flag: "artificial_color", regex: /(artificial\s+colou?r|لون\s*صناعي|red\s*40|yellow\s*[56]|blue\s*1)/i },
  { flag: "high_fructose_syrup", regex: /(high[\s-]fructose|شراب\s*الذرة\s*عالي\s*الفركتوز)/i },
  { flag: "hydrogenated_oil", regex: /(hydrogenated|مهدرج|مهدرجة)/i },
  { flag: "stabilizer", regex: /(stabilizer|مثبت\s*غذائي|مثبتات)/i },
  { flag: "emulsifier", regex: /(emulsifier|مستحلب|مستحلبات|soy\s+lecithin)/i },
  { flag: "preservative", regex: /(preservative|sodium\s+benzoate|potassium\s+sorbate|مواد\s*حافظة|مادة\s*حافظة)/i },
  { flag: "non_nutritive_sweetener", regex: /(aspartame|sucralose|acesulfame|saccharin|أسبارتام|سكرالوز|ساكارين)/i },
];

const KNOWN_CHAIN_BRAND_REGEX =
  /^(MCDONALD'?S|WENDY'?S|BURGER KING|TACO BELL|KFC|SUBWAY|APPLEBEE'?S|DENNY'?S|T\.G\.I\.\s*FRIDAY'?S|PIZZA HUT|DOMINO'?S|CHICK-FIL-A|PANERA|STARBUCKS|DUNKIN'?|POPEYES|ARBY'?S|CRACKER BARREL|OLIVE GARDEN|CHILI'?S|GERBER|EVIAN|POWERADE|KELLOGG'?S|GENERAL MILLS|QUAKER|KRAFT|HEINZ|CAMPBELL'?S)\b/i;

const CULINARY_INGREDIENT_REGEX =
  /^(sugars?,\s*(?:granulated|brown|powdered|raw|turbinado)|honey|maple\s+syrup|molasses|salt,\s*table|oil,\s*(?:olive|canola|sunflower|avocado|coconut|corn|soybean|vegetable|sesame|peanut)|butter,\s*(?:salted|unsalted|stick|whipped)|ghee|lard|tallow|flour,\s*(?:wheat|pastry|all[\s-]purpose|whole|rice|corn|oat|almond|rye|barley|chickpea|buckwheat|semolina)|cornstarch|vinegar|baking\s+(?:powder|soda)|cocoa,\s*dry\s+powder,\s*unsweetened)/i;

const HOMEMADE_REGEX =
  /(homemade|home[\s-]?made|home[\s-]?prepared|home[\s-]?style|home\s+cooked|cooked\s+at\s+home|air[\s-]?fried|بيتي|منزلي|منزلية|في البيت|صنع منزلي|قلاية هوائية)/i;

const EXPLICIT_UNSWEETENED_REGEX =
  /\b(unsweetened|not\s+sweetened|no\s+sugar(?:\s+added)?|without\s+added\s+sugar|sugar[\s-]?free|100%\s*(?:pure|juice)?)\b/i;

const PURE_JUICE_OR_APPLESAUCE_REGEX =
  /\b(apple|orange|grape|grapefruit|pineapple|cranberry|pomegranate|lemon|lime|tomato|carrot|celery|beet|pear|mango|prune|cherry|blueberry|orange[\s-]grapefruit)\s+(?:juice|sauce)|^applesauce/i;

const UNSWEETENED_PLANT_MILK_REGEX =
  /\b(soy|almond|oat|coconut|rice|cashew|hemp|pea)\s+milk\b/i;

const PLAIN_COTTAGE_CHEESE_REGEX =
  /(cottage\s+cheese|جبن\s*قريش|جبنة\s*قريش|قريش)/i;

const COTTAGE_WITH_DESSERT_REGEX =
  /(gelatin\s+dessert|with\s+fruit|flavored|sweetened)/i;

const POTATO_FRIES_REGEX =
  /(french\s+fries|french\s+fried|fried\s+potato(?:es)?|\bfries\b|بطاطس\s*مقلية|بطاطا\s*مقلية|بطاطس\s*محمرة|بطاطا\s*محمرة)/i;

const COMMERCIAL_FROZEN_OR_RESTAURANT_REGEX =
  /\b(fast\s+food|restaurant|frozen|drive[\s-]?thru|take[\s-]?out|pre[\s-]?packaged|prepackaged|packaged|deli\s+meat|chain|as\s+purchased|salt\s+added\s+in\s+processing|ready\s+to\s+drink|bottled|canned|جاهز|مجمد|مجمدة|مطعم|وجبة سريعة|فاست فود|معبأ|معلب)\b/i;

const CURED_OR_PROCESSED_MEAT_CAT = 7;
const SWEETS_CAT = 19;
const FAST_FOODS_CAT = 21;
const RESTAURANT_CAT = 25;
const BRANDED_CAT = 26;
const WHOLE_COMMODITY_CATS = new Set([1, 2, 5, 9, 11, 12, 15, 16]);
const BEVERAGE_CAT = 14;
const BAKED_CAT = 18;
const SNACKS_CAT = 23;

const RAW_OR_MINIMAL_QUALIFIER_REGEX =
  /\b(raw|fresh|dried|frozen|boiled|steamed|grilled|roasted|baked|broiled|poached|plain|unsweetened|not\s+sweetened|whole|skim|nonfat|low[\s-]?fat|fat[\s-]?free|homemade|home[\s-]?prepared)\b/i;

const COMMERCIAL_NOISE_PATTERNS: readonly RegExp[] = [
  /\(includes foods for usda'?s food distribution program\)/gi,
  /\(usda commodity\)/gi,
  /,\s*(?:with|without)\s+added\s+(?:ascorbic\s+acid|vitamins?|calcium|potassium)/gi,
  /,\s*without\s+added\s+ascorbic\s+acid/gi,
  /,\s*all\s+types/gi,
  /,\s*salt\s+not\s+added\s+in\s+processing/gi,
  /,\s*salt\s+added\s+in\s+processing/gi,
  /,\s*diluted\s+with\s+\d+\s+volume\s+water/gi,
  /,\s*solids\s+and\s+liquids/gi,
  /,\s*drained\s+solids/gi,
  /,\s*unprepared/gi,
  /,\s*as\s+purchased/gi,
  /,\s*not\s+otherwise\s+specified/gi,
  /,\s*nfs\b/gi,
  /,\s*ns\s+as\s+to\s+[^,]+/gi,
  /,\s*separable\s+lean\s+only/gi,
  /,\s*trimmed\s+to\s+[^,]+/gi,
  /,\s*canned\s+or\s+bottled/gi,
  /,\s*ready\s+to\s+drink/gi,
  /,\s*shelf\s+stable/gi,
  /,\s*refrigerated/gi,
  /,\s*unenriched,\s*unbleached/gi,
  /,\s*enriched,\s*bleached/gi,
];

const CRITICAL_QUALIFIER_PRIORITY: readonly {
  test: RegExp;
  labelEn: string;
  labelAr: string;
}[] = [
  { test: /\b100%\b/i, labelEn: "100%", labelAr: "100%" },
  { test: /\b(unsweetened|not\s+sweetened|no\s+sugar)\b/i, labelEn: "unsweetened", labelAr: "غير محلى" },
  { test: /\b(homemade|home[\s-]?made|home[\s-]?prepared|بيتي|منزلي)\b/i, labelEn: "homemade", labelAr: "منزلي" },
  { test: /\b(plain|سادة)\b/i, labelEn: "plain", labelAr: "سادة" },
  { test: /\b(raw|نيء)\b/i, labelEn: "raw", labelAr: "نيء" },
  { test: /\b(grilled|مشوي)\b/i, labelEn: "grilled", labelAr: "مشوي" },
  { test: /\b(boiled|مسلوق)\b/i, labelEn: "boiled", labelAr: "مسلوق" },
  { test: /\b(baked|مخبوز)\b/i, labelEn: "baked", labelAr: "مخبوز" },
  { test: /\b(roasted|محمص)\b/i, labelEn: "roasted", labelAr: "محمص" },
  { test: /\b(steamed|على البخار)\b/i, labelEn: "steamed", labelAr: "على البخار" },
  { test: /\b(frozen|مجمد)\b/i, labelEn: "frozen", labelAr: "مجمد" },
  { test: /\b(nonfat|fat[\s-]?free|skim|خالي الدسم)\b/i, labelEn: "nonfat", labelAr: "خالي الدسم" },
  { test: /\b(low[\s-]?fat|قليل الدسم)\b/i, labelEn: "low-fat", labelAr: "قليل الدسم" },
];

const USDA_DATA_TYPE_ALIASES: Readonly<Record<string, UsdaDataType>> = {
  foundation: "foundation",
  sr_legacy: "sr_legacy",
  "sr legacy": "sr_legacy",
  fndds: "fndds",
  survey: "fndds",
  "survey (fndds)": "fndds",
  branded: "branded",
  "branded food products": "branded",
  local_catalog: "local_catalog",
  local: "local_catalog",
  addon: "local_catalog",
  addon_food: "local_catalog",
  extensions: "local_catalog",
  custom_user: "custom_user",
  custom: "custom_user",
};

export const normalizeUsdaDataType = (
  rawSource?: string | null,
  foodCategoryId?: number,
): UsdaDataType => {
  if (foodCategoryId === BRANDED_CAT) return "branded";
  const normalized = (rawSource ?? "").trim().toLowerCase();
  return USDA_DATA_TYPE_ALIASES[normalized] ?? "unknown";
};
export const extractUpfAdditiveFlags = (
  ingredientsText?: string | null,
): UpfAdditiveFlag[] => {
  const text = (ingredientsText ?? "").trim();
  if (!text) return [];
  const flags: UpfAdditiveFlag[] = [];
  for (const { flag, regex } of UPF_ADDITIVE_PATTERNS) {
    if (regex.test(text) && !flags.includes(flag)) {
      flags.push(flag);
    }
  }
  return flags;
};

export const detectBrandOwnerFromDescription = (
  rawName?: string | null,
): string | null => {
  const trimmed = (rawName ?? "").trim();
  if (!trimmed) return null;
  const match = trimmed.match(KNOWN_CHAIN_BRAND_REGEX);
  if (match) return match[1].trim();
  // Detect uppercase leading brand prefix followed by comma, e.g. "BRAND NAME, item"
  const upperPrefix = trimmed.match(/^([A-Z][A-Z0-9'&.\-\s]{2,24}),\s+/);
  if (upperPrefix && upperPrefix[1] === upperPrefix[1].toUpperCase()) {
    const candidate = upperPrefix[1].trim();
    if (!/^(USDA|NFS|RAW|COOKED|FROZEN|CANNED|DRY|FRESH|SWEET|WHITE|RED|BLACK|BROWN|GREEN)$/.test(candidate)) {
      return candidate;
    }
  }
  return null;
};

const hasNegativeSweetenedContext = (text: string): boolean =>
  EXPLICIT_UNSWEETENED_REGEX.test(text);

const isUnsweetenedFruitOrJuice = ({
  description,
  categoryId,
}: {
  description: string;
  categoryId?: number;
}): boolean => {
  if (!hasNegativeSweetenedContext(description)) return false;
  if (PURE_JUICE_OR_APPLESAUCE_REGEX.test(description)) return true;
  return categoryId === 9;
};

const isPlainOrMinimallyProcessedFruitVegOrJuice = (
  description: string,
  categoryId?: number,
): boolean => {
  if (isUnsweetenedFruitOrJuice({ description, categoryId })) return true;
  if (!hasNegativeSweetenedContext(description)) return false;
  return UNSWEETENED_PLANT_MILK_REGEX.test(description);
};

/**
 * USDA Record Intent & Data-Quality Gate.
 *
 * Rules:
 * - `foundation` / `sr_legacy`: reference/commodity basis; NEVER auto-label NOVA 4.
 * - `fndds`: composite/survey basis; check implied preparation assumptions before assignment.
 * - `branded` / commercial: inspect `ingredients` for UPF markers. If missing/empty,
 *   return `needs_ingredient_check` and suppress verified badges — NEVER default to NOVA 4.
 */
interface IntentDecision {
  novaGroup: 1 | 2 | 3 | 4 | null;
  preparationOrigin: PreparationOrigin;
  groundingStatus: RecordGroundingStatus;
  suppressVerifiedBadge: boolean;
  reasonCode: string;
  referenceCitation: string | null;
  upfAdditiveFlags?: UpfAdditiveFlag[];
}

interface IntentEvaluationContext {
  dataType: UsdaDataType;
  description: string;
  categoryId?: number;
  detectedBrand: string | null;
  upfAdditiveFlags: UpfAdditiveFlag[];
  hasIngredients: boolean;
  isLoqOrIncomplete: boolean;
  isHomemade: boolean;
  isCommercial: boolean;
}

const buildIntentResult = ({
  dataType,
  isLoqOrIncomplete,
  decision,
}: {
  dataType: UsdaDataType;
  isLoqOrIncomplete: boolean;
  decision: IntentDecision;
}): FoodRecordIntentResult => ({
  dataType,
  novaGroup: decision.novaGroup,
  preparationOrigin: decision.preparationOrigin,
  groundingStatus: decision.groundingStatus,
  suppressVerifiedBadge: decision.suppressVerifiedBadge,
  upfAdditiveFlags: decision.upfAdditiveFlags ?? [],
  isLoqOrIncomplete,
  reasonCode: decision.reasonCode,
  referenceCitation: decision.referenceCitation,
  taxonomyVersion: TAXONOMY_VERSION,
});

const resolveUnknownOrHomemadeOrigin = ({
  isHomemade,
  isCommercial,
}: {
  isHomemade: boolean;
  isCommercial: boolean;
}): PreparationOrigin => {
  if (isHomemade) return "homemade";
  if (isCommercial) return "commercial_standard";
  return "unknown_origin";
};

const isCommercialContext = ({
  dataType,
  detectedBrand,
  categoryId,
  description,
}: {
  dataType: UsdaDataType;
  detectedBrand: string | null;
  categoryId?: number;
  description: string;
}): boolean => {
  if (dataType === "branded") return true;
  if (Boolean(detectedBrand)) return true;
  if (categoryId === BRANDED_CAT) return true;
  if (categoryId === RESTAURANT_CAT) return true;
  if (categoryId === FAST_FOODS_CAT) return true;
  return COMMERCIAL_FROZEN_OR_RESTAURANT_REGEX.test(description);
};

const isBrandedMissingIngredients = ({
  dataType,
  detectedBrand,
  hasIngredients,
}: {
  dataType: UsdaDataType;
  detectedBrand: string | null;
  hasIngredients: boolean;
}): boolean => {
  if (dataType === "branded") return true;
  if (!detectedBrand) return false;
  return !hasIngredients;
};

const evaluateCottageCheese = ({
  description,
}: {
  description: string;
}): IntentDecision | undefined => {
  if (!PLAIN_COTTAGE_CHEESE_REGEX.test(description)) return undefined;
  if (COTTAGE_WITH_DESSERT_REGEX.test(description)) {
    return {
      novaGroup: null,
      preparationOrigin: "commercial_standard",
      groundingStatus: "needs_ingredient_check",
      suppressVerifiedBadge: true,
      reasonCode: "fndds_cottage_cheese_with_dessert_needs_check",
      referenceCitation: REF_FAO_NOVA_2019,
    };
  }
  return {
    novaGroup: 3,
    preparationOrigin: "commercial_standard",
    groundingStatus: "ambiguous",
    suppressVerifiedBadge: false,
    reasonCode: "plain_cottage_cheese_nova_3_context",
    referenceCitation: REF_FAO_NOVA_2019,
  };
};

const evaluatePotatoFries = ({
  isHomemade,
  isCommercial,
}: {
  isHomemade: boolean;
  isCommercial: boolean;
}): IntentDecision => {
  if (isHomemade && !isCommercial) {
    return {
      novaGroup: 1,
      preparationOrigin: "homemade",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      reasonCode: "homemade_fried_potatoes",
      referenceCitation: REF_FAO_WHO_FRAMEWORK,
    };
  }
  if (isCommercial) {
    return {
      novaGroup: null,
      preparationOrigin: "commercial_standard",
      groundingStatus: "needs_ingredient_check",
      suppressVerifiedBadge: true,
      reasonCode: "commercial_fries_missing_ingredients",
      referenceCitation: REF_FAO_WHO_FRAMEWORK,
    };
  }
  return {
    novaGroup: null,
    preparationOrigin: "unknown_origin",
    groundingStatus: "ambiguous",
    suppressVerifiedBadge: true,
    reasonCode: "unspecified_fries_origin_ambiguous",
    referenceCitation: REF_FAO_NOVA_2019,
  };
};

const COMMODITY_PROCESSED_CATEGORIES = new Set([
  CURED_OR_PROCESSED_MEAT_CAT,
  SWEETS_CAT,
  FAST_FOODS_CAT,
  BAKED_CAT,
  SNACKS_CAT,
  RESTAURANT_CAT,
]);

const PROCESSED_COMMODITY_REGEX =
  /\b(bologna|frankfurter|sausage|salami|pepperoni|lunchmeat|luncheon|bacon|cookie|cookies|candy|soda|cola|sweetened\s+condensed|deli\s+meat)\b/i;

const FNDDS_PROCESSED_REGEX =
  /\b(nfs|not\s+specified|pizza|burger|sandwich|chips|cookie|cake|donut|soda|cola|sweetened)\b/i;

const isLikelyProcessedCommodity = ({
  categoryId,
  description,
}: {
  categoryId?: number;
  description: string;
}): boolean => {
  if (categoryId === undefined) return PROCESSED_COMMODITY_REGEX.test(description);
  if (COMMODITY_PROCESSED_CATEGORIES.has(categoryId)) return true;
  return PROCESSED_COMMODITY_REGEX.test(description);
};

const isWholeCommodityContext = ({
  categoryId,
  isCommercial,
}: {
  categoryId?: number;
  isCommercial: boolean;
}): boolean => {
  if (categoryId === undefined) return false;
  if (isCommercial) return false;
  return WHOLE_COMMODITY_CATS.has(categoryId);
};

const isFnddsComposite = ({
  categoryId,
  description,
}: {
  categoryId?: number;
  description: string;
}): boolean => {
  if (categoryId === BEVERAGE_CAT) return true;
  if (isLikelyProcessedCommodity({ categoryId, description })) return true;
  return FNDDS_PROCESSED_REGEX.test(description);
};

const evaluateCommodityContext = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): IntentDecision => {
  if (
    isLikelyProcessedCommodity({
      categoryId: ctx.categoryId,
      description: ctx.description,
    })
  ) {
    return {
      novaGroup: null,
      preparationOrigin: "commercial_standard",
      groundingStatus: "needs_ingredient_check",
      suppressVerifiedBadge: true,
      reasonCode: "commodity_processed_missing_ingredients_no_auto_nova4",
      referenceCitation: REF_FAO_NOVA_2019,
    };
  }
  if (
    isWholeCommodityContext({
      categoryId: ctx.categoryId,
      isCommercial: ctx.isCommercial,
    })
  ) {
    return {
      novaGroup: 1,
      preparationOrigin: "whole_or_minimal",
      groundingStatus: ctx.isLoqOrIncomplete
        ? "low_confidence"
        : "verified_item",
      suppressVerifiedBadge: false,
      reasonCode: "commodity_whole_food_nova_1",
      referenceCitation: REF_FAO_USDA_FRAMEWORK,
    };
  }
  return {
    novaGroup: null,
    preparationOrigin: resolveUnknownOrHomemadeOrigin({
      isHomemade: ctx.isHomemade,
      isCommercial: ctx.isCommercial,
    }),
    groundingStatus: ctx.isCommercial
      ? "needs_ingredient_check"
      : "ambiguous",
    suppressVerifiedBadge: ctx.isCommercial,
    reasonCode: "commodity_context_dependent",
    referenceCitation: REF_FAO_NOVA_2019,
  };
};

const evaluateFnddsContext = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): IntentDecision => {
  const isComposite = isFnddsComposite({
    categoryId: ctx.categoryId,
    description: ctx.description,
  });
  if (isComposite && !hasNegativeSweetenedContext(ctx.description)) {
    return {
      novaGroup: null,
      preparationOrigin: resolveUnknownOrHomemadeOrigin({
        isHomemade: ctx.isHomemade,
        isCommercial: ctx.isCommercial,
      }),
      groundingStatus: "needs_ingredient_check",
      suppressVerifiedBadge: true,
      reasonCode: "fndds_composite_missing_ingredients",
      referenceCitation: REF_FAO_NOVA_2019,
    };
  }
  const isMinimalWhole =
    isWholeCommodityContext({
      categoryId: ctx.categoryId,
      isCommercial: ctx.isCommercial,
    }) && RAW_OR_MINIMAL_QUALIFIER_REGEX.test(ctx.description);
  if (isMinimalWhole) {
    return {
      novaGroup: 1,
      preparationOrigin: resolveUnknownOrHomemadeOrigin({
        isHomemade: ctx.isHomemade,
        isCommercial: false,
      }),
      groundingStatus: ctx.isLoqOrIncomplete
        ? "low_confidence"
        : "verified_item",
      suppressVerifiedBadge: false,
      reasonCode: "fndds_minimally_processed_item",
      referenceCitation: REF_FAO_USDA_FRAMEWORK,
    };
  }
  return {
    novaGroup: null,
    preparationOrigin: ctx.isHomemade ? "homemade" : "unknown_origin",
    groundingStatus: "ambiguous",
    suppressVerifiedBadge: true,
    reasonCode: "fndds_survey_prep_ambiguous",
    referenceCitation: REF_FAO_NOVA_2019,
  };
};

const isCommodityDataType = ({
  dataType,
}: {
  dataType: UsdaDataType;
}): boolean => {
  if (dataType === "foundation") return true;
  if (dataType === "sr_legacy") return true;
  return dataType === "local_catalog";
};

const isCulinaryIngredient = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): boolean => {
  if (ctx.isCommercial) return false;
  return CULINARY_INGREDIENT_REGEX.test(ctx.description);
};

const resolveIngredientDecision = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): IntentDecision | undefined => {
  if (ctx.upfAdditiveFlags.length > 0) {
    return {
      novaGroup: 4,
      preparationOrigin: "commercial_ultra_processed",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      upfAdditiveFlags: ctx.upfAdditiveFlags,
      reasonCode: "verified_upf_additives_in_ingredients",
      referenceCitation: REF_FAO_WHO_FRAMEWORK,
    };
  }
  if (isBrandedMissingIngredients(ctx)) {
    return {
      novaGroup: null,
      preparationOrigin: ctx.detectedBrand
        ? "commercial_standard"
        : "unknown_origin",
      groundingStatus: "needs_ingredient_check",
      suppressVerifiedBadge: true,
      reasonCode: "branded_or_chain_missing_ingredients",
      referenceCitation: REF_FAO_NOVA_2019,
    };
  }
  if (isCulinaryIngredient({ ctx })) {
    return {
      novaGroup: 2,
      preparationOrigin: "whole_or_minimal",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      reasonCode: "culinary_ingredient_nova_2",
      referenceCitation: REF_FAO_USDA_FRAMEWORK,
    };
  }
  return evaluateCottageCheese({ description: ctx.description });
};

const resolveSpecialFoodDecision = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): IntentDecision | undefined => {
  if (
    isPlainOrMinimallyProcessedFruitVegOrJuice(
      ctx.description,
      ctx.categoryId,
    )
  ) {
    return {
      novaGroup: 1,
      preparationOrigin: "whole_or_minimal",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      reasonCode: "unsweetened_minimally_processed_item",
      referenceCitation: REF_FAO_WHO_FRAMEWORK,
    };
  }
  if (POTATO_FRIES_REGEX.test(ctx.description)) {
    return evaluatePotatoFries({
      isHomemade: ctx.isHomemade,
      isCommercial: ctx.isCommercial,
    });
  }
  return undefined;
};

const resolveSourceTypeDecision = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): IntentDecision => {
  if (isCommodityDataType({ dataType: ctx.dataType })) {
    return evaluateCommodityContext({ ctx });
  }
  if (ctx.dataType === "fndds") {
    return evaluateFnddsContext({ ctx });
  }
  return {
    novaGroup: null,
    preparationOrigin: ctx.isHomemade ? "homemade" : "unknown_origin",
    groundingStatus: "unverified_item",
    suppressVerifiedBadge: true,
    reasonCode: "unverified_missing_source_metadata",
    referenceCitation: null,
  };
};

const resolveIntentDecision = ({
  ctx,
}: {
  ctx: IntentEvaluationContext;
}): IntentDecision => {
  const ingredientDecision = resolveIngredientDecision({ ctx });
  if (ingredientDecision) return ingredientDecision;
  const specialDecision = resolveSpecialFoodDecision({ ctx });
  if (specialDecision) return specialDecision;
  return resolveSourceTypeDecision({ ctx });
};
export const evaluateFoodRecordIntent = (
  input: FoodRecordIntentInput,
): FoodRecordIntentResult => {
  const description = (input.description ?? "").trim();
  const ingredients = (input.ingredients ?? "").trim();
  const combined = `${description} ${ingredients}`.trim();
  const dataType = normalizeUsdaDataType(input.dataType, input.foodCategoryId);
  const categoryId = input.foodCategoryId;
  const detectedBrand =
    input.brandOwner?.trim() || detectBrandOwnerFromDescription(description);
  const upfAdditiveFlags = extractUpfAdditiveFlags(ingredients);
  const hasIngredients = ingredients.length > 0;
  const isLoqOrIncomplete =
    typeof input.nutrientCompletenessCount === "number" &&
    input.nutrientCompletenessCount < 5;
  const isHomemade = HOMEMADE_REGEX.test(combined);
  const isCommercial = isCommercialContext({
    dataType,
    detectedBrand,
    categoryId,
    description,
  });
  const ctx: IntentEvaluationContext = {
    dataType,
    description,
    categoryId,
    detectedBrand,
    upfAdditiveFlags,
    hasIngredients,
    isLoqOrIncomplete,
    isHomemade,
    isCommercial,
  };
  const decision = resolveIntentDecision({ ctx });
  return buildIntentResult({ dataType, isLoqOrIncomplete, decision });
};
/**
 * Builds a minimal, normalized record for commercial/branded items strictly
 * from local or user-provided data (NO raw USDA blobs, NO external server).
 */
export const normalizeBrandedFoodRecord = (input: {
  fdcId?: number | null;
  dataType?: UsdaDataType | string | null;
  description: string;
  foodCategoryId?: number;
  brandOwner?: string | null;
  ingredients?: string | null;
}): NormalizedBrandedFoodRecord => {
  const intent = evaluateFoodRecordIntent({
    fdcId: input.fdcId,
    dataType: input.dataType ?? "branded",
    description: input.description,
    foodCategoryId: input.foodCategoryId,
    brandOwner: input.brandOwner,
    ingredients: input.ingredients,
  });

  const cleanIngredients = (input.ingredients ?? "").trim();
  const ingredientsSummary = cleanIngredients
    ? cleanIngredients.slice(0, 220)
    : null;
  const brandOwner =
    input.brandOwner?.trim() || detectBrandOwnerFromDescription(input.description);

  return {
    fdcId: typeof input.fdcId === "number" ? input.fdcId : null,
    dataType: intent.dataType,
    brandOwner,
    ingredientsSummary,
    upfAdditiveFlags: intent.upfAdditiveFlags,
    groundingStatus: intent.groundingStatus,
    preparationOrigin: intent.preparationOrigin,
    novaGroup: intent.novaGroup,
    suppressVerifiedBadge: intent.suppressVerifiedBadge,
    referenceCitation: intent.referenceCitation,
    taxonomyVersion: TAXONOMY_VERSION,
  };
};

/**
 * Deterministic, cognitive-load-aware display-name formatter.
 * Preserves raw USDA descriptions, `fdcId`, and aliases untouched elsewhere
 * so search recall never regresses.
 *
 * Keeps: core food name + at most 1 critical qualifier (e.g. `100%`, `unsweetened`,
 * `plain`, `raw`) + optional `brandOwner` when disambiguating.
 * Strips: lab/program noise and marketing/health-halo adjectives.
 */
const normalizeDisplayNoise = ({
  rawName,
}: {
  rawName: string;
}): string => {
  let cleaned = rawName;
  for (const pattern of COMMERCIAL_NOISE_PATTERNS) {
    cleaned = cleaned.replace(pattern, "");
  }
  cleaned = cleaned
    .replace(/\s+/g, " ")
    .replace(/,\s*,+/g, ",")
    .replace(/\(\s*\)/g, "")
    .trim();
  while (cleaned.startsWith(",")) cleaned = cleaned.slice(1).trimStart();
  while (cleaned.endsWith(",")) cleaned = cleaned.slice(0, -1).trimEnd();
  return cleaned;
};

const extractBrandPrefix = ({
  cleaned,
  detectedBrand,
  brandOwner,
}: {
  cleaned: string;
  detectedBrand: string | null;
  brandOwner?: string | null;
}): { body: string; brandPrefix: string | null } => {
  if (!detectedBrand) return { body: cleaned, brandPrefix: null };
  const brandEsc = detectedBrand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefixRe = new RegExp(`^${brandEsc},?\\s+`, "i");
  if (prefixRe.test(cleaned)) {
    return {
      body: cleaned.replace(prefixRe, "").trim(),
      brandPrefix: detectedBrand,
    };
  }
  const trimmedOwner = brandOwner?.trim();
  if (trimmedOwner) {
    return { body: cleaned, brandPrefix: trimmedOwner };
  }
  return { body: cleaned, brandPrefix: null };
};

const COMPOUND_CORE_SECOND_PART_REGEX =
  /^(french\s+fried|french\s+fries|breast|thigh|wing|drumstick|ground|fillet|juice|white|dark|sweet)$/i;

const resolveCorePart = ({
  parts,
}: {
  parts: string[];
}): { core: string; qualifierStartIndex: number } => {
  if (parts.length < 2) {
    return { core: parts[0], qualifierStartIndex: 1 };
  }
  if (!COMPOUND_CORE_SECOND_PART_REGEX.test(parts[1])) {
    return { core: parts[0], qualifierStartIndex: 1 };
  }
  return {
    core: `${parts[0]}, ${parts[1]}`,
    qualifierStartIndex: 2,
  };
};

const pickCriticalQualifier = ({
  restJoined,
  core,
  isAr,
}: {
  restJoined: string;
  core: string;
  isAr: boolean;
}): string | null => {
  if (!restJoined) return null;
  for (const q of CRITICAL_QUALIFIER_PRIORITY) {
    const matchesRest = q.test.test(restJoined);
    if (!matchesRest) continue;
    if (q.test.test(core)) continue;
    return isAr ? q.labelAr : q.labelEn;
  }
  return null;
};

export const formatConciseDisplayName = (input: {
  rawName: string;
  dataType?: UsdaDataType | string | null;
  brandOwner?: string | null;
  language?: "en" | "ar" | string;
}): string => {
  const original = (input.rawName ?? "").trim();
  if (!original) return "";

  const isAr = (input.language ?? "en").toLowerCase().startsWith("ar");
  const detectedBrand =
    input.brandOwner?.trim() || detectBrandOwnerFromDescription(original);
  const cleaned = normalizeDisplayNoise({ rawName: original });
  if (!cleaned) return original;

  const { body, brandPrefix } = extractBrandPrefix({
    cleaned,
    detectedBrand,
    brandOwner: input.brandOwner,
  });
  const parts = body
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return original;

  const { core, qualifierStartIndex } = resolveCorePart({ parts });
  const restJoined = parts.slice(qualifierStartIndex).join(", ");
  const chosenQualifier = pickCriticalQualifier({
    restJoined,
    core,
    isAr,
  });
  const base = chosenQualifier ? `${core} (${chosenQualifier})` : core;
  if (brandPrefix) {
    return `${base} — ${brandPrefix}`;
  }
  return base;
};
/**
 * Idempotent cache invalidation helper for versioned food lookup/evaluation caches.
 * Running it repeatedly after eviction performs 0 mutations and returns 0.
 */
export const invalidateVersionedCache = <
  T extends { taxonomyVersion?: string },
>(
  cache: Map<string, T>,
  currentVersion: string = TAXONOMY_VERSION,
): number => {
  let evicted = 0;
  for (const [key, entry] of cache.entries()) {
    if (entry.taxonomyVersion !== currentVersion) {
      cache.delete(key);
      evicted += 1;
    }
  }
  return evicted;
};
