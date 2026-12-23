import {
  TAXONOMY_VERSION,
  detectBrandOwnerFromDescription,
  evaluateFoodRecordIntent,
  extractUpfAdditiveFlags,
  type UsdaDataType,
} from "@/src/utils/foodTaxonomy";
import type {
  ExtractedFoodNutrients,
  FoodReferenceLookupResult,
} from "../types";

export const REF_FAO_NOVA_2019 = "FAO 2019 (Monteiro et al.)";
export const REF_FAO_WHO = "FAO 2019 (Monteiro et al.) / WHO 2023";
export const REF_FAO_USDA = "FAO 2019 (Monteiro et al.) / USDA";
export const REF_WHO_2023 = "WHO 2023";

export const WHOLE_FOOD_CATEGORY_IDS = new Set([1, 2, 5, 9, 11, 12, 15, 16]);
export const MODERATE_CATEGORY_IDS = new Set([4, 6, 8, 13, 17, 20, 22, 24]);
export const ULTRA_PROCESSED_CATEGORY_IDS = new Set([7, 19, 21]);
export const PROCESSED_CAUTION_CATEGORY_IDS = new Set([10, 14, 18, 23, 25, 26]);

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
const COTTAGE_DESSERT_REGEX =
  /(gelatin\s+dessert|with\s+fruit|flavored|sweetened)/i;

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

const DEEP_FRY_REGEX = /(deep.?fried|بطاطس مقلية|مقلي|مقلية|محمرة)/i;
const CREAMY_BUTTER_REGEX =
  /(creamy|alfredo|mayo|mayonnaise|butter|ghee|كريمي|مايونيز|زبدة|سمن)/i;
const CORE_UPF_NAME_REGEX =
  /(candy|soda|cola|cookie|donut|cake|chips|burger|pizza|nugget|sausage|bacon|hot dog)/i;

export interface FoodReferenceLookupQuery {
  name: string;
  categoryId?: number;
  fdcId?: number | null;
  dataType?: UsdaDataType | string | null;
  brandOwner?: string | null;
  nutrients?: Pick<
    ExtractedFoodNutrients,
    | "calories"
    | "sugars"
    | "fiber"
    | "transFat"
    | "saturatedFat"
    | "sodiumMg"
    | "alcoholG"
  >;
  ingredientsText?: string;
}

interface ClassificationContext {
  name: string;
  ingredients: string;
  combined: string;
  categoryId?: number;
  nutrients?: FoodReferenceLookupQuery["nutrients"];
  isFried: boolean;
  cookingMethodFlag: FoodReferenceLookupResult["cookingMethodFlag"];
  hasIndustrialAdditives: boolean;
  upfAdditiveFlags: string[];
  isHomemade: boolean;
  isIndustrialFry: boolean;
  isExplicitlyUnsweetened: boolean;
  isPureJuiceOrPlantMilk: boolean;
  isCulinaryIngredient: boolean;
  detectedBrand?: string;
}

const buildResult = (
  overrides: Partial<FoodReferenceLookupResult> &
    Pick<
      FoodReferenceLookupResult,
      | "lookupStatus"
      | "novaGroup"
      | "sourceName"
      | "sourceNoteKey"
      | "isContextDependent"
      | "sourceType"
      | "matchConfidence"
    >,
): FoodReferenceLookupResult => ({
  lookupErrorReason: null,
  ...overrides,
});

const buildVersionedResult = (
  overrides: Partial<FoodReferenceLookupResult> &
    Pick<
      FoodReferenceLookupResult,
      | "lookupStatus"
      | "novaGroup"
      | "sourceName"
      | "sourceNoteKey"
      | "isContextDependent"
      | "sourceType"
      | "matchConfidence"
    >,
): FoodReferenceLookupResult =>
  buildResult({
    referenceCitation: overrides.sourceName,
    taxonomyVersion: TAXONOMY_VERSION,
    ...overrides,
  });

const resolveCookingMethodFlag = (
  name: string,
  isFried: boolean,
): FoodReferenceLookupResult["cookingMethodFlag"] => {
  if (DEEP_FRY_REGEX.test(name)) return "deep_fried";
  if (!isFried) return null;
  return CREAMY_BUTTER_REGEX.test(name) ? "creamy_butter" : "fried";
};

const buildClassificationContext = (
  query: FoodReferenceLookupQuery,
): ClassificationContext => {
  const name = (query.name ?? "").trim();
  const ingredients = (query.ingredientsText ?? "").trim();
  const combined = `${name} ${ingredients}`.trim();
  const isFried = FRIED_OR_HEAVY_NAME_REGEX.test(name);
  const isExplicitlyUnsweetened = UNSWEETENED_GUARD_REGEX.test(name);

  return {
    name,
    ingredients,
    combined,
    categoryId: query.categoryId,
    nutrients: query.nutrients,
    isFried,
    cookingMethodFlag: resolveCookingMethodFlag(name, isFried),
    hasIndustrialAdditives: INDUSTRIAL_ADDITIVE_REGEX.test(ingredients),
    upfAdditiveFlags: extractUpfAdditiveFlags(ingredients),
    isHomemade: HOMEMADE_INDICATOR_REGEX.test(combined),
    isIndustrialFry: INDUSTRIAL_FRY_INDICATOR_REGEX.test(combined),
    isExplicitlyUnsweetened,
    isPureJuiceOrPlantMilk:
      isExplicitlyUnsweetened && PURE_JUICE_OR_PLANT_MILK_REGEX.test(name),
    isCulinaryIngredient: CULINARY_INGREDIENT_REGEX.test(name),
    detectedBrand:
      query.brandOwner?.trim() ||
      detectBrandOwnerFromDescription(name) ||
      undefined,
  };
};

const resolveWholeFoodNoteKey = (ctx: ClassificationContext): string => {
  if (ctx.isPureJuiceOrPlantMilk) return "aiRecommendation.lookup.unsweetenedJuiceNote";
  if (POTATO_FRIES_REGEX.test(ctx.name) && ctx.isHomemade) {
    return "aiRecommendation.lookup.homemadeFriedPotatoesNote";
  }
  if (ctx.isFried && !ctx.isHomemade) {
    return "aiRecommendation.lookup.friedWholeFoodNuanceNote";
  }
  return "aiRecommendation.lookup.wholeFoodNote";
};

const classifyByUsdaIntent = (
  query: FoodReferenceLookupQuery,
  ctx: ClassificationContext,
): FoodReferenceLookupResult => {
  const intent = evaluateFoodRecordIntent({
    fdcId: query.fdcId,
    dataType: query.dataType as UsdaDataType | string,
    description: ctx.name,
    foodCategoryId: ctx.categoryId,
    brandOwner: ctx.detectedBrand,
    ingredients: ctx.ingredients,
    hasNutrientData: ctx.nutrients !== undefined,
  });

  const shared = {
    sourceName: intent.referenceCitation,
    preparationOrigin: intent.preparationOrigin,
    recordGroundingStatus: intent.groundingStatus,
    referenceCitation: intent.referenceCitation,
    taxonomyVersion: TAXONOMY_VERSION,
  };

  if (intent.groundingStatus === "needs_ingredient_check") {
    const isCottageDessert =
      COTTAGE_CHEESE_REGEX.test(ctx.name) && COTTAGE_DESSERT_REGEX.test(ctx.name);
    return buildVersionedResult({
      ...shared,
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceNoteKey: isCottageDessert
        ? "aiRecommendation.lookup.cottageCheeseDessertNote"
        : "aiRecommendation.lookup.needsIngredientCheckNote",
      isContextDependent: true,
      isHomemadePrepared: intent.preparationOrigin === "homemade",
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: "fao_nova_reference",
      matchConfidence: "low",
      groundingStatus: "ambiguous",
      upfAdditiveFlags: intent.upfAdditiveFlags,
      suppressVerifiedBadge: true,
    });
  }

  if (intent.novaGroup === 4) {
    return buildVersionedResult({
      ...shared,
      lookupStatus: "verified",
      novaGroup: 4,
      sourceNoteKey: COTTAGE_CHEESE_REGEX.test(ctx.combined)
        ? "aiRecommendation.lookup.commercialCottageAdditivesNote"
        : "aiRecommendation.lookup.industrialUpfNote",
      isContextDependent: false,
      isHomemadePrepared: false,
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: "off_nova_additive",
      matchConfidence: "high",
      groundingStatus: "verified",
      upfAdditiveFlags: intent.upfAdditiveFlags,
      suppressVerifiedBadge: false,
    });
  }

  if (intent.novaGroup === 2) {
    return buildVersionedResult({
      ...shared,
      lookupStatus: "verified",
      novaGroup: 2,
      sourceNoteKey: "aiRecommendation.lookup.culinaryIngredientNote",
      isContextDependent: false,
      isHomemadePrepared: ctx.isHomemade,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "high",
      groundingStatus: "verified",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
    });
  }

  if (intent.novaGroup === 3) {
    return buildVersionedResult({
      ...shared,
      lookupStatus: "context_dependent",
      novaGroup: 3,
      sourceNoteKey: "aiRecommendation.lookup.cottageCheeseNuanceNote",
      isContextDependent: true,
      isHomemadePrepared: false,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "medium",
      groundingStatus: "ambiguous",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
    });
  }

  if (intent.novaGroup === 1) {
    const friedAmbiguous = ctx.isFried && !ctx.isHomemade;
    return buildVersionedResult({
      ...shared,
      lookupStatus: friedAmbiguous ? "context_dependent" : "verified",
      novaGroup: 1,
      sourceNoteKey: resolveWholeFoodNoteKey(ctx),
      isContextDependent: friedAmbiguous,
      isHomemadePrepared: intent.preparationOrigin === "homemade",
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: "fao_nova_reference",
      matchConfidence: friedAmbiguous ? "medium" : "high",
      groundingStatus: friedAmbiguous ? "ambiguous" : "verified",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
    });
  }

  const isUnverified = intent.groundingStatus === "unverified_item";
  return buildVersionedResult({
    ...shared,
    lookupStatus: isUnverified ? "unverified_lookup" : "context_dependent",
    novaGroup: null,
    sourceNoteKey: isUnverified
      ? "aiRecommendation.lookup.unverifiedLimitNote"
      : POTATO_FRIES_REGEX.test(ctx.name)
        ? "aiRecommendation.lookup.friedPotatoesNuanceNote"
        : "aiRecommendation.lookup.culinaryDishNuanceNote",
    isContextDependent: !isUnverified,
    isHomemadePrepared: intent.preparationOrigin === "homemade",
    cookingMethodFlag: ctx.cookingMethodFlag,
    sourceType: isUnverified ? "unverified" : "fao_nova_reference",
    matchConfidence: isUnverified ? "low" : "medium",
    groundingStatus: isUnverified ? "unverified" : "ambiguous",
    upfAdditiveFlags: [],
    suppressVerifiedBadge: intent.suppressVerifiedBadge,
  });
};

const classifyCottageCheese = (
  ctx: ClassificationContext,
): FoodReferenceLookupResult => {
  if (ctx.hasIndustrialAdditives) {
    return buildVersionedResult({
      lookupStatus: "verified",
      novaGroup: 4,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.commercialCottageAdditivesNote",
      isContextDependent: false,
      cookingMethodFlag: null,
      sourceType: "off_nova_additive",
      matchConfidence: "high",
      preparationOrigin: "commercial_ultra_processed",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: ctx.upfAdditiveFlags,
      suppressVerifiedBadge: false,
    });
  }
  if (COTTAGE_DESSERT_REGEX.test(ctx.name)) {
    return buildVersionedResult({
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.cottageCheeseDessertNote",
      isContextDependent: true,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "low",
      preparationOrigin: "commercial_standard",
      recordGroundingStatus: "needs_ingredient_check",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: true,
    });
  }
  return buildVersionedResult({
    lookupStatus: "context_dependent",
    novaGroup: 3,
    sourceName: REF_FAO_NOVA_2019,
    sourceNoteKey: "aiRecommendation.lookup.cottageCheeseNuanceNote",
    isContextDependent: true,
    cookingMethodFlag: null,
    sourceType: "fao_nova_reference",
    matchConfidence: "medium",
    preparationOrigin: "commercial_standard",
    recordGroundingStatus: "ambiguous",
    upfAdditiveFlags: [],
    suppressVerifiedBadge: false,
  });
};

const classifyPotatoFries = (
  ctx: ClassificationContext,
): FoodReferenceLookupResult => {
  if (ctx.isHomemade && !ctx.isIndustrialFry && ctx.categoryId !== 21) {
    return buildVersionedResult({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.homemadeFriedPotatoesNote",
      isContextDependent: false,
      isHomemadePrepared: true,
      cookingMethodFlag: "fried",
      sourceType: "fao_nova_reference",
      matchConfidence: "high",
      preparationOrigin: "homemade",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
    });
  }
  if (ctx.isIndustrialFry || ctx.categoryId === 21 || ctx.hasIndustrialAdditives) {
    return buildVersionedResult({
      lookupStatus: "verified",
      novaGroup: 4,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.industrialFriesNote",
      isContextDependent: false,
      isHomemadePrepared: false,
      cookingMethodFlag: "deep_fried",
      sourceType: ctx.hasIndustrialAdditives
        ? "off_nova_additive"
        : "fao_nova_reference",
      matchConfidence: "high",
      preparationOrigin: "commercial_ultra_processed",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: ctx.upfAdditiveFlags,
      suppressVerifiedBadge: false,
    });
  }
  return buildVersionedResult({
    lookupStatus: "context_dependent",
    novaGroup: null,
    sourceName: REF_FAO_NOVA_2019,
    sourceNoteKey: "aiRecommendation.lookup.friedPotatoesNuanceNote",
    isContextDependent: true,
    cookingMethodFlag: "fried",
    sourceType: "fao_nova_reference",
    matchConfidence: "medium",
    preparationOrigin: "unknown_origin",
    recordGroundingStatus: "ambiguous",
    upfAdditiveFlags: [],
    suppressVerifiedBadge: true,
  });
};

const isUltraProcessedHeuristicMatch = (ctx: ClassificationContext): boolean => {
  const isSugaryDrink =
    SUGARY_BEVERAGE_OR_JUICE_REGEX.test(ctx.name) &&
    !ctx.isExplicitlyUnsweetened &&
    ctx.nutrients !== undefined &&
    ctx.nutrients.sugars >= 12 &&
    ctx.nutrients.fiber < 1.5;

  const isSweetenedFalsePositive =
    ctx.isExplicitlyUnsweetened &&
    /\bsweetened\b/i.test(ctx.name) &&
    !CORE_UPF_NAME_REGEX.test(ctx.name);

  const matchesIndustrialName =
    !PICKLE_RELISH_REGEX.test(ctx.name) &&
    INDUSTRIAL_UPF_NAME_REGEX.test(ctx.name) &&
    !isSweetenedFalsePositive;

  if (ctx.categoryId !== undefined && ULTRA_PROCESSED_CATEGORY_IDS.has(ctx.categoryId)) {
    return true;
  }
  if (matchesIndustrialName || ctx.hasIndustrialAdditives || isSugaryDrink) {
    return true;
  }
  return Boolean(
    ctx.nutrients !== undefined &&
      (ctx.nutrients.transFat >= 0.5 || ctx.nutrients.alcoholG >= 5),
  );
};

const isHighSugarDairy = (ctx: ClassificationContext): boolean => {
  if (ctx.categoryId !== 1 || !ctx.nutrients || ctx.nutrients.calories <= 0) {
    return false;
  }
  const sugarPct =
    ((ctx.nutrients.sugars * 4) / Math.max(1, ctx.nutrients.calories)) * 100;
  return sugarPct >= 30 && ctx.nutrients.sugars >= 12;
};

const classifyByHeuristics = (
  ctx: ClassificationContext,
): FoodReferenceLookupResult => {
  if (COTTAGE_CHEESE_REGEX.test(ctx.combined)) {
    return classifyCottageCheese(ctx);
  }
  if (ctx.isCulinaryIngredient && !ctx.hasIndustrialAdditives) {
    return buildVersionedResult({
      lookupStatus: "verified",
      novaGroup: 2,
      sourceName: REF_FAO_USDA,
      sourceNoteKey: "aiRecommendation.lookup.culinaryIngredientNote",
      isContextDependent: false,
      isHomemadePrepared: ctx.isHomemade,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "high",
      preparationOrigin: "whole_or_minimal",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
    });
  }
  if (ctx.isPureJuiceOrPlantMilk && !ctx.hasIndustrialAdditives) {
    return buildVersionedResult({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.unsweetenedJuiceNote",
      isContextDependent: false,
      isHomemadePrepared: ctx.isHomemade,
      cookingMethodFlag: null,
      sourceType: "fao_nova_reference",
      matchConfidence: "high",
      preparationOrigin: "whole_or_minimal",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: [],
      suppressVerifiedBadge: false,
    });
  }
  if (POTATO_FRIES_REGEX.test(ctx.combined)) {
    return classifyPotatoFries(ctx);
  }
  if (isUltraProcessedHeuristicMatch(ctx)) {
    return buildVersionedResult({
      lookupStatus: "verified",
      novaGroup: 4,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.industrialUpfNote",
      isContextDependent: false,
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: ctx.hasIndustrialAdditives
        ? "off_nova_additive"
        : "fao_nova_reference",
      matchConfidence: "high",
      preparationOrigin: "commercial_ultra_processed",
      recordGroundingStatus: "verified_item",
      upfAdditiveFlags: ctx.upfAdditiveFlags,
      suppressVerifiedBadge: false,
    });
  }

  const isWholeName = WHOLE_FOOD_NAME_REGEX.test(ctx.name);
  const isWholeCategory =
    ctx.categoryId !== undefined && WHOLE_FOOD_CATEGORY_IDS.has(ctx.categoryId);
  if (
    (isWholeName || isWholeCategory) &&
    !SUGARY_BEVERAGE_OR_JUICE_REGEX.test(ctx.name) &&
    !isHighSugarDairy(ctx) &&
    !ctx.isIndustrialFry
  ) {
    if (ctx.isFried && !ctx.isHomemade) {
      return buildResult({
        lookupStatus: "context_dependent",
        novaGroup: 1,
        sourceName: REF_FAO_WHO,
        sourceNoteKey: "aiRecommendation.lookup.friedWholeFoodNuanceNote",
        isContextDependent: true,
        cookingMethodFlag: ctx.cookingMethodFlag,
        sourceType: "fao_nova_reference",
        matchConfidence: "medium",
      });
    }
    return buildResult({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: REF_FAO_USDA,
      sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
      isContextDependent: false,
      isHomemadePrepared: ctx.isHomemade,
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: isWholeName ? "fao_nova_reference" : "usda_category_rule",
      matchConfidence: isWholeName ? "high" : "medium",
    });
  }

  const isTraditionalName = TRADITIONAL_MODERATE_NAME_REGEX.test(ctx.name);
  const isModerateCategory =
    ctx.categoryId !== undefined && MODERATE_CATEGORY_IDS.has(ctx.categoryId);
  if (isTraditionalName || isModerateCategory) {
    return buildResult({
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.culinaryDishNuanceNote",
      isContextDependent: true,
      isHomemadePrepared: ctx.isHomemade,
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: "fao_nova_reference",
      matchConfidence: "medium",
    });
  }

  if (
    ctx.categoryId !== undefined &&
    PROCESSED_CAUTION_CATEGORY_IDS.has(ctx.categoryId)
  ) {
    return buildResult({
      lookupStatus: "context_dependent",
      novaGroup: null,
      sourceName: REF_FAO_NOVA_2019,
      sourceNoteKey: "aiRecommendation.lookup.brandedOrRestaurantNuanceNote",
      isContextDependent: true,
      cookingMethodFlag: ctx.cookingMethodFlag,
      sourceType: "usda_category_rule",
      matchConfidence: "low",
    });
  }

  return buildResult({
    lookupStatus: "unverified_lookup",
    novaGroup: null,
    sourceName: null,
    sourceNoteKey: "aiRecommendation.lookup.unverifiedLimitNote",
    isContextDependent: false,
    cookingMethodFlag: ctx.cookingMethodFlag,
    sourceType: "unverified",
    matchConfidence: "low",
  });
};

export const classifyFoodReference = (
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult => {
  const ctx = buildClassificationContext(query);
  if (query.dataType !== undefined && query.dataType !== null) {
    return classifyByUsdaIntent(query, ctx);
  }
  return classifyByHeuristics(ctx);
};
