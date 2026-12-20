import type { Food } from "@/src/screens/home/types";
import {
  TAXONOMY_VERSION,
  detectBrandOwnerFromDescription,
  evaluateFoodRecordIntent,
  extractUpfAdditiveFlags,
  normalizeUsdaDataType,
  type UsdaDataType,
} from "@/src/utils/foodTaxonomy";
import {
  ADVISOR_CONTRACT_VERSIONS,
  RULESET_VERSION,
  SCHEMA_VERSION,
  buildLookupCacheKey,
  invalidateVersionedAdvisorCache,
  isCacheEnvelopeCurrent,
  type AdvisorContractVersions,
} from "./contracts";
import type {
  ExtractedFoodNutrients,
  FoodReferenceLookupProvider,
  FoodReferenceLookupResult,
  GroundingStatus,
  LookupErrorReason,
  MatchConfidence,
  NutrientSourceType,
} from "./types";

/**
 * Authoritative reference citations retrieved and verified for this engine:
 * - FAO (2019), Monteiro et al.: "Ultra-processed foods, diet quality, and health
 *   using the NOVA classification system" (https://www.fao.org)
 * - Open Food Facts / NOVA additive criteria (industrial emulsifiers, gums, modified starches)
 * - WHO (2023 update): Healthy Diet Guidelines — saturated fat <10% energy,
 *   trans fat <1% energy, sodium <2 g/day (https://www.who.int)
 */
export const REF_FAO_NOVA_2019 = "FAO 2019 (Monteiro et al.)";
export const REF_FAO_WHO = "FAO 2019 (Monteiro et al.) / WHO 2023";
export const REF_FAO_USDA = "FAO 2019 (Monteiro et al.) / USDA";
export const REF_WHO_2023 = "WHO 2023";

// USDA Food Group IDs (src/assets/data/usda_metadata.json)
export const WHOLE_FOOD_CATEGORY_IDS = new Set([
  1, // Dairy and Egg Products (filtered for added sugar/cheese nuances below)
  2, // Spices and Herbs
  5, // Poultry Products
  9, // Fruits and Fruit Juices (juices checked by name/fiber)
  11, // Vegetables and Vegetable Products
  12, // Nut and Seed Products
  15, // Finfish and Shellfish Products
  16, // Legumes and Legume Products
]);

export const MODERATE_CATEGORY_IDS = new Set([
  4, // Fats and Oils
  6, // Soups, Sauces, and Gravies
  8, // Breakfast Cereals
  13, // Beef Products
  17, // Lamb, Veal, and Game Products
  20, // Cereal Grains and Pasta
  22, // Meals, Entrees, and Side Dishes
  24, // Native Foods
]);

export const ULTRA_PROCESSED_CATEGORY_IDS = new Set([
  7, // Sausages and Luncheon Meats (WHO IARC / processed meat)
  19, // Sweets
  21, // Fast Foods
]);

export const PROCESSED_CAUTION_CATEGORY_IDS = new Set([
  10, // Pork Products
  14, // Beverages (check sugar/caffeine)
  18, // Baked Products
  23, // Snacks
  25, // Restaurant Foods
  26, // Branded Food Products Database
]);

/**
 * Explicit industrial / fast-food / ultra-processed markers only.
 * Generic culinary terms like "fries", "french fries", "بطاطس مقلية", or "مقلي"
 * are intentionally EXCLUDED so homemade or unspecified fried dishes are not
 * falsely forced into NOVA Group 4 without industrial evidence.
 */
export const INDUSTRIAL_UPF_NAME_REGEX =
  /(burger|hamburger|cheeseburger|pizza|fried chicken|nugget|hot dog|sausage|bacon|pepperoni|salami|bologna|luncheon|soda|cola|pepsi|energy drink|candy|chocolate bar|donut|doughnut|(?<!pan)cake|pastry(?!\s*flour)|cookie|ice cream|milkshake|chips|cheetos|doritos|shawarma|broast|crispy chicken|fast food|frozen fries|restaurant fries|drive.?thru|instant noodle|ramen packet|\bsweetened\b|syrup|برجر|بيتزا|ناجتس|سجق|نقانق|بيبروني|ببروني|سلامي|لانشون|مشروب غازي|كولا|بيبسي|مشروب طاقة|حلوى|شوكولاتة|دونات|كيك|بسكويت|آيس كريم|شيبس|شاورما|بروستد|وجبة سريعة|بطاطس مجمدة|نودلز سريعة)/i;

const UNSWEETENED_GUARD_REGEX =
  /\b(unsweetened|not\s+sweetened|no\s+sugar(?:\s+added)?|without\s+added\s+sugar|sugar[\s-]?free|100%\s*(?:pure|juice)?)\b/i;

const PICKLE_RELISH_REGEX = /^pickle\s+relish\b/i;

const CULINARY_INGREDIENT_REGEX =
  /^(sugars?,\s*(?:granulated|brown|powdered|raw|turbinado)|honey|maple\s+syrup|molasses|flour,\s*(?:wheat|pastry|all[\s-]purpose|whole|rice|corn|oat|almond|rye|barley|chickpea|buckwheat|semolina)|cornstarch|oil,\s*(?:olive|canola|sunflower|avocado|coconut|corn|soybean|vegetable|sesame|peanut)|cocoa,\s*dry\s+powder,\s*unsweetened)/i;

const PURE_JUICE_OR_PLANT_MILK_REGEX =
  /\b((?:apple|orange|grape|grapefruit|pineapple|cranberry|pomegranate|lemon|lime|tomato|carrot|celery|beet|pear|mango|prune|cherry|blueberry|orange[\s-]grapefruit)\s+(?:juice|sauce)|applesauce|(?:soy|almond|oat|coconut|rice|cashew|hemp|pea)\s+milk)\b/i;

const COTTAGE_CHEESE_REGEX = /(cottage cheese|جبن قريش|جبنة قريش|قريش)/i;
const COTTAGE_DESSERT_REGEX = /(gelatin\s+dessert|with\s+fruit|flavored|sweetened)/i;

const INDUSTRIAL_ADDITIVE_REGEX =
  /(modified starch|guar gum|xanthan|carrageenan|polysorbate|maltodextrin|artificial flavor|artificial color|high fructose|hydrogenated|stabilizer|emulsifier|preservative|نكهة صناعية|نشا معدل|صمغ|مثبت|مواد حافظة|مهدرج)/i;

const POTATO_FRIES_REGEX =
  /(fried potato|fried potatoes|french fries|\bfries\b|بطاطس مقلية|بطاطا مقلية|بطاطس محمرة|بطاطا محمرة)/i;

const HOMEMADE_INDICATOR_REGEX =
  /(homemade|home.?made|home.?style|home cooked|cooked at home|air.?fried|oven.?baked|بيتي|منزلي|منزلية|في البيت|صنع منزلي|قلاية هوائية)/i;

const INDUSTRIAL_FRY_INDICATOR_REGEX =
  /(fast food|frozen|restaurant|takeout|take.?away|drive.?thru|chain|mcdonald|kfc|burger king|جاهز|مجمد|مجمدة|مطعم|وجبة سريعة|فاست فود)/i;

export const FRIED_OR_HEAVY_NAME_REGEX =
  /(fried|deep-fried|deep fried|crispy|breaded|creamy|alfredo|mayo|mayonnaise|butter|ghee|مقلي|مقلية|محمرة|مقرمش|كريمي|مايونيز|زبدة|سمن)/i;

export const WHOLE_FOOD_NAME_REGEX =
  /(apple|banana|orange|berry|berries|strawberry|blueberry|avocado|spinach|broccoli|kale|tomato|cucumber|carrot|salad|lettuce|chicken breast|turkey|salmon|tuna|sardine|mackerel|shrimp|cod|fish|egg|eggs|oats|oatmeal|quinoa|brown rice|lentil|chickpea|bean|beans|hummus|almonds|walnut|chia|flax|olive oil|greek yogurt|plain yogurt|milk|kefir|sweet potato|boiled potato|baked potato|تفاح|موز|برتقال|توت|فراولة|أفوكادو|سبانخ|بروكلي|طماطم|خيار|جزر|سلطة|صدر دجاج|ديك رومي|سلمون|تونة|سردين|سمك|بيض|شوفان|كينوا|أرز بني|عدس|حمص|فول|لوز|جوز|شيا|كتان|زيت زيتون|زبادي يوناني|زبادي طبيعي|حليب|بطاطا حلوة)/i;

export const SUGARY_BEVERAGE_OR_JUICE_REGEX =
  /(juice|nectar|soda|cola|lemonade|sweet tea|iced tea|latte|frappuccino|mocha|milkshake|smoothie|عصير|صودا|مشروب غازي|موكا|لاتيه|ميلك شيك)/i;

export const TRADITIONAL_MODERATE_NAME_REGEX =
  /(rice|pasta|bread|oat|grain|beef|lamb|steak|liver|cheese|yogurt|tofu|soup|stew|grilled|roasted|baked|boiled|steamed|أرز|مكرونة|خبز|لحم|كبدة|جبن|زبادي|توفو|شوربة|مشوي|مسلوق|مطبوخ|مطهو)/i;

export interface FoodReferenceLookupQuery {
  name: string;
  categoryId?: number;
  fdcId?: number | null;
  dataType?: UsdaDataType | string | null;
  brandOwner?: string | null;
  nutrients?: Pick<
    ExtractedFoodNutrients,
    "calories" | "sugars" | "fiber" | "transFat" | "saturatedFat" | "sodiumMg" | "alcoholG"
  >;
  ingredientsText?: string;
}

/**
 * In-memory TTL + taxonomy-versioned cache for external processing-tier provider
 * lookups so repeated food checks avoid redundant calls, stale entries auto-evict
 * idempotently across `TAXONOMY_VERSION` bumps, and failures degrade safely.
 */
const EXTERNAL_LOOKUP_CACHE_TTL_MS = 1000 * 60 * 15;
const EXTERNAL_LOOKUP_CACHE_MAX = 250;
const externalLookupCache = new Map<
  string,
  {
    cachedAt: number;
    schemaVersion: string;
    taxonomyVersion: string;
    rulesetVersion: string;
    result: FoodReferenceLookupResult;
  }
>();

export const clearReferenceLookupCache = (): void => {
  externalLookupCache.clear();
};

export const invalidateStaleReferenceLookupCache = (
  expected: string | AdvisorContractVersions = ADVISOR_CONTRACT_VERSIONS,
): number => {
  const expectedVersions: AdvisorContractVersions =
    typeof expected === "string"
      ? {
          schemaVersion: SCHEMA_VERSION,
          taxonomyVersion: expected,
          rulesetVersion: RULESET_VERSION,
        }
      : expected;
  return invalidateVersionedAdvisorCache(externalLookupCache, expectedVersions);
};

export const getReferenceLookupCacheSize = (): number => externalLookupCache.size;

const classifyProviderError = (err: unknown): LookupErrorReason => {
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err ?? "").toLowerCase();
  if (/429|rate.?limit|quota|too many requests/.test(msg)) return "rate_limited";
  if (/timeout|timed out|abort/.test(msg)) return "timeout";
  return "unavailable";
};

export const resolveGroundingStatus = (
  lookup: Pick<
    FoodReferenceLookupResult,
    | "lookupStatus"
    | "matchConfidence"
    | "lookupErrorReason"
    | "isContextDependent"
    | "groundingStatus"
  >,
): GroundingStatus => {
  if (lookup.lookupErrorReason) return "unverified";
  if (lookup.lookupStatus === "unverified_lookup") return "unverified";
  if (lookup.lookupStatus === "context_dependent" || lookup.isContextDependent) {
    return "ambiguous";
  }
  if (lookup.groundingStatus) return lookup.groundingStatus;
  if (lookup.matchConfidence === "low") return "low_confidence";
  return "verified";
};

export const resolveWithExternalLookupCache = (
  provider: FoodReferenceLookupProvider,
  query: {
    name: string;
    categoryId?: number;
    fdcId?: number | null;
    dataType?: UsdaDataType | string | null;
    ingredientsText?: string;
  },
): FoodReferenceLookupResult | null => {
  const cacheKey = buildLookupCacheKey({
    name: query.name,
    categoryId: query.categoryId,
    fdcId: query.fdcId,
    dataType: query.dataType,
    ingredientsText: query.ingredientsText,
  });
  const nowMs = Date.now();
  const cached = externalLookupCache.get(cacheKey);
  if (
    cached &&
    isCacheEnvelopeCurrent(cached, ADVISOR_CONTRACT_VERSIONS) &&
    nowMs - cached.cachedAt <= EXTERNAL_LOOKUP_CACHE_TTL_MS
  ) {
    return { ...cached.result, fromCache: true };
  }
  if (cached && !isCacheEnvelopeCurrent(cached, ADVISOR_CONTRACT_VERSIONS)) {
    externalLookupCache.delete(cacheKey);
  }

  const ingredientsInspected = Boolean((query.ingredientsText ?? "").trim());
  const normalizedDataType = normalizeUsdaDataType(
    query.dataType ?? null,
    query.categoryId,
  );

  try {
    const raw = provider(query);
    if (!raw) return null;
    const matchConfidence =
      raw.matchConfidence ??
      (raw.lookupStatus === "verified"
        ? "high"
        : raw.lookupStatus === "context_dependent"
          ? "medium"
          : "low");
    const lookupErrorReason = raw.lookupErrorReason ?? null;
    const normalized: FoodReferenceLookupResult = {
      ...raw,
      sourceType: raw.sourceType ?? "external_provider",
      matchConfidence,
      lookupErrorReason,
      groundingStatus: resolveGroundingStatus({
        lookupStatus: raw.lookupStatus,
        matchConfidence,
        lookupErrorReason,
        isContextDependent: raw.isContextDependent,
        groundingStatus: raw.groundingStatus,
      }),
      fdcId: raw.fdcId ?? (typeof query.fdcId === "number" ? query.fdcId : null),
      dataType: raw.dataType ?? normalizedDataType,
      ingredientsInspected: raw.ingredientsInspected ?? ingredientsInspected,
      ingredientCompleteness:
        raw.ingredientCompleteness ?? (ingredientsInspected ? "complete" : "missing"),
      sourceSyncDate: raw.sourceSyncDate ?? null,
      referenceCitation: raw.referenceCitation ?? raw.sourceName ?? null,
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
      fromCache: false,
    };
    if (externalLookupCache.size >= EXTERNAL_LOOKUP_CACHE_MAX) {
      const oldestKey = externalLookupCache.keys().next().value;
      if (oldestKey) externalLookupCache.delete(oldestKey);
    }
    externalLookupCache.set(cacheKey, {
      cachedAt: nowMs,
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
      result: normalized,
    });
    return normalized;
  } catch (err) {
    return {
      lookupStatus: "unverified_lookup",
      novaGroup: null,
      sourceName: null,
      sourceNoteKey: "aiRecommendation.lookup.unverifiedLimitNote",
      isContextDependent: false,
      sourceType: "unverified",
      matchConfidence: "low",
      lookupErrorReason: classifyProviderError(err),
      groundingStatus: "unverified",
      fdcId: typeof query.fdcId === "number" ? query.fdcId : null,
      dataType: normalizedDataType,
      ingredientsInspected,
      ingredientCompleteness: ingredientsInspected ? "complete" : "missing",
      sourceSyncDate: null,
      referenceCitation: null,
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
      fromCache: false,
    };
  }
};

const attachLookupContractMetadata = (
  result: FoodReferenceLookupResult,
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult => {
  const ingredientsInspected = Boolean((query.ingredientsText ?? "").trim());
  return {
    ...result,
    fdcId:
      result.fdcId ?? (typeof query.fdcId === "number" ? query.fdcId : null),
    dataType:
      result.dataType ??
      normalizeUsdaDataType(query.dataType ?? null, query.categoryId),
    ingredientsInspected: result.ingredientsInspected ?? ingredientsInspected,
    ingredientCompleteness:
      result.ingredientCompleteness ??
      (ingredientsInspected ? "complete" : "missing"),
    sourceSyncDate: result.sourceSyncDate ?? null,
    referenceCitation: result.referenceCitation ?? result.sourceName ?? null,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
  };
};

/**
 * Lookup-first processing-tier grounding (NOVA / additive criteria), strictly
 * separated from nutrient/macro calculations. Never invents a NOVA tier or
 * citation when no verified match exists.
 */
export const lookupFoodClassification = (
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult =>
  attachLookupContractMetadata(lookupFoodClassificationInternal(query), query);

const lookupFoodClassificationInternal = (
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult => {
  const name = (query.name ?? "").trim();
  const ingredients = (query.ingredientsText ?? "").trim();
  const combined = `${name} ${ingredients}`.trim();
  const categoryId = query.categoryId;
  const nutrients = query.nutrients;

  const isFried = FRIED_OR_HEAVY_NAME_REGEX.test(name);
  const cookingMethodFlag: FoodReferenceLookupResult["cookingMethodFlag"] =
    /(deep.?fried|بطاطس مقلية|مقلي|مقلية|محمرة)/i.test(name)
      ? "deep_fried"
      : isFried
        ? /(creamy|alfredo|mayo|mayonnaise|butter|ghee|كريمي|مايونيز|زبدة|سمن)/i.test(
            name,
          )
          ? "creamy_butter"
          : "fried"
        : null;

  const hasIndustrialAdditives = INDUSTRIAL_ADDITIVE_REGEX.test(ingredients);
  const upfAdditiveFlags = extractUpfAdditiveFlags(ingredients);
  const isHomemade = HOMEMADE_INDICATOR_REGEX.test(combined);
  const isIndustrialFry = INDUSTRIAL_FRY_INDICATOR_REGEX.test(combined);
  const isExplicitlyUnsweetened = UNSWEETENED_GUARD_REGEX.test(name);
  const isPureJuiceOrPlantMilk =
    isExplicitlyUnsweetened && PURE_JUICE_OR_PLANT_MILK_REGEX.test(name);
  const isCulinaryIngredient = CULINARY_INGREDIENT_REGEX.test(name);
  const detectedBrand =
    query.brandOwner?.trim() || detectBrandOwnerFromDescription(name);

  // When explicit USDA dataType / brandOwner is provided, enforce the Phase 1
  // USDA Record Intent & Data-Quality Gate so Foundation / SR Legacy never
  // auto-label NOVA 4 and Branded/commercial without ingredients gets
  // `needs_ingredient_check` instead of forced NOVA 4 or "verified".
  if (query.dataType !== undefined && query.dataType !== null) {
    const intent = evaluateFoodRecordIntent({
      fdcId: query.fdcId,
      dataType: query.dataType,
      description: name,
      foodCategoryId: categoryId,
      brandOwner: detectedBrand,
      ingredients,
      hasNutrientData: nutrients !== undefined,
    });

    if (intent.groundingStatus === "needs_ingredient_check") {
      return {
        lookupStatus: "context_dependent",
        novaGroup: null,
        sourceName: intent.referenceCitation,
        sourceNoteKey: COTTAGE_CHEESE_REGEX.test(name) && COTTAGE_DESSERT_REGEX.test(name)
          ? "aiRecommendation.lookup.cottageCheeseDessertNote"
          : "aiRecommendation.lookup.needsIngredientCheckNote",
        isContextDependent: true,
        isHomemadePrepared: intent.preparationOrigin === "homemade",
        cookingMethodFlag,
        sourceType: "fao_nova_reference",
        matchConfidence: "low",
        lookupErrorReason: null,
        groundingStatus: "ambiguous",
        preparationOrigin: intent.preparationOrigin,
        recordGroundingStatus: intent.groundingStatus,
        upfAdditiveFlags: intent.upfAdditiveFlags,
        suppressVerifiedBadge: true,
        referenceCitation: intent.referenceCitation,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    if (intent.novaGroup === 4) {
      return {
        lookupStatus: "verified",
        novaGroup: 4,
        sourceName: intent.referenceCitation,
        sourceNoteKey: COTTAGE_CHEESE_REGEX.test(combined)
          ? "aiRecommendation.lookup.commercialCottageAdditivesNote"
          : "aiRecommendation.lookup.industrialUpfNote",
        isContextDependent: false,
        isHomemadePrepared: false,
        cookingMethodFlag,
        sourceType: "off_nova_additive",
        matchConfidence: "high",
        lookupErrorReason: null,
        groundingStatus: "verified",
        preparationOrigin: intent.preparationOrigin,
        recordGroundingStatus: intent.groundingStatus,
        upfAdditiveFlags: intent.upfAdditiveFlags,
        suppressVerifiedBadge: false,
        referenceCitation: intent.referenceCitation,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    if (intent.novaGroup === 2) {
      return {
        lookupStatus: "verified",
        novaGroup: 2,
        sourceName: intent.referenceCitation,
        sourceNoteKey: "aiRecommendation.lookup.culinaryIngredientNote",
        isContextDependent: false,
        isHomemadePrepared: isHomemade,
        cookingMethodFlag: null,
        sourceType: "fao_nova_reference",
        matchConfidence: "high",
        lookupErrorReason: null,
        groundingStatus: "verified",
        preparationOrigin: intent.preparationOrigin,
        recordGroundingStatus: intent.groundingStatus,
        upfAdditiveFlags: [],
        suppressVerifiedBadge: false,
        referenceCitation: intent.referenceCitation,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    if (intent.novaGroup === 3) {
      return {
        lookupStatus: "context_dependent",
        novaGroup: 3,
        sourceName: intent.referenceCitation,
        sourceNoteKey: "aiRecommendation.lookup.cottageCheeseNuanceNote",
        isContextDependent: true,
        isHomemadePrepared: false,
        cookingMethodFlag: null,
        sourceType: "fao_nova_reference",
        matchConfidence: "medium",
        lookupErrorReason: null,
        groundingStatus: "ambiguous",
        preparationOrigin: intent.preparationOrigin,
        recordGroundingStatus: intent.groundingStatus,
        upfAdditiveFlags: [],
        suppressVerifiedBadge: false,
        referenceCitation: intent.referenceCitation,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    if (intent.novaGroup === 1) {
      return {
        lookupStatus: isFried && !isHomemade ? "context_dependent" : "verified",
        novaGroup: 1,
        sourceName: intent.referenceCitation,
        sourceNoteKey: isPureJuiceOrPlantMilk
          ? "aiRecommendation.lookup.unsweetenedJuiceNote"
          : POTATO_FRIES_REGEX.test(name) && isHomemade
            ? "aiRecommendation.lookup.homemadeFriedPotatoesNote"
            : isFried && !isHomemade
              ? "aiRecommendation.lookup.friedWholeFoodNuanceNote"
              : "aiRecommendation.lookup.wholeFoodNote",
        isContextDependent: isFried && !isHomemade,
        isHomemadePrepared: intent.preparationOrigin === "homemade",
        cookingMethodFlag,
        sourceType: "fao_nova_reference",
        matchConfidence: isFried && !isHomemade ? "medium" : "high",
        lookupErrorReason: null,
        groundingStatus: isFried && !isHomemade ? "ambiguous" : "verified",
        preparationOrigin: intent.preparationOrigin,
        recordGroundingStatus: intent.groundingStatus,
        upfAdditiveFlags: [],
        suppressVerifiedBadge: false,
        referenceCitation: intent.referenceCitation,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }

    return {
      lookupStatus:
        intent.groundingStatus === "unverified_item"
          ? "unverified_lookup"
          : "context_dependent",
      novaGroup: null,
      sourceName: intent.referenceCitation,
      sourceNoteKey:
        intent.groundingStatus === "unverified_item"
          ? "aiRecommendation.lookup.unverifiedLimitNote"
          : POTATO_FRIES_REGEX.test(name)
            ? "aiRecommendation.lookup.friedPotatoesNuanceNote"
            : "aiRecommendation.lookup.culinaryDishNuanceNote",
      isContextDependent: intent.groundingStatus !== "unverified_item",
      isHomemadePrepared: intent.preparationOrigin === "homemade",
      cookingMethodFlag,
      sourceType:
        intent.groundingStatus === "unverified_item"
          ? "unverified"
          : "fao_nova_reference",
      matchConfidence:
        intent.groundingStatus === "unverified_item" ? "low" : "medium",
      lookupErrorReason: null,
      groundingStatus:
        intent.groundingStatus === "unverified_item"
          ? "unverified"
          : "ambiguous",
      preparationOrigin: intent.preparationOrigin,
      recordGroundingStatus: intent.groundingStatus,
      upfAdditiveFlags: [],
      suppressVerifiedBadge: intent.suppressVerifiedBadge,
      referenceCitation: intent.referenceCitation,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  const isSugaryDrink =
    SUGARY_BEVERAGE_OR_JUICE_REGEX.test(name) &&
    !isExplicitlyUnsweetened &&
    nutrients !== undefined &&
    nutrients.sugars >= 12 &&
    nutrients.fiber < 1.5;

  // 1. Plain vs additive-laden vs gelatin-dessert cottage cheese
  if (COTTAGE_CHEESE_REGEX.test(combined)) {
    if (hasIndustrialAdditives) {
      return {
        lookupStatus: "verified",
        novaGroup: 4,
        sourceName: REF_FAO_NOVA_2019,
        sourceNoteKey: "aiRecommendation.lookup.commercialCottageAdditivesNote",
        isContextDependent: false,
        cookingMethodFlag: null,
        sourceType: "off_nova_additive",
        matchConfidence: "high",
        lookupErrorReason: null,
        preparationOrigin: "commercial_ultra_processed",
        recordGroundingStatus: "verified_item",
        upfAdditiveFlags,
        suppressVerifiedBadge: false,
        referenceCitation: REF_FAO_NOVA_2019,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    if (COTTAGE_DESSERT_REGEX.test(name)) {
      return {
        lookupStatus: "context_dependent",
        novaGroup: null,
        sourceName: REF_FAO_NOVA_2019,
        sourceNoteKey: "aiRecommendation.lookup.cottageCheeseDessertNote",
        isContextDependent: true,
        cookingMethodFlag: null,
        sourceType: "fao_nova_reference",
        matchConfidence: "low",
        lookupErrorReason: null,
        preparationOrigin: "commercial_standard",
        recordGroundingStatus: "needs_ingredient_check",
        upfAdditiveFlags: [],
        suppressVerifiedBadge: true,
        referenceCitation: REF_FAO_NOVA_2019,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    return {
      lookupStatus: "context_dependent",
      novaGroup: 3,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.cottageCheeseNuanceNote",
      isContextDependent: true,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "medium",
      lookupErrorReason: null,
      preparationOrigin: "commercial_standard",
      recordGroundingStatus: "ambiguous",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // 1b. Culinary ingredients (NOVA 2) — e.g. granulated sugar, plain pastry flour, pure oils
  if (isCulinaryIngredient && !hasIndustrialAdditives) {
    return {
      lookupStatus: "verified",
      novaGroup: 2,
      sourceName: REF_FAO_USDA,
      sourceNoteKey: "aiRecommendation.lookup.culinaryIngredientNote",
      isContextDependent: false,
      isHomemadePrepared: isHomemade,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "high",
      lookupErrorReason: null,
      preparationOrigin: "whole_or_minimal",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
      referenceCitation: REF_FAO_USDA,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // 1c. Unsweetened 100% fruit/vegetable juice or unsweetened plant milk (not auto-UPF)
  if (isPureJuiceOrPlantMilk && !hasIndustrialAdditives) {
    return {
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.unsweetenedJuiceNote",
      isContextDependent: false,
      isHomemadePrepared: isHomemade,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "high",
      lookupErrorReason: null,
      preparationOrigin: "whole_or_minimal",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
      referenceCitation: REF_FAO_WHO,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // 2. Homemade fried potatoes vs industrial/fast-food fries (FAO 2019)
  if (POTATO_FRIES_REGEX.test(combined)) {
    if (isHomemade && !isIndustrialFry && categoryId !== 21) {
      return {
        lookupStatus: "verified",
        novaGroup: 1,
        sourceName: REF_FAO_WHO,
        sourceNoteKey: "aiRecommendation.lookup.homemadeFriedPotatoesNote",
        isContextDependent: false,
        isHomemadePrepared: true,
        cookingMethodFlag: "fried",
        sourceType: "fao_nova_reference",
        matchConfidence: "high",
        lookupErrorReason: null,
        preparationOrigin: "homemade",
        recordGroundingStatus: "verified_item",
        upfAdditiveFlags: [],
        suppressVerifiedBadge: false,
        referenceCitation: REF_FAO_WHO,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    if (isIndustrialFry || categoryId === 21 || hasIndustrialAdditives) {
      return {
        lookupStatus: "verified",
        novaGroup: 4,
        sourceName: REF_FAO_WHO,
        sourceNoteKey: "aiRecommendation.lookup.industrialFriesNote",
        isContextDependent: false,
        isHomemadePrepared: false,
        cookingMethodFlag: "deep_fried",
        sourceType: hasIndustrialAdditives
          ? "off_nova_additive"
          : "fao_nova_reference",
        matchConfidence: "high",
        lookupErrorReason: null,
        preparationOrigin: "commercial_ultra_processed",
        recordGroundingStatus: "verified_item",
        upfAdditiveFlags,
        suppressVerifiedBadge: false,
        referenceCitation: REF_FAO_WHO,
        taxonomyVersion: TAXONOMY_VERSION,
      };
    }
    // Unspecified source: preserve FAO 2019 homemade vs industrial nuance
    return {
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.friedPotatoesNuanceNote",
      isContextDependent: true,
      cookingMethodFlag: "fried",
      sourceType: "fao_nova_reference",
      matchConfidence: "medium",
      lookupErrorReason: null,
      preparationOrigin: "unknown_origin",
      recordGroundingStatus: "ambiguous",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: true,
      referenceCitation: REF_FAO_NOVA_2019,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // 3. Verified industrial / ultra-processed entries (FAO 2019 NOVA 4 / WHO 2023)
  const matchesIndustrialName =
    !PICKLE_RELISH_REGEX.test(name) &&
    INDUSTRIAL_UPF_NAME_REGEX.test(name) &&
    !(isExplicitlyUnsweetened && /\bsweetened\b/i.test(name) && !/(candy|soda|cola|cookie|donut|cake|chips|burger|pizza|nugget|sausage|bacon|hot dog)/i.test(name));

  if (
    (categoryId !== undefined && ULTRA_PROCESSED_CATEGORY_IDS.has(categoryId)) ||
    matchesIndustrialName ||
    hasIndustrialAdditives ||
    (nutrients !== undefined && nutrients.transFat >= 0.5) ||
    isSugaryDrink ||
    (nutrients !== undefined && nutrients.alcoholG >= 5)
  ) {
    return {
      lookupStatus: "verified",
      novaGroup: 4,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.industrialUpfNote",
      isContextDependent: false,
      cookingMethodFlag,
      sourceType: hasIndustrialAdditives
        ? "off_nova_additive"
        : "fao_nova_reference",
      matchConfidence: "high",
      lookupErrorReason: null,
      preparationOrigin: "commercial_ultra_processed",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags,
      suppressVerifiedBadge: false,
      referenceCitation: REF_FAO_WHO,
      taxonomyVersion: TAXONOMY_VERSION,
    };
  }

  // 4. Whole / minimally processed foods (FAO 2019 NOVA 1 + USDA category match)
  const isWholeName = WHOLE_FOOD_NAME_REGEX.test(name);
  const isWholeCategory =
    categoryId !== undefined && WHOLE_FOOD_CATEGORY_IDS.has(categoryId);
  const isHighSugarDairy =
    categoryId === 1 &&
    nutrients !== undefined &&
    nutrients.calories > 0 &&
    ((nutrients.sugars * 4) / Math.max(1, nutrients.calories)) * 100 >= 30 &&
    nutrients.sugars >= 12;

  if (
    (isWholeName || isWholeCategory) &&
    !SUGARY_BEVERAGE_OR_JUICE_REGEX.test(name) &&
    !isHighSugarDairy &&
    !isIndustrialFry
  ) {
    if (isFried && !isHomemade) {
      return {
        lookupStatus: "context_dependent",
        novaGroup: 1,
        sourceName: REF_FAO_WHO,
        sourceNoteKey: "aiRecommendation.lookup.friedWholeFoodNuanceNote",
        isContextDependent: true,
        cookingMethodFlag,
        sourceType: "fao_nova_reference",
        matchConfidence: "medium",
        lookupErrorReason: null,
      };
    }
    return {
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: REF_FAO_USDA,
      sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
      isContextDependent: false,
      isHomemadePrepared: isHomemade,
      cookingMethodFlag,
      sourceType: isWholeName ? "fao_nova_reference" : "usda_category_rule",
      matchConfidence: isWholeName ? "high" : "medium",
      lookupErrorReason: null,
    };
  }

  // 5. Traditional/known culinary or moderate USDA categories without industrial markers
  const isTraditionalName = TRADITIONAL_MODERATE_NAME_REGEX.test(name);
  const isModerateCategory =
    categoryId !== undefined && MODERATE_CATEGORY_IDS.has(categoryId);
  if (isTraditionalName || isModerateCategory) {
    return {
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.culinaryDishNuanceNote",
      isContextDependent: true,
      isHomemadePrepared: isHomemade,
      cookingMethodFlag,
      sourceType: "fao_nova_reference",
      matchConfidence: "medium",
      lookupErrorReason: null,
    };
  }

  // 6. Processed-caution USDA categories (restaurant/branded/baked/snacks) with no ingredient list
  if (categoryId !== undefined && PROCESSED_CAUTION_CATEGORY_IDS.has(categoryId)) {
    return {
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.brandedOrRestaurantNuanceNote",
      isContextDependent: true,
      cookingMethodFlag,
      sourceType: "usda_category_rule",
      matchConfidence: "low",
      lookupErrorReason: null,
    };
  }

  // 7. Strict fallback: no verified reference match — NEVER guess or fabricate a citation
  return {
    lookupStatus: "unverified_lookup",
    novaGroup: null,
    sourceName: null,
    sourceNoteKey: "aiRecommendation.lookup.unverifiedLimitNote",
    isContextDependent: false,
    cookingMethodFlag,
    sourceType: "unverified",
    matchConfidence: "low",
    lookupErrorReason: null,
  };
};

/**
 * Resolves deterministic nutrient/macro data provenance separately from NOVA
 * industrial processing classification.
 */
export const resolveNutrientMathGrounding = (
  food: Partial<Food>,
  nutrients: ExtractedFoodNutrients,
): {
  nutrientSourceType: NutrientSourceType;
  nutrientMatchConfidence: MatchConfidence;
} => {
  const hasMacroSignals =
    nutrients.calories > 0 ||
    nutrients.protein > 0 ||
    nutrients.carbs > 0 ||
    nutrients.fat > 0;
  if (!hasMacroSignals) {
    return { nutrientSourceType: "unknown", nutrientMatchConfidence: "low" };
  }

  const idStr = typeof food.id === "string" ? food.id : "";
  if (
    food.food_source === "foundation" ||
    food.food_source === "sr_legacy" ||
    food.food_source === "fndds" ||
    idStr.startsWith("usda-")
  ) {
    return { nutrientSourceType: "usda_fdc", nutrientMatchConfidence: "high" };
  }

  if (
    food.category_description === "Custom food" ||
    idStr.startsWith("custom-")
  ) {
    return { nutrientSourceType: "custom_user", nutrientMatchConfidence: "medium" };
  }

  if (
    (typeof food.food_code === "number" && food.food_code > 0) ||
    (typeof food.food_code === "string" && food.food_code.trim().length > 0 && food.food_code !== "0") ||
    (typeof food.wweia_category_number === "number" && food.wweia_category_number > 0) ||
    (typeof food.category_id === "number" && food.category_id > 0)
  ) {
    return {
      nutrientSourceType: "app_catalog",
      nutrientMatchConfidence:
        nutrients.sodiumMg > 0 || nutrients.potassiumMg > 0 || nutrients.fiber > 0
          ? "high"
          : "medium",
    };
  }

  return { nutrientSourceType: "custom_user", nutrientMatchConfidence: "low" };
};

/**
 * Convenience helper for history entries and quick food checks using the exact
 * same lookup-first rule (never forcing ambiguous fried potatoes into UPF).
 */
export const isVerifiedUltraProcessedEntry = (
  name: string,
  categoryId?: number,
): boolean => {
  const result = lookupFoodClassification({ name, categoryId });
  return result.lookupStatus === "verified" && result.novaGroup === 4;
};

/**
 * Helper to extract an optional ingredients description if present on a Food item.
 */
export const getFoodIngredientsText = (food: Partial<Food>): string | undefined => {
  const raw = food as Partial<Food> & { ingredients?: string; ingredients_text?: string };
  if (typeof raw.ingredients_text === "string" && raw.ingredients_text.trim()) {
    return raw.ingredients_text.trim();
  }
  if (typeof raw.ingredients === "string" && raw.ingredients.trim()) {
    return raw.ingredients.trim();
  }
  return undefined;
};
