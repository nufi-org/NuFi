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

export const normalizeUsdaDataType = (
  rawSource?: string | null,
  foodCategoryId?: number,
): UsdaDataType => {
  if (foodCategoryId === BRANDED_CAT) return "branded";
  const normalized = (rawSource ?? "").trim().toLowerCase();
  if (normalized === "foundation") return "foundation";
  if (normalized === "sr_legacy" || normalized === "sr legacy") return "sr_legacy";
  if (normalized === "fndds" || normalized === "survey" || normalized === "survey (fndds)") {
    return "fndds";
  }
  if (normalized === "branded" || normalized === "branded food products") return "branded";
  if (normalized === "local_catalog" || normalized === "local") return "local_catalog";
  if (normalized === "addon" || normalized === "addon_food" || normalized === "extensions") {
    return "local_catalog";
  }
  if (normalized === "custom_user" || normalized === "custom") return "custom_user";
  return "unknown";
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

const isPlainOrMinimallyProcessedFruitVegOrJuice = (
  description: string,
  categoryId?: number,
): boolean => {
  const isUnsweetened = hasNegativeSweetenedContext(description);
  if (isUnsweetened && (PURE_JUICE_OR_APPLESAUCE_REGEX.test(description) || categoryId === 9)) {
    return true;
  }
  if (isUnsweetened && UNSWEETENED_PLANT_MILK_REGEX.test(description)) {
    return true;
  }
  return false;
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
export const evaluateFoodRecordIntent = (
  input: FoodRecordIntentInput,
): FoodRecordIntentResult => {
  const description = (input.description ?? "").trim();
  const ingredients = (input.ingredients ?? "").trim();
  const combined = `${description} ${ingredients}`.trim();
  const dataType = normalizeUsdaDataType(input.dataType, input.foodCategoryId);
  const categoryId = input.foodCategoryId;
  const detectedBrand = input.brandOwner?.trim() || detectBrandOwnerFromDescription(description);
  const upfAdditiveFlags = extractUpfAdditiveFlags(ingredients);
  const hasIngredients = ingredients.length > 0;
  const hasVerifiedUpfAdditives = upfAdditiveFlags.length > 0;
  const isLoqOrIncomplete =
    typeof input.nutrientCompletenessCount === "number" &&
    input.nutrientCompletenessCount < 5;

  const isHomemade = HOMEMADE_REGEX.test(combined);
  const isCommercial =
    dataType === "branded" ||
    Boolean(detectedBrand) ||
    categoryId === BRANDED_CAT ||
    categoryId === RESTAURANT_CAT ||
    categoryId === FAST_FOODS_CAT ||
    COMMERCIAL_FROZEN_OR_RESTAURANT_REGEX.test(description);

  // Explicit UPF additive evidence from user/local ingredients list
  if (hasVerifiedUpfAdditives) {
    return {
      dataType,
      novaGroup: 4,
      preparationOrigin: "commercial_ultra_processed",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      upfAdditiveFlags,
      isLoqOrIncomplete,
      reasonCode: "verified_upf_additives_in_ingredients",
      referenceCitation: REF_FAO_WHO_FRAMEWORK,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Branded / commercial items without ingredients MUST be marked needs_ingredient_check
  // and NEVER forced into NOVA 4 or "verified"
  if (dataType === "branded" || (Boolean(detectedBrand) && !hasIngredients)) {
    return {
      dataType,
      novaGroup: null,
      preparationOrigin: detectedBrand ? "commercial_standard" : "unknown_origin",
      groundingStatus: "needs_ingredient_check",
      suppressVerifiedBadge: true,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "branded_or_chain_missing_ingredients",
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Culinary ingredients (NOVA 2): granulated sugar, plain flour, oils, honey, salt, unsweetened cocoa
  if (CULINARY_INGREDIENT_REGEX.test(description) && !isCommercial) {
    return {
      dataType,
      novaGroup: 2,
      preparationOrigin: "whole_or_minimal",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "culinary_ingredient_nova_2",
      referenceCitation: REF_FAO_USDA_FRAMEWORK,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Cottage cheese intent check (distinguish plain cottage cheese vs gelatin dessert / fruit variants)
  if (PLAIN_COTTAGE_CHEESE_REGEX.test(description)) {
    if (COTTAGE_WITH_DESSERT_REGEX.test(description)) {
      return {
        dataType,
        novaGroup: null,
        preparationOrigin: "commercial_standard",
        groundingStatus: "needs_ingredient_check",
        suppressVerifiedBadge: true,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "fndds_cottage_cheese_with_dessert_needs_check",
        referenceCitation: REF_FAO_NOVA_2019,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    return {
      dataType,
      novaGroup: 3,
      preparationOrigin: "commercial_standard",
      groundingStatus: "ambiguous",
      suppressVerifiedBadge: false,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "plain_cottage_cheese_nova_3_context",
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Unsweetened 100% fruit juices, unsweetened applesauce, unsweetened frozen fruit, unsweetened plant milk
  if (isPlainOrMinimallyProcessedFruitVegOrJuice(description, categoryId)) {
    return {
      dataType,
      novaGroup: 1,
      preparationOrigin: "whole_or_minimal",
      groundingStatus: "verified_item",
      suppressVerifiedBadge: false,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "unsweetened_minimally_processed_item",
      referenceCitation: REF_FAO_WHO_FRAMEWORK,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Fried potatoes / french fries (decouple homemade vs unspecified vs commercial)
  if (POTATO_FRIES_REGEX.test(description)) {
    if (isHomemade && !isCommercial) {
      return {
        dataType,
        novaGroup: 1,
        preparationOrigin: "homemade",
        groundingStatus: "verified_item",
        suppressVerifiedBadge: false,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "homemade_fried_potatoes",
        referenceCitation: REF_FAO_WHO_FRAMEWORK,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    if (isCommercial) {
      return {
        dataType,
        novaGroup: null,
        preparationOrigin: "commercial_standard",
        groundingStatus: "needs_ingredient_check",
        suppressVerifiedBadge: true,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "commercial_fries_missing_ingredients",
        referenceCitation: REF_FAO_WHO_FRAMEWORK,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    return {
      dataType,
      novaGroup: null,
      preparationOrigin: "unknown_origin",
      groundingStatus: "ambiguous",
      suppressVerifiedBadge: true,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "unspecified_fries_origin_ambiguous",
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Foundation / SR Legacy / Local Catalog commodity basis: NEVER auto-label NOVA 4
  if (dataType === "foundation" || dataType === "sr_legacy" || dataType === "local_catalog") {
    const isLikelyProcessedCommodity =
      categoryId === CURED_OR_PROCESSED_MEAT_CAT ||
      categoryId === SWEETS_CAT ||
      categoryId === FAST_FOODS_CAT ||
      categoryId === BAKED_CAT ||
      categoryId === SNACKS_CAT ||
      categoryId === RESTAURANT_CAT ||
      /\b(bologna|frankfurter|sausage|salami|pepperoni|lunchmeat|luncheon|bacon|cookie|cookies|candy|soda|cola|sweetened\s+condensed|deli\s+meat)\b/i.test(
        description,
      );

    if (isLikelyProcessedCommodity) {
      return {
        dataType,
        novaGroup: null,
        preparationOrigin: "commercial_standard",
        groundingStatus: "needs_ingredient_check",
        suppressVerifiedBadge: true,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "commodity_processed_missing_ingredients_no_auto_nova4",
        referenceCitation: REF_FAO_NOVA_2019,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    if (
      categoryId !== undefined &&
      WHOLE_COMMODITY_CATS.has(categoryId) &&
      !isCommercial
    ) {
      return {
        dataType,
        novaGroup: 1,
        preparationOrigin: "whole_or_minimal",
        groundingStatus: isLoqOrIncomplete ? "low_confidence" : "verified_item",
        suppressVerifiedBadge: false,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "commodity_whole_food_nova_1",
        referenceCitation: REF_FAO_USDA_FRAMEWORK,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    return {
      dataType,
      novaGroup: null,
      preparationOrigin: isHomemade ? "homemade" : isCommercial ? "commercial_standard" : "unknown_origin",
      groundingStatus: isCommercial ? "needs_ingredient_check" : "ambiguous",
      suppressVerifiedBadge: isCommercial,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "commodity_context_dependent",
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Survey (FNDDS): composite/survey basis — check prep assumptions instead of auto-NOVA 4
  if (dataType === "fndds") {
    const isCompositeOrProcessed =
      categoryId === CURED_OR_PROCESSED_MEAT_CAT ||
      categoryId === SWEETS_CAT ||
      categoryId === FAST_FOODS_CAT ||
      categoryId === BAKED_CAT ||
      categoryId === SNACKS_CAT ||
      categoryId === RESTAURANT_CAT ||
      categoryId === BEVERAGE_CAT ||
      /\b(nfs|not\s+specified|pizza|burger|sandwich|chips|cookie|cake|donut|soda|cola|sweetened)\b/i.test(
        description,
      );

    if (isCompositeOrProcessed && !hasNegativeSweetenedContext(description)) {
      return {
        dataType,
        novaGroup: null,
        preparationOrigin: isHomemade ? "homemade" : isCommercial ? "commercial_standard" : "unknown_origin",
        groundingStatus: "needs_ingredient_check",
        suppressVerifiedBadge: true,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "fndds_composite_missing_ingredients",
        referenceCitation: REF_FAO_NOVA_2019,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    if (
      categoryId !== undefined &&
      WHOLE_COMMODITY_CATS.has(categoryId) &&
      RAW_OR_MINIMAL_QUALIFIER_REGEX.test(description) &&
      !isCommercial
    ) {
      return {
        dataType,
        novaGroup: 1,
        preparationOrigin: isHomemade ? "homemade" : "whole_or_minimal",
        groundingStatus: isLoqOrIncomplete ? "low_confidence" : "verified_item",
        suppressVerifiedBadge: false,
        upfAdditiveFlags: [],
        isLoqOrIncomplete,
        reasonCode: "fndds_minimally_processed_item",
        referenceCitation: REF_FAO_USDA_FRAMEWORK,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    return {
      dataType,
      novaGroup: null,
      preparationOrigin: isHomemade ? "homemade" : "unknown_origin",
      groundingStatus: "ambiguous",
      suppressVerifiedBadge: true,
      upfAdditiveFlags: [],
      isLoqOrIncomplete,
      reasonCode: "fndds_survey_prep_ambiguous",
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // Fallback for unknown / custom_user without verified metadata
  return {
    dataType,
    novaGroup: null,
    preparationOrigin: isHomemade ? "homemade" : "unknown_origin",
    groundingStatus: "unverified_item",
    suppressVerifiedBadge: true,
    upfAdditiveFlags: [],
    isLoqOrIncomplete,
    reasonCode: "unverified_missing_source_metadata",
    referenceCitation: null,
    taxonomyVersion: TAXONOMY_VERSION,
  };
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
export const formatConciseDisplayName = (input: {
  rawName: string;
  dataType?: UsdaDataType | string | null;
  brandOwner?: string | null;
  language?: "en" | "ar" | string;
}): string => {
  const original = (input.rawName ?? "").trim();
  if (!original) return "";

  const isAr = (input.language ?? "en").toLowerCase().startsWith("ar");
  const detectedBrand = input.brandOwner?.trim() || detectBrandOwnerFromDescription(original);

  let cleaned = original;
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

  if (!cleaned) return original;

  // If brand prefix is at the front, extract core item part after comma
  let body = cleaned;
  let brandPrefix: string | null = null;
  if (detectedBrand) {
    const brandEsc = detectedBrand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const prefixRe = new RegExp(`^${brandEsc},?\\s+`, "i");
    if (prefixRe.test(body)) {
      brandPrefix = detectedBrand;
      body = body.replace(prefixRe, "").trim();
    } else if (input.brandOwner?.trim()) {
      brandPrefix = input.brandOwner.trim();
    }
  }

  // Split comma-separated USDA descriptor into head + qualifier candidates
  const parts = body
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return original;

  let core = parts[0];
  let qualifierStartIndex = 1;
  if (
    parts.length >= 2 &&
    /^(french\s+fried|french\s+fries|breast|thigh|wing|drumstick|ground|fillet|juice|white|dark|sweet)$/i.test(
      parts[1],
    )
  ) {
    core = `${parts[0]}, ${parts[1]}`;
    qualifierStartIndex = 2;
  }
  let chosenQualifier: string | null = null;

  // Pick at most 1 critical qualifier from remaining segments (deterministic priority)
  const restJoined = parts.slice(qualifierStartIndex).join(", ");
  if (restJoined) {
    for (const q of CRITICAL_QUALIFIER_PRIORITY) {
      if (q.test.test(restJoined) && !q.test.test(core)) {
        chosenQualifier = isAr ? q.labelAr : q.labelEn;
        break;
      }
    }
  }

  const base = chosenQualifier
    ? `${core} (${chosenQualifier})`
    : core;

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
