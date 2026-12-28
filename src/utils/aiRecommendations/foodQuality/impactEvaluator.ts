import type { Food, MealTime } from "@/src/screens/home/types";
import type {
  MenstrualCyclePhase,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { isSupplementFoodEntry } from "@/src/utils/nutritionSystem/supplementUtils";
import {
  FRIED_OR_HEAVY_NAME_REGEX,
  SUGARY_BEVERAGE_OR_JUICE_REGEX,
  getFoodIngredientsText,
  resolveGroundingStatus,
  resolveNutrientMathGrounding,
} from "../referenceLookup";
import type {
  AnalyzedFoodImpact,
  ClinicalConditionFlags,
  FoodImpactTone,
  FoodQualityTier,
  FoodReferenceLookupProvider,
  FoodReferenceLookupResult,
  LocalizedTextRef,
  ResolvedSportContext,
} from "../types";
import {
  classifyFoodQualityFromContext,
  type FoodQualityClassificationResult,
} from "./classification";
import { extractFoodNutrients, type NormalizedNutrients } from "./nutrients";

export interface FoodUserContext {
  state: NutritionSystemState;
  clinical: ClinicalConditionFlags;
  sport: ResolvedSportContext;
  menstrualPhase: MenstrualCyclePhase;
  poorSleep: boolean;
  lateCaffeine: boolean;
  referenceLookup?: FoodReferenceLookupProvider;
}

interface ExtractedFoodMetadata {
  displayName: string;
  combinedFoodName: string;
  categoryId: number | undefined;
  isSupplement: boolean;
  rawDataType: string | null;
  rawFdcId: number | null;
  rawBrandOwner: string | null;
  ingredientsText: string | undefined;
}

interface PersonalImpactDelta {
  impactTone: FoodImpactTone;
  personalImpact: LocalizedTextRef;
}

interface ImpactRuleInput {
  ctx: FoodUserContext;
  mealTime: MealTime;
  isSupplement: boolean;
  combinedFoodName: string;
  nutrients: NormalizedNutrients;
  tier: FoodQualityTier;
  lookup: FoodReferenceLookupResult;
}

interface ImpactRule {
  matches: (input: ImpactRuleInput) => boolean;
  apply: (input: ImpactRuleInput) => PersonalImpactDelta;
}

const GRAPEFRUIT_RE = /(grapefruit|جريب.?فروت|كريب.?فروت)/i;
const GLUTEN_FREE_RE = /(gluten.?free|خالي.?من.?الجلوتين)/i;
const GLUTEN_CONTAINING_RE =
  /(wheat|barley|rye|malt|triticale|bread|pasta|pastry|pizza|cake|cookie|biscuit|flour|noodle|قمح|شعير|خبز|مكرونة|معجنات|بيتزا|كيك|بسكويت|دقيق|طحين|شعيرية)/i;
const MIGRAINE_CURED_RE =
  /(pepperoni|bacon|sausage|salami|deli|ham|hot dog|cured|aged cheese|ببروني|سجق|لانشون|سلامي|مرتديلا|هوت دوج|لحم مدخن|لحم معالج)/i;
const GOUT_PURINE_RE =
  /(liver|kidney|organ|sardine|anchov|shellfish|shrimp|beef|red meat|lamb|كبدة|كبد|سردين|أنشوجة|جمبري|مأكولات بحرية|لحم أحمر)/i;
const OXALATE_FOOD_RE =
  /(spinach|beet|rhubarb|almond|peanut|wheat bran|سبانخ|بنجر|شمندر|راوند|لوز|فول سوداني|نخالة)/i;
const COTTAGE_CHEESE_RE = /(cottage cheese|جبن قريش|جبنة قريش|قريش)/i;
const DIGITS_ONLY_RE = /^\d+$/;

const PERSONAL_IMPACT_RULES: readonly ImpactRule[] = [
  {
    matches: (i) => i.isSupplement,
    apply: () => ({
      impactTone: "neutral",
      personalImpact: { key: "aiRecommendation.foodImpacts.supplementTracked" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.grapefruitSensitiveMed &&
      GRAPEFRUIT_RE.test(i.combinedFoodName),
    apply: () => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.grapefruitDrugCaution",
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.celiac &&
      !GLUTEN_FREE_RE.test(i.combinedFoodName) &&
      GLUTEN_CONTAINING_RE.test(i.combinedFoodName),
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.celiacGlutenCaution" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.state.profile.physiologicalStatus === "pregnant" &&
      (i.nutrients.alcoholG > 0 || i.nutrients.caffeineMg >= 150),
    apply: () => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.pregnantCaffeineOrAlcoholCaution",
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.kidneyCaution &&
      (i.nutrients.protein >= 35 ||
        i.nutrients.sodiumMg >= 600 ||
        i.nutrients.potassiumMg >= 700),
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.kidneyLoadCaution" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.hypertension &&
      (i.nutrients.sodiumMg >= 450 ||
        (i.tier === "ultra_processed_limit" && i.nutrients.sodiumMg >= 250)),
    apply: (i) => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.hypertensionSodiumCaution",
        params: { sodium: Math.round(i.nutrients.sodiumMg) },
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.fattyLiver &&
      SUGARY_BEVERAGE_OR_JUICE_REGEX.test(i.combinedFoodName) &&
      i.nutrients.sugars >= 10,
    apply: (i) => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.fattyLiverFructoseCaution",
        params: { sugars: Math.round(i.nutrients.sugars) },
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.diabetesOrInsulinResistance &&
      i.nutrients.sugars >= 12 &&
      i.nutrients.fiber < 2,
    apply: (i) => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.diabetesGlycemicCaution",
        params: { sugars: Math.round(i.nutrients.sugars) },
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.migraine && MIGRAINE_CURED_RE.test(i.combinedFoodName),
    apply: () => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.migraineNitrateCaution",
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.dyslipidemia &&
      (i.nutrients.saturatedFat >= 5 || i.nutrients.transFat >= 0.5),
    apply: (i) => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.ldlSaturatedFatCaution",
        params: { satFat: Math.round(i.nutrients.saturatedFat) },
      },
    }),
  },
  {
    matches: (i) => i.nutrients.alcoholG > 0,
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.alcoholCaution" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.gout &&
      ((SUGARY_BEVERAGE_OR_JUICE_REGEX.test(i.combinedFoodName) &&
        i.nutrients.sugars >= 12) ||
        GOUT_PURINE_RE.test(i.combinedFoodName)),
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.goutTriggerCaution" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.kidneyStones && OXALATE_FOOD_RE.test(i.combinedFoodName),
    apply: () => ({
      impactTone: "neutral",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.kidneyStonesOxalateTip",
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.giRefluxOrIbs &&
      (i.tier === "ultra_processed_limit" ||
        FRIED_OR_HEAVY_NAME_REGEX.test(i.combinedFoodName) ||
        i.nutrients.caffeineMg >= 80),
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.giIrritationCaution" },
    }),
  },
  {
    matches: (i) =>
      i.nutrients.caffeineMg >= 40 &&
      (i.mealTime === "dinner" || i.ctx.lateCaffeine || i.ctx.poorSleep),
    apply: (i) => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.caffeineSleepCaution",
        params: { caffeine: Math.round(i.nutrients.caffeineMg) },
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.poorSleep &&
      i.tier === "ultra_processed_limit" &&
      i.nutrients.sugars >= 10,
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.poorSleepSugarSpike" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.state.profile.goal === "cut" &&
      (i.tier === "ultra_processed_limit" ||
        (i.nutrients.calories >= 350 &&
          i.nutrients.protein < 10 &&
          i.nutrients.fiber < 3)),
    apply: () => ({
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.cutLowSatietyCaution" },
    }),
  },
  {
    matches: (i) =>
      i.tier === "ultra_processed_limit" &&
      i.ctx.sport.hasTrainingToday &&
      (i.ctx.sport.discipline === "endurance" ||
        i.ctx.sport.discipline === "explosive") &&
      i.nutrients.carbs >= 25 &&
      i.nutrients.saturatedFat < 4 &&
      i.nutrients.transFat < 0.5,
    apply: () => ({
      impactTone: "neutral",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.quickWorkoutFuelModerate",
      },
    }),
  },
  {
    matches: (i) => i.tier === "ultra_processed_limit",
    apply: () => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.ultraProcessedSatietyCaution",
      },
    }),
  },
  {
    matches: (i) => i.tier === "processed_caution",
    apply: () => ({
      impactTone: "caution",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.processedCautionGeneric",
      },
    }),
  },
  {
    matches: (i) =>
      (i.ctx.clinical.anemiaOrLowIron || i.ctx.menstrualPhase === "menstrual") &&
      i.nutrients.ironMg >= 2,
    apply: (i) => ({
      impactTone: "positive",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.ironSupportPositive",
        params: { iron: i.nutrients.ironMg.toFixed(1) },
      },
    }),
  },
  {
    matches: (i) =>
      i.nutrients.omega3G >= 0.4 ||
      (i.ctx.state.profile.sunExposure === "minimal" &&
        i.nutrients.vitaminDMcg >= 2),
    apply: () => ({
      impactTone: "positive",
      personalImpact: { key: "aiRecommendation.foodImpacts.omega3VitDSupport" },
    }),
  },
  {
    matches: (i) =>
      i.ctx.sport.hasTrainingToday &&
      i.nutrients.protein >= 18 &&
      i.nutrients.saturatedFat <= 5,
    apply: (i) => ({
      impactTone: "positive",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.trainingProteinRecovery",
        params: { protein: Math.round(i.nutrients.protein) },
      },
    }),
  },
  {
    matches: (i) =>
      i.nutrients.fiber >= 4 &&
      (i.ctx.clinical.diabetesOrInsulinResistance ||
        i.ctx.state.profile.goal === "cut"),
    apply: (i) => ({
      impactTone: "positive",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.fiberGlycemicSatietyPositive",
        params: { fiber: Math.round(i.nutrients.fiber) },
      },
    }),
  },
  {
    matches: (i) =>
      i.ctx.clinical.hypertension &&
      i.nutrients.potassiumMg >= 300 &&
      i.nutrients.sodiumMg < 150,
    apply: () => ({
      impactTone: "positive",
      personalImpact: { key: "aiRecommendation.foodImpacts.potassiumBpPositive" },
    }),
  },
  {
    matches: (i) => i.tier === "unverified",
    apply: () => ({
      impactTone: "neutral",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.unverifiedLookupCaution",
      },
    }),
  },
  {
    matches: (i) => i.tier === "context_dependent",
    apply: (i) =>
      COTTAGE_CHEESE_RE.test(i.combinedFoodName)
        ? {
            impactTone: i.nutrients.protein >= 12 ? "positive" : "neutral",
            personalImpact: {
              key: "aiRecommendation.foodImpacts.cottageCheeseBalancedFit",
              params: { protein: Math.round(i.nutrients.protein) },
            },
          }
        : {
            impactTone: "neutral",
            personalImpact: {
              key: "aiRecommendation.foodImpacts.contextDependentNuance",
            },
          },
  },
  {
    matches: (i) =>
      Boolean(i.lookup.isHomemadePrepared) &&
      i.lookup.cookingMethodFlag === "fried",
    apply: () => ({
      impactTone: "neutral",
      personalImpact: {
        key: "aiRecommendation.foodImpacts.homemadePotatoesBalancedFit",
      },
    }),
  },
  {
    matches: (i) => i.tier === "whole_nutrient_dense",
    apply: () => ({
      impactTone: "positive",
      personalImpact: { key: "aiRecommendation.foodImpacts.wholeFoodPositive" },
    }),
  },
];

function extractRawFdcId(
  food: Food,
  rawFood: Record<string, unknown>,
): number | null {
  if (
    food.food_source === "addon" ||
    typeof rawFood.addon_id === "string" ||
    String(food.id ?? "").startsWith("addon-")
  ) {
    return null;
  }
  if (typeof rawFood.fdc_id === "number" && Number.isFinite(rawFood.fdc_id)) {
    return rawFood.fdc_id;
  }
  if (typeof rawFood.fdcId === "number" && Number.isFinite(rawFood.fdcId)) {
    return rawFood.fdcId;
  }
  const idText = String(food.id ?? "");
  return DIGITS_ONLY_RE.test(idText) ? Number(idText) : null;
}

function extractFoodMetadata(
  food: Food,
  mealTime: MealTime,
  language?: string,
): ExtractedFoodMetadata {
  const isAr = language?.startsWith("ar");
  const displayName = isAr
    ? food.name_ar || food.name || food.foodName
    : food.name_en || food.name || food.foodName;
  const rawFood = food as Food & Record<string, unknown>;
  const rawDataType =
    (typeof rawFood.dataType === "string" && rawFood.dataType) ||
    (typeof food.food_source === "string" && food.food_source) ||
    null;
  const rawBrandOwner =
    typeof rawFood.brandOwner === "string"
      ? rawFood.brandOwner
      : typeof rawFood.brand_owner === "string"
        ? rawFood.brand_owner
        : null;

  return {
    displayName,
    combinedFoodName: `${food.name_en ?? food.name ?? ""} ${food.name_ar ?? ""}`,
    categoryId:
      food.category_id ??
      (food.wweia_category_number > 0 ? food.wweia_category_number : undefined),
    isSupplement: isSupplementFoodEntry(
      food as Partial<Food> & Record<string, unknown>,
      { mealTime },
    ),
    rawDataType,
    rawFdcId: extractRawFdcId(food, rawFood),
    rawBrandOwner,
    ingredientsText: getFoodIngredientsText(food),
  };
}

function evaluateBaseFoodQuality(
  meta: ExtractedFoodMetadata,
  nutrients: NormalizedNutrients,
  referenceLookup?: FoodReferenceLookupProvider,
): FoodQualityClassificationResult {
  return classifyFoodQualityFromContext({
    name: meta.combinedFoodName,
    categoryId: meta.categoryId,
    nutrients,
    isSupplement: meta.isSupplement,
    ingredientsText: meta.ingredientsText,
    dataType: meta.rawDataType,
    fdcId: meta.rawFdcId,
    brandOwner: meta.rawBrandOwner,
    referenceLookup,
  });
}

function getDefaultImpactDelta(tier: FoodQualityTier): PersonalImpactDelta {
  const impactTone: FoodImpactTone =
    tier === "whole_nutrient_dense"
      ? "positive"
      : tier === "ultra_processed_limit" || tier === "processed_caution"
        ? "caution"
        : "neutral";
  return {
    impactTone,
    personalImpact: { key: "aiRecommendation.foodImpacts.balancedNeutral" },
  };
}

function evaluateUserImpactAdjustment(
  input: ImpactRuleInput,
): PersonalImpactDelta {
  for (const rule of PERSONAL_IMPACT_RULES) {
    if (rule.matches(input)) {
      return rule.apply(input);
    }
  }
  return getDefaultImpactDelta(input.tier);
}

function resolveGroundingContract(
  food: Food,
  nutrients: NormalizedNutrients,
  lookup: FoodReferenceLookupResult,
) {
  const nutrientGrounding = resolveNutrientMathGrounding(food, nutrients);
  const resolvedMatchConfidence =
    lookup.matchConfidence ??
    (lookup.lookupStatus === "verified"
      ? "high"
      : lookup.lookupStatus === "context_dependent"
        ? "medium"
        : "low");
  const resolvedGroundingStatus = resolveGroundingStatus({
    lookupStatus: lookup.lookupStatus,
    matchConfidence: resolvedMatchConfidence,
    lookupErrorReason: lookup.lookupErrorReason ?? null,
    isContextDependent: lookup.isContextDependent,
    groundingStatus: lookup.groundingStatus,
  });
  const resolvedRecordGroundingStatus =
    lookup.recordGroundingStatus ??
    (resolvedGroundingStatus === "verified"
      ? "verified_item"
      : resolvedGroundingStatus === "low_confidence"
        ? "low_confidence"
        : resolvedGroundingStatus === "ambiguous"
          ? "ambiguous"
          : "unverified_item");
  const resolvedPreparationOrigin =
    lookup.preparationOrigin ??
    (lookup.isHomemadePrepared
      ? "homemade"
      : lookup.lookupStatus === "verified" && lookup.novaGroup === 1
        ? "whole_or_minimal"
        : lookup.lookupStatus === "verified" && lookup.novaGroup === 4
          ? "commercial_ultra_processed"
          : "unknown_origin");
  const resolvedSuppressVerifiedBadge =
    lookup.suppressVerifiedBadge === true ||
    resolvedMatchConfidence === "low" ||
    resolvedRecordGroundingStatus === "needs_ingredient_check" ||
    resolvedRecordGroundingStatus === "unverified_item" ||
    resolvedRecordGroundingStatus === "low_confidence" ||
    (lookup.ingredientCompleteness === "missing" &&
      (resolvedPreparationOrigin === "commercial_standard" ||
        resolvedPreparationOrigin === "unknown_origin"));

  return {
    nutrientGrounding,
    resolvedMatchConfidence,
    resolvedGroundingStatus,
    resolvedRecordGroundingStatus,
    resolvedPreparationOrigin,
    resolvedSuppressVerifiedBadge,
  };
}

export const evaluateFoodImpactForUser = (
  food: Food,
  mealTime: MealTime,
  ctx: FoodUserContext,
  language?: string,
): AnalyzedFoodImpact => {
  const meta = extractFoodMetadata(food, mealTime, language);
  const nutrients = extractFoodNutrients(food);
  const baseQuality = evaluateBaseFoodQuality(meta, nutrients, ctx.referenceLookup);
  const adjustment = evaluateUserImpactAdjustment({
    ctx,
    mealTime,
    isSupplement: meta.isSupplement,
    combinedFoodName: meta.combinedFoodName,
    nutrients,
    tier: baseQuality.tier,
    lookup: baseQuality.lookup,
  });
  const grounding = resolveGroundingContract(food, nutrients, baseQuality.lookup);
  const { lookup } = baseQuality;

  return {
    id: food.id,
    name: meta.displayName,
    name_en: food.name_en ?? food.name,
    name_ar: food.name_ar,
    mealTime,
    categoryId: meta.categoryId,
    qualityTier: baseQuality.tier,
    impactTone: adjustment.impactTone,
    lookupStatus: lookup.lookupStatus,
    groundingStatus: grounding.resolvedGroundingStatus,
    novaGroup: lookup.novaGroup,
    lookupSource: lookup.sourceName,
    sourceType:
      lookup.sourceType ??
      (lookup.lookupStatus === "unverified_lookup"
        ? "unverified"
        : "fao_nova_reference"),
    matchConfidence: grounding.resolvedMatchConfidence,
    nutrientSourceType: grounding.nutrientGrounding.nutrientSourceType,
    nutrientMatchConfidence: grounding.nutrientGrounding.nutrientMatchConfidence,
    lookupErrorReason: lookup.lookupErrorReason ?? null,
    lookupNoteRef: { key: lookup.sourceNoteKey },
    cookingAndNutrientNoteRefs: baseQuality.cookingAndNutrientNotes,
    positiveHighlightRefs: baseQuality.positiveHighlights,
    nutrients,
    qualityReasons: baseQuality.reasons,
    personalImpact: adjustment.personalImpact,
    ...(lookup.fdcId !== undefined ? { fdcId: lookup.fdcId } : {}),
    ...(lookup.dataType !== undefined ? { dataType: lookup.dataType } : {}),
    ...(lookup.ingredientsInspected !== undefined
      ? { ingredientsInspected: lookup.ingredientsInspected }
      : {}),
    ...(lookup.ingredientCompleteness !== undefined
      ? { ingredientCompleteness: lookup.ingredientCompleteness }
      : {}),
    ...(lookup.sourceSyncDate !== undefined
      ? { sourceSyncDate: lookup.sourceSyncDate }
      : {}),
    preparationOrigin: grounding.resolvedPreparationOrigin,
    recordGroundingStatus: grounding.resolvedRecordGroundingStatus,
    suppressVerifiedBadge: grounding.resolvedSuppressVerifiedBadge,
    ...(lookup.referenceCitation !== undefined
      ? { referenceCitation: lookup.referenceCitation }
      : {}),
    ...(lookup.nutritionalCaveats !== undefined
      ? { nutritionalCaveats: lookup.nutritionalCaveats }
      : {}),
  };
};
