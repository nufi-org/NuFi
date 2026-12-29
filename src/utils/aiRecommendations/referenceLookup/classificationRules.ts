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

type VersionedResultOverrides = Partial<FoodReferenceLookupResult> &
  Pick<
    FoodReferenceLookupResult,
    | "lookupStatus"
    | "novaGroup"
    | "sourceName"
    | "sourceNoteKey"
    | "isContextDependent"
    | "sourceType"
    | "matchConfidence"
  >;

const buildResult = (overrides: VersionedResultOverrides): FoodReferenceLookupResult => ({
  lookupErrorReason: null,
  ...overrides,
});

const addVersioningMetadata = (
  overrides: VersionedResultOverrides,
): VersionedResultOverrides => ({
  referenceCitation: overrides.sourceName,
  taxonomyVersion: TAXONOMY_VERSION,
  ...overrides,
});

const buildVersionedResult = (
  overrides: VersionedResultOverrides,
): FoodReferenceLookupResult => {
  const versioned = addVersioningMetadata(overrides);
  return buildResult(versioned);
};

const resolveCookingMethodFlag = ({
  name,
  isFried,
}: {
  name: string;
  isFried: boolean;
}): FoodReferenceLookupResult["cookingMethodFlag"] => {
  if (DEEP_FRY_REGEX.test(name)) return "deep_fried";
  if (!isFried) return null;
  if (CREAMY_BUTTER_REGEX.test(name)) return "creamy_butter";
  return "fried";
};

const resolveDetectedBrand = ({
  query,
  name,
}: {
  query: FoodReferenceLookupQuery;
  name: string;
}): string | undefined => {
  const explicit = query.brandOwner?.trim();
  if (explicit) return explicit;
  const detected = detectBrandOwnerFromDescription(name);
  if (detected) return detected;
  return undefined;
};

const buildClassificationContext = ({
  query,
}: {
  query: FoodReferenceLookupQuery;
}): ClassificationContext => {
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
    cookingMethodFlag: resolveCookingMethodFlag({ name, isFried }),
    hasIndustrialAdditives: INDUSTRIAL_ADDITIVE_REGEX.test(ingredients),
    upfAdditiveFlags: extractUpfAdditiveFlags(ingredients),
    isHomemade: HOMEMADE_INDICATOR_REGEX.test(combined),
    isIndustrialFry: INDUSTRIAL_FRY_INDICATOR_REGEX.test(combined),
    isExplicitlyUnsweetened,
    isPureJuiceOrPlantMilk:
      isExplicitlyUnsweetened && PURE_JUICE_OR_PLANT_MILK_REGEX.test(name),
    isCulinaryIngredient: CULINARY_INGREDIENT_REGEX.test(name),
    detectedBrand: resolveDetectedBrand({ query, name }),
  };
};

const resolveWholeFoodNoteKey = ({ ctx }: { ctx: ClassificationContext }): string => {
  if (ctx.isPureJuiceOrPlantMilk) return "aiRecommendation.lookup.unsweetenedJuiceNote";
  if (POTATO_FRIES_REGEX.test(ctx.name) && ctx.isHomemade) {
    return "aiRecommendation.lookup.homemadeFriedPotatoesNote";
  }
  if (ctx.isFried && !ctx.isHomemade) {
    return "aiRecommendation.lookup.friedWholeFoodNuanceNote";
  }
  return "aiRecommendation.lookup.wholeFoodNote";
};

const isCottageDessertName = ({ ctx }: { ctx: ClassificationContext }): boolean => {
  if (!COTTAGE_CHEESE_REGEX.test(ctx.name)) return false;
  return COTTAGE_DESSERT_REGEX.test(ctx.name);
};

const isFriedNotHomemade = ({ ctx }: { ctx: ClassificationContext }): boolean => {
  if (!ctx.isFried) return false;
  return !ctx.isHomemade;
};

type UsdaIntent = ReturnType<typeof evaluateFoodRecordIntent>;

const buildIntentSharedFields = ({ intent }: { intent: UsdaIntent }) => ({
  sourceName: intent.referenceCitation,
  preparationOrigin: intent.preparationOrigin,
  recordGroundingStatus: intent.groundingStatus,
  referenceCitation: intent.referenceCitation,
  taxonomyVersion: TAXONOMY_VERSION,
});

type IntentSharedFields = ReturnType<typeof buildIntentSharedFields>;

const buildIntentBranchResult = ({
  ctx,
  intent,
  shared,
  lookupStatus,
  novaGroup,
  sourceNoteKey,
  isContextDependent,
  isHomemadePrepared = intent
    ? intent.preparationOrigin === "homemade"
    : false,
  cookingMethodFlag = ctx ? ctx.cookingMethodFlag : null,
  sourceType,
  matchConfidence,
  groundingStatus,
  upfAdditiveFlags = [],
  suppressVerifiedBadge = false,
}: {
  ctx?: ClassificationContext;
  intent?: UsdaIntent;
  shared: IntentSharedFields;
  lookupStatus: FoodReferenceLookupResult["lookupStatus"];
  novaGroup: FoodReferenceLookupResult["novaGroup"];
  sourceNoteKey: string;
  isContextDependent: boolean;
  isHomemadePrepared?: boolean;
  cookingMethodFlag?: FoodReferenceLookupResult["cookingMethodFlag"];
  sourceType: FoodReferenceLookupResult["sourceType"];
  matchConfidence: FoodReferenceLookupResult["matchConfidence"];
  groundingStatus: FoodReferenceLookupResult["groundingStatus"];
  upfAdditiveFlags?: string[];
  suppressVerifiedBadge?: boolean;
}): FoodReferenceLookupResult =>
  buildVersionedResult({
    ...shared,
    lookupStatus,
    novaGroup,
    sourceNoteKey,
    isContextDependent,
    isHomemadePrepared,
    cookingMethodFlag,
    sourceType,
    matchConfidence,
    groundingStatus,
    upfAdditiveFlags,
    suppressVerifiedBadge,
  });

const classifyNeedsIngredientCheckIntent = ({
  ctx,
  intent,
  shared,
}: {
  ctx: ClassificationContext;
  intent: UsdaIntent;
  shared: IntentSharedFields;
}): FoodReferenceLookupResult =>
  buildIntentBranchResult({
    ctx,
    intent,
    shared,
    lookupStatus: "context_dependent",
    novaGroup: null,
    sourceNoteKey: isCottageDessertName({ ctx })
      ? "aiRecommendation.lookup.cottageCheeseDessertNote"
      : "aiRecommendation.lookup.needsIngredientCheckNote",
    isContextDependent: true,
    sourceType: "fao_nova_reference",
    matchConfidence: "low",
    groundingStatus: "ambiguous",
    upfAdditiveFlags: intent.upfAdditiveFlags,
    suppressVerifiedBadge: true,
  });

const classifyNova4Intent = ({
  ctx,
  intent,
  shared,
}: {
  ctx: ClassificationContext;
  intent: UsdaIntent;
  shared: IntentSharedFields;
}): FoodReferenceLookupResult =>
  buildIntentBranchResult({
    ctx,
    intent,
    shared,
    lookupStatus: "verified",
    novaGroup: 4,
    sourceNoteKey: COTTAGE_CHEESE_REGEX.test(ctx.combined)
      ? "aiRecommendation.lookup.commercialCottageAdditivesNote"
      : "aiRecommendation.lookup.industrialUpfNote",
    isContextDependent: false,
    isHomemadePrepared: false,
    sourceType: "off_nova_additive",
    matchConfidence: "high",
    groundingStatus: "verified",
    upfAdditiveFlags: intent.upfAdditiveFlags,
  });

const classifyNova2Intent = ({
  ctx,
  shared,
}: {
  ctx: ClassificationContext;
  shared: IntentSharedFields;
}): FoodReferenceLookupResult =>
  buildIntentBranchResult({
    ctx,
    shared,
    lookupStatus: "verified",
    novaGroup: 2,
    sourceNoteKey: "aiRecommendation.lookup.culinaryIngredientNote",
    isContextDependent: false,
    isHomemadePrepared: ctx.isHomemade,
    cookingMethodFlag: null,
    sourceType: "fao_nova_reference",
    matchConfidence: "high",
    groundingStatus: "verified",
  });

const classifyNova3Intent = ({
  shared,
}: {
  shared: IntentSharedFields;
}): FoodReferenceLookupResult =>
  buildIntentBranchResult({
    shared,
    lookupStatus: "context_dependent",
    novaGroup: 3,
    sourceNoteKey: "aiRecommendation.lookup.cottageCheeseNuanceNote",
    isContextDependent: true,
    isHomemadePrepared: false,
    sourceType: "fao_nova_reference",
    matchConfidence: "medium",
    groundingStatus: "ambiguous",
  });

const classifyNova1Intent = ({
  ctx,
  intent,
  shared,
}: {
  ctx: ClassificationContext;
  intent: UsdaIntent;
  shared: IntentSharedFields;
}): FoodReferenceLookupResult => {
  const friedAmbiguous = isFriedNotHomemade({ ctx });
  return buildIntentBranchResult({
    ctx,
    intent,
    shared,
    lookupStatus: friedAmbiguous ? "context_dependent" : "verified",
    novaGroup: 1,
    sourceNoteKey: resolveWholeFoodNoteKey({ ctx }),
    isContextDependent: friedAmbiguous,
    sourceType: "fao_nova_reference",
    matchConfidence: friedAmbiguous ? "medium" : "high",
    groundingStatus: friedAmbiguous ? "ambiguous" : "verified",
  });
};

const resolveUnverifiedIntentNoteKey = ({
  ctx,
  isUnverified,
}: {
  ctx: ClassificationContext;
  isUnverified: boolean;
}): string => {
  if (isUnverified) return "aiRecommendation.lookup.unverifiedLimitNote";
  if (POTATO_FRIES_REGEX.test(ctx.name)) {
    return "aiRecommendation.lookup.friedPotatoesNuanceNote";
  }
  return "aiRecommendation.lookup.culinaryDishNuanceNote";
};

const classifyUnverifiedOrCulinaryIntent = ({
  ctx,
  intent,
  shared,
}: {
  ctx: ClassificationContext;
  intent: UsdaIntent;
  shared: IntentSharedFields;
}): FoodReferenceLookupResult => {
  const isUnverified = intent.groundingStatus === "unverified_item";
  return buildIntentBranchResult({
    ctx,
    intent,
    shared,
    lookupStatus: isUnverified ? "unverified_lookup" : "context_dependent",
    novaGroup: null,
    sourceNoteKey: resolveUnverifiedIntentNoteKey({ ctx, isUnverified }),
    isContextDependent: !isUnverified,
    sourceType: isUnverified ? "unverified" : "fao_nova_reference",
    matchConfidence: isUnverified ? "low" : "medium",
    groundingStatus: isUnverified ? "unverified" : "ambiguous",
    suppressVerifiedBadge: intent.suppressVerifiedBadge,
  });
};

const classifyByUsdaIntent = ({
  query,
  ctx,
}: {
  query: FoodReferenceLookupQuery;
  ctx: ClassificationContext;
}): FoodReferenceLookupResult => {
  const intent = evaluateFoodRecordIntent({
    fdcId: query.fdcId,
    dataType: query.dataType as UsdaDataType | string,
    description: ctx.name,
    foodCategoryId: ctx.categoryId,
    brandOwner: ctx.detectedBrand,
    ingredients: ctx.ingredients,
    hasNutrientData: ctx.nutrients !== undefined,
  });
  const shared = buildIntentSharedFields({ intent });
  if (intent.groundingStatus === "needs_ingredient_check") {
    return classifyNeedsIngredientCheckIntent({ ctx, intent, shared });
  }
  if (intent.novaGroup === 4) return classifyNova4Intent({ ctx, intent, shared });
  if (intent.novaGroup === 2) return classifyNova2Intent({ ctx, shared });
  if (intent.novaGroup === 3) return classifyNova3Intent({ shared });
  if (intent.novaGroup === 1) return classifyNova1Intent({ ctx, intent, shared });
  return classifyUnverifiedOrCulinaryIntent({ ctx, intent, shared });
};

const buildHeuristicResult = ({
  ctx,
  lookupStatus,
  novaGroup,
  sourceName,
  sourceNoteKey,
  isContextDependent,
  isHomemadePrepared,
  cookingMethodFlag = ctx.cookingMethodFlag,
  sourceType,
  matchConfidence,
  preparationOrigin,
  recordGroundingStatus,
  upfAdditiveFlags = [],
  suppressVerifiedBadge = false,
}: {
  ctx: ClassificationContext;
  lookupStatus: FoodReferenceLookupResult["lookupStatus"];
  novaGroup: FoodReferenceLookupResult["novaGroup"];
  sourceName: string | null;
  sourceNoteKey: string;
  isContextDependent: boolean;
  isHomemadePrepared?: boolean;
  cookingMethodFlag?: FoodReferenceLookupResult["cookingMethodFlag"];
  sourceType: FoodReferenceLookupResult["sourceType"];
  matchConfidence: FoodReferenceLookupResult["matchConfidence"];
  preparationOrigin?: FoodReferenceLookupResult["preparationOrigin"];
  recordGroundingStatus?: FoodReferenceLookupResult["recordGroundingStatus"];
  upfAdditiveFlags?: string[];
  suppressVerifiedBadge?: boolean;
}): FoodReferenceLookupResult =>
  buildVersionedResult({
    lookupStatus,
    novaGroup,
    sourceName,
    sourceNoteKey,
    isContextDependent,
    ...(isHomemadePrepared !== undefined ? { isHomemadePrepared } : {}),
    cookingMethodFlag,
    sourceType,
    matchConfidence,
    ...(preparationOrigin !== undefined ? { preparationOrigin } : {}),
    ...(recordGroundingStatus !== undefined ? { recordGroundingStatus } : {}),
    upfAdditiveFlags,
    suppressVerifiedBadge,
  });

const buildPlainHeuristicResult = ({
  ctx,
  lookupStatus,
  novaGroup,
  sourceName,
  sourceNoteKey,
  isContextDependent,
  isHomemadePrepared,
  sourceType,
  matchConfidence,
}: {
  ctx: ClassificationContext;
  lookupStatus: FoodReferenceLookupResult["lookupStatus"];
  novaGroup: FoodReferenceLookupResult["novaGroup"];
  sourceName: string | null;
  sourceNoteKey: string;
  isContextDependent: boolean;
  isHomemadePrepared?: boolean;
  sourceType: FoodReferenceLookupResult["sourceType"];
  matchConfidence: FoodReferenceLookupResult["matchConfidence"];
}): FoodReferenceLookupResult =>
  buildResult({
    lookupStatus,
    novaGroup,
    sourceName,
    sourceNoteKey,
    isContextDependent,
    ...(isHomemadePrepared !== undefined ? { isHomemadePrepared } : {}),
    cookingMethodFlag: ctx.cookingMethodFlag,
    sourceType,
    matchConfidence,
  });

const classifyCottageCheese = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult => {
  if (ctx.hasIndustrialAdditives) {
    return buildHeuristicResult({
      ctx,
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
    });
  }
  if (COTTAGE_DESSERT_REGEX.test(ctx.name)) {
    return buildHeuristicResult({
      ctx,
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
      suppressVerifiedBadge: true,
    });
  }
  return buildHeuristicResult({
    ctx,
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
  });
};

const isHomemadePotatoFries = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (!ctx.isHomemade) return false;
  if (ctx.isIndustrialFry) return false;
  return ctx.categoryId !== 21;
};

const isIndustrialPotatoFries = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (ctx.isIndustrialFry) return true;
  if (ctx.categoryId === 21) return true;
  return ctx.hasIndustrialAdditives;
};

const classifyPotatoFries = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult => {
  if (isHomemadePotatoFries({ ctx })) {
    return buildHeuristicResult({
      ctx,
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
    });
  }
  if (isIndustrialPotatoFries({ ctx })) {
    return buildHeuristicResult({
      ctx,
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
    });
  }
  return buildHeuristicResult({
    ctx,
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
    suppressVerifiedBadge: true,
  });
};

const resolveDairyNutrients = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): NonNullable<ClassificationContext["nutrients"]> | null => {
  if (ctx.categoryId !== 1) return null;
  const nutrients = ctx.nutrients;
  if (!nutrients) return null;
  if (nutrients.calories <= 0) return null;
  return nutrients;
};

const isHighSugarDairy = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  const nutrients = resolveDairyNutrients({ ctx });
  if (!nutrients) return false;
  const sugarPct =
    ((nutrients.sugars * 4) / Math.max(1, nutrients.calories)) * 100;
  if (nutrients.sugars < 12) return false;
  return sugarPct >= 30;
};

const resolveWholeFoodScope = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): { isWholeName: boolean; matches: boolean } => {
  const isWholeName = WHOLE_FOOD_NAME_REGEX.test(ctx.name);
  if (isWholeName) return { isWholeName: true, matches: true };
  const categoryId = ctx.categoryId;
  if (categoryId === undefined) return { isWholeName: false, matches: false };
  return {
    isWholeName: false,
    matches: WHOLE_FOOD_CATEGORY_IDS.has(categoryId),
  };
};

const isEligibleWholeFoodMatch = ({
  ctx,
  scope,
}: {
  ctx: ClassificationContext;
  scope: { isWholeName: boolean; matches: boolean };
}): boolean => {
  if (!scope.matches) return false;
  if (SUGARY_BEVERAGE_OR_JUICE_REGEX.test(ctx.name)) return false;
  if (isHighSugarDairy({ ctx })) return false;
  return !ctx.isIndustrialFry;
};

const buildWholeFoodResult = ({
  ctx,
  isWholeName,
}: {
  ctx: ClassificationContext;
  isWholeName: boolean;
}): FoodReferenceLookupResult => {
  if (isFriedNotHomemade({ ctx })) {
    return buildPlainHeuristicResult({
      ctx,
      lookupStatus: "context_dependent",
      novaGroup: 1,
      sourceName: REF_FAO_WHO,
      sourceNoteKey: "aiRecommendation.lookup.friedWholeFoodNuanceNote",
      isContextDependent: true,
      sourceType: "fao_nova_reference",
      matchConfidence: "medium",
    });
  }
  return buildPlainHeuristicResult({
    ctx,
    lookupStatus: "verified",
    novaGroup: 1,
    sourceName: REF_FAO_USDA,
    sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
    isContextDependent: false,
    isHomemadePrepared: ctx.isHomemade,
    sourceType: isWholeName ? "fao_nova_reference" : "usda_category_rule",
    matchConfidence: isWholeName ? "high" : "medium",
  });
};

const classifyWholeFoodMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  const scope = resolveWholeFoodScope({ ctx });
  if (!isEligibleWholeFoodMatch({ ctx, scope })) return null;
  return buildWholeFoodResult({ ctx, isWholeName: scope.isWholeName });
};

const isTraditionalOrModerate = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (TRADITIONAL_MODERATE_NAME_REGEX.test(ctx.name)) return true;
  const categoryId = ctx.categoryId;
  if (categoryId === undefined) return false;
  return MODERATE_CATEGORY_IDS.has(categoryId);
};

const classifyTraditionalMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (!isTraditionalOrModerate({ ctx })) return null;
  return buildPlainHeuristicResult({
    ctx,
    lookupStatus: "context_dependent",
    novaGroup: null,
    sourceName: REF_FAO_NOVA_2019,
    sourceNoteKey: "aiRecommendation.lookup.culinaryDishNuanceNote",
    isContextDependent: true,
    isHomemadePrepared: ctx.isHomemade,
    sourceType: "fao_nova_reference",
    matchConfidence: "medium",
  });
};

const classifyProcessedCautionMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (ctx.categoryId === undefined) return null;
  if (!PROCESSED_CAUTION_CATEGORY_IDS.has(ctx.categoryId)) return null;
  return buildPlainHeuristicResult({
    ctx,
    lookupStatus: "context_dependent",
    novaGroup: null,
    sourceName: REF_FAO_NOVA_2019,
    sourceNoteKey: "aiRecommendation.lookup.brandedOrRestaurantNuanceNote",
    isContextDependent: true,
    sourceType: "usda_category_rule",
    matchConfidence: "low",
  });
};

const classifyCottageMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (!COTTAGE_CHEESE_REGEX.test(ctx.combined)) return null;
  return classifyCottageCheese({ ctx });
};

const classifyCulinaryIngredientMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (!ctx.isCulinaryIngredient) return null;
  if (ctx.hasIndustrialAdditives) return null;
  return buildHeuristicResult({
    ctx,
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
  });
};

const classifyPureJuiceMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (!ctx.isPureJuiceOrPlantMilk) return null;
  if (ctx.hasIndustrialAdditives) return null;
  return buildHeuristicResult({
    ctx,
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
  });
};

const classifyPotatoFriesMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (!POTATO_FRIES_REGEX.test(ctx.combined)) return null;
  return classifyPotatoFries({ ctx });
};

const classifyIndustrialUpfMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult | null => {
  if (!isUltraProcessedHeuristicMatch({ ctx })) return null;
  return buildHeuristicResult({
    ctx,
    lookupStatus: "verified",
    novaGroup: 4,
    sourceName: REF_FAO_WHO,
    sourceNoteKey: "aiRecommendation.lookup.industrialUpfNote",
    isContextDependent: false,
    sourceType: ctx.hasIndustrialAdditives
      ? "off_nova_additive"
      : "fao_nova_reference",
    matchConfidence: "high",
    preparationOrigin: "commercial_ultra_processed",
    recordGroundingStatus: "verified_item",
    upfAdditiveFlags: ctx.upfAdditiveFlags,
  });
};

const isSugaryDrinkHeuristic = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (!SUGARY_BEVERAGE_OR_JUICE_REGEX.test(ctx.name)) return false;
  if (ctx.isExplicitlyUnsweetened) return false;
  const nutrients = ctx.nutrients;
  if (!nutrients) return false;
  if (nutrients.sugars < 12) return false;
  return nutrients.fiber < 1.5;
};

const isSweetenedFalsePositive = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (!ctx.isExplicitlyUnsweetened) return false;
  if (!/\bsweetened\b/i.test(ctx.name)) return false;
  return !CORE_UPF_NAME_REGEX.test(ctx.name);
};

const matchesIndustrialUpfName = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (PICKLE_RELISH_REGEX.test(ctx.name)) return false;
  if (!INDUSTRIAL_UPF_NAME_REGEX.test(ctx.name)) return false;
  return !isSweetenedFalsePositive({ ctx });
};

const hasUltraProcessedCategory = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (ctx.categoryId === undefined) return false;
  return ULTRA_PROCESSED_CATEGORY_IDS.has(ctx.categoryId);
};

const hasUltraNutrientMarkers = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  const nutrients = ctx.nutrients;
  if (!nutrients) return false;
  if (nutrients.transFat >= 0.5) return true;
  return nutrients.alcoholG >= 5;
};

const isUltraProcessedHeuristicMatch = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): boolean => {
  if (hasUltraProcessedCategory({ ctx })) return true;
  if (matchesIndustrialUpfName({ ctx })) return true;
  if (ctx.hasIndustrialAdditives) return true;
  if (isSugaryDrinkHeuristic({ ctx })) return true;
  return hasUltraNutrientMarkers({ ctx });
};

type HeuristicClassifier = (args: {
  ctx: ClassificationContext;
}) => FoodReferenceLookupResult | null;

const HEURISTIC_CLASSIFIERS: readonly HeuristicClassifier[] = [
  classifyCottageMatch,
  classifyCulinaryIngredientMatch,
  classifyPureJuiceMatch,
  classifyPotatoFriesMatch,
  classifyIndustrialUpfMatch,
  classifyWholeFoodMatch,
  classifyTraditionalMatch,
  classifyProcessedCautionMatch,
];

const buildFallbackHeuristicResult = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult =>
  buildPlainHeuristicResult({
    ctx,
    lookupStatus: "unverified_lookup",
    novaGroup: null,
    sourceName: null,
    sourceNoteKey: "aiRecommendation.lookup.unverifiedLimitNote",
    isContextDependent: false,
    sourceType: "unverified",
    matchConfidence: "low",
  });

const classifyByHeuristics = ({
  ctx,
}: {
  ctx: ClassificationContext;
}): FoodReferenceLookupResult => {
  for (const classifier of HEURISTIC_CLASSIFIERS) {
    const result = classifier({ ctx });
    if (result) return result;
  }
  return buildFallbackHeuristicResult({ ctx });
};

const hasQueryDataType = ({ query }: { query: FoodReferenceLookupQuery }): boolean => {
  if (query.dataType === undefined) return false;
  return query.dataType !== null;
};

export const classifyFoodReference = (
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult => {
  const ctx = buildClassificationContext({ query });
  if (hasQueryDataType({ query })) {
    return classifyByUsdaIntent({ query, ctx });
  }
  return classifyByHeuristics({ ctx });
};
