import type { Food, MealTime } from "@/src/screens/home/types";
import type {
  MenstrualCyclePhase,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import { isSupplementFoodEntry } from "@/src/utils/nutritionSystem/supplementUtils";
import { formatLocalIsoDate } from "@/src/utils/nutritionSystem/semanticParser";
import {
  FRIED_OR_HEAVY_NAME_REGEX,
  getFoodIngredientsText,
  isVerifiedUltraProcessedEntry,
  lookupFoodClassification,
  MODERATE_CATEGORY_IDS,
  resolveGroundingStatus,
  resolveNutrientMathGrounding,
  resolveWithExternalLookupCache,
  SUGARY_BEVERAGE_OR_JUICE_REGEX,
  WHOLE_FOOD_CATEGORY_IDS,
  WHOLE_FOOD_NAME_REGEX,
} from "./referenceLookup";
import type {
  AnalyzedFoodImpact,
  ClinicalConditionFlags,
  ExtractedFoodNutrients,
  FoodHistoryInsights,
  FoodImpactTone,
  FoodQualitySummary,
  FoodQualityTier,
  FoodReferenceLookupProvider,
  FoodReferenceLookupResult,
  GroundingStatus,
  LocalizedTextRef,
  ResolvedSportContext,
} from "./types";

type AdditionalNutrientRow = {
  id?: number;
  amount?: number;
  value?: number;
};

const safeNum = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const getAdditionalNutrientMap = (food: Food): Map<number, number> => {
  const map = new Map<number, number>();
  const rawList = (food as Food & { additionalNutrients?: AdditionalNutrientRow[] })
    .additionalNutrients;
  if (!Array.isArray(rawList)) return map;
  for (const row of rawList) {
    if (!row || typeof row.id !== "number") continue;
    const amt = safeNum(row.amount ?? row.value);
    if (amt > 0) {
      map.set(row.id, (map.get(row.id) ?? 0) + amt);
    }
  }
  return map;
};

export const extractFoodNutrients = (food: Food): ExtractedFoodNutrients => {
  const mult = safeNum(food.multiplier) || 1;
  const extra = getAdditionalNutrientMap(food);

  const calories = safeNum(food.energy) * mult;
  const protein = safeNum(food.protein) * mult;
  const carbs = safeNum(food.carbohydrate) * mult;
  const fat = safeNum(food.total_fat ?? (food as { fat?: number }).fat) * mult;

  const fiber =
    (safeNum(food.fiber_total) || extra.get(1079) || extra.get(2033) || 0) * mult;

  const sugars =
    (safeNum(food.sugars_total) || extra.get(2000) || extra.get(1063) || 0) * mult;

  // Prefer USDA 1258 (Saturated Fat) when present; otherwise use scalar fatty_acids only if <= total fat
  const satFromExtra = extra.get(1258) ?? 0;
  const satFallback =
    satFromExtra > 0
      ? satFromExtra
      : Math.min(safeNum(food.fatty_acids), safeNum(food.total_fat));
  const saturatedFat = satFallback * mult;

  const transFat = (extra.get(1257) ?? 0) * mult;
  const sodiumMg = (safeNum(food.sodium) || extra.get(1093) || 0) * mult;
  const potassiumMg = (safeNum(food.potassium) || extra.get(1092) || 0) * mult;
  const ironMg = (safeNum(food.iron) || extra.get(1089) || 0) * mult;
  const calciumMg = (safeNum(food.calcium) || extra.get(1087) || 0) * mult;
  const vitaminCMg = (safeNum(food.vitamin_c) || extra.get(1162) || 0) * mult;

  const vitDFromExtra =
    extra.get(1114) ??
    ((extra.get(1111) ?? 0) + (extra.get(1112) ?? 0) ||
      (extra.get(1110) ?? 0) / 40);
  const vitaminDMcg = (safeNum(food.vitamin_d) || vitDFromExtra || 0) * mult;

  const caffeineMg = (safeNum(food.caffeine) || extra.get(1057) || 0) * mult;
  const alcoholG = (safeNum(food.alcohol) || extra.get(1018) || 0) * mult;
  const omega3G =
    ((extra.get(1278) ?? 0) + (extra.get(1272) ?? 0) + (extra.get(1404) ?? 0)) *
    mult;

  return {
    calories,
    protein,
    carbs,
    fat,
    fiber,
    sugars,
    saturatedFat,
    transFat,
    sodiumMg,
    potassiumMg,
    ironMg,
    calciumMg,
    vitaminCMg,
    vitaminDMcg,
    caffeineMg,
    alcoholG,
    omega3G,
  };
};

export interface FoodQualityClassificationResult {
  tier: FoodQualityTier;
  reasons: LocalizedTextRef[];
  lookup: FoodReferenceLookupResult;
  cookingAndNutrientNotes: LocalizedTextRef[];
  positiveHighlights: LocalizedTextRef[];
}

export const classifyFoodQuality = (
  name: string,
  categoryId: number | undefined,
  nutrients: ExtractedFoodNutrients,
  isSupplement: boolean,
  options?: {
    ingredientsText?: string;
    dataType?: string | null;
    fdcId?: number | null;
    brandOwner?: string | null;
    referenceLookup?: FoodReferenceLookupProvider;
  },
): FoodQualityClassificationResult => {
  if (isSupplement) {
    return {
      tier: "supplement",
      reasons: [{ key: "aiRecommendation.foodReasons.supplementEntry" }],
      lookup: {
        lookupStatus: "verified",
        novaGroup: null,
        sourceName: null,
        sourceNoteKey: "aiRecommendation.foodReasons.supplementEntry",
        isContextDependent: false,
        cookingMethodFlag: null,
        sourceType: "fao_nova_reference",
        matchConfidence: "high",
        lookupErrorReason: null,
        preparationOrigin: "commercial_standard",
        recordGroundingStatus: "verified_item",
        suppressVerifiedBadge: false,
      },
      cookingAndNutrientNotes: [],
      positiveHighlights: [],
    };
  }

  const ingredientsText = options?.ingredientsText;
  const externalResult = options?.referenceLookup
    ? resolveWithExternalLookupCache(options.referenceLookup, {
        name,
        categoryId,
        fdcId: options?.fdcId,
        dataType: options?.dataType,
        ingredientsText,
      })
    : null;
  const lookup =
    externalResult ??
    lookupFoodClassification({
      name,
      categoryId,
      fdcId: options?.fdcId,
      dataType: options?.dataType,
      brandOwner: options?.brandOwner,
      nutrients,
      ingredientsText,
    });

  const cookingAndNutrientNotes: LocalizedTextRef[] = [];
  const positiveHighlights: LocalizedTextRef[] = [];
  const kcal = Math.max(1, nutrients.calories);
  const satFatPct = ((nutrients.saturatedFat * 9) / kcal) * 100;
  const sugarPct = ((nutrients.sugars * 4) / kcal) * 100;
  const fiberPer100 = (nutrients.fiber / kcal) * 100;
  const proteinPct = ((nutrients.protein * 4) / kcal) * 100;

  const isWholeName = WHOLE_FOOD_NAME_REGEX.test(name);
  const isJuiceOrSugaryDrink = SUGARY_BEVERAGE_OR_JUICE_REGEX.test(name);
  const isFriedName =
    FRIED_OR_HEAVY_NAME_REGEX.test(name) || lookup.cookingMethodFlag === "fried" || lookup.cookingMethodFlag === "deep_fried";
  const isIndustrialUpf =
    lookup.lookupStatus === "verified" && lookup.novaGroup === 4;

  // 1. Separated cooking-method & nutrient notes (WHO 2023 — distinct from industrial UPF status)
  if (lookup.cookingMethodFlag === "deep_fried" || lookup.cookingMethodFlag === "fried") {
    cookingAndNutrientNotes.push({
      key: lookup.isHomemadePrepared
        ? "aiRecommendation.cookingNotes.homemadeFryingFatNote"
        : "aiRecommendation.cookingNotes.fryingOilFatNote",
    });
  } else if (lookup.cookingMethodFlag === "creamy_butter") {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.cookingNotes.creamyAddedFatNote",
    });
  }

  if (nutrients.transFat >= 0.5) {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.foodReasons.containsTransFat",
    });
  }
  if (satFatPct >= 15 && nutrients.saturatedFat >= 3) {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.foodReasons.highSaturatedFat",
    });
  }
  if (
    sugarPct >= 25 &&
    nutrients.sugars >= 8 &&
    categoryId !== 9 &&
    !isWholeName
  ) {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.foodReasons.highFreeSugar",
    });
  } else if (isJuiceOrSugaryDrink && nutrients.sugars >= 10 && nutrients.fiber < 1.5) {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.foodReasons.liquidSugar",
    });
  }
  if (nutrients.sodiumMg >= 600 || (nutrients.sodiumMg >= 350 && kcal <= 180)) {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.foodReasons.highSodium",
    });
  }
  if (nutrients.alcoholG > 0) {
    cookingAndNutrientNotes.push({
      key: "aiRecommendation.foodReasons.containsAlcohol",
    });
  }

  // 2. Verified positive nutrient highlights (paired fairly with any drawbacks)
  if (nutrients.protein >= 10 && !isIndustrialUpf) {
    positiveHighlights.push({
      key:
        proteinPct >= 30 && nutrients.saturatedFat < 4
          ? "aiRecommendation.foodReasons.leanProtein"
          : "aiRecommendation.positives.proteinSatiety",
      params: { protein: Math.round(nutrients.protein) },
    });
  } else if (proteinPct >= 30 && nutrients.saturatedFat < 4 && !isIndustrialUpf) {
    positiveHighlights.push({
      key: "aiRecommendation.foodReasons.leanProtein",
    });
  }
  if (fiberPer100 >= 1.8 || (nutrients.fiber >= 4 && kcal <= 350)) {
    positiveHighlights.push({
      key: "aiRecommendation.foodReasons.fiberRich",
    });
  }
  if (nutrients.omega3G >= 0.4) {
    positiveHighlights.push({
      key: "aiRecommendation.foodReasons.omega3Rich",
    });
  }
  if (
    nutrients.potassiumMg >= 300 &&
    nutrients.potassiumMg > nutrients.sodiumMg * 1.5
  ) {
    positiveHighlights.push({
      key: "aiRecommendation.foodReasons.potassiumRich",
    });
  }
  if (nutrients.calciumMg >= 80) {
    positiveHighlights.push({
      key: "aiRecommendation.positives.calciumSupport",
      params: { calcium: Math.round(nutrients.calciumMg) },
    });
  }
  if (nutrients.ironMg >= 2.2) {
    positiveHighlights.push({
      key: "aiRecommendation.positives.ironSource",
      params: { iron: nutrients.ironMg.toFixed(1) },
    });
  }
  if (
    positiveHighlights.length === 0 &&
    lookup.isHomemadePrepared &&
    nutrients.potassiumMg >= 200
  ) {
    positiveHighlights.push({
      key: "aiRecommendation.positives.wholeBaseEnergy",
    });
  }

  const reasons: LocalizedTextRef[] = [
    ...cookingAndNutrientNotes,
    ...positiveHighlights,
  ];

  // 3. Map lookup-backed NOVA classification to FoodQualityTier (NO blind regex UPF forcing)
  if (lookup.lookupStatus === "unverified_lookup") {
    return {
      tier: "unverified",
      reasons:
        reasons.length > 0
          ? reasons.slice(0, 3)
          : [{ key: "aiRecommendation.lookup.unverifiedLimitNote" }],
      lookup,
      cookingAndNutrientNotes,
      positiveHighlights,
    };
  }

  if (lookup.lookupStatus === "verified" && lookup.novaGroup === 4) {
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.foodReasons.ultraProcessedMatrix" });
    }
    return {
      tier: "ultra_processed_limit",
      reasons: reasons.slice(0, 3),
      lookup,
      cookingAndNutrientNotes,
      positiveHighlights,
    };
  }

  if (lookup.lookupStatus === "context_dependent") {
    if (reasons.length === 0) {
      reasons.push({ key: lookup.sourceNoteKey });
    }
    return {
      tier: "context_dependent",
      reasons: reasons.slice(0, 3),
      lookup,
      cookingAndNutrientNotes,
      positiveHighlights,
    };
  }

  // Homemade fried whole potatoes: NOVA 1 base + culinary oil (NOT ultra-processed!)
  if (lookup.isHomemadePrepared && isFriedName) {
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.cookingNotes.homemadeFryingFatNote" });
    }
    return {
      tier: "balanced_moderate",
      reasons: reasons.slice(0, 3),
      lookup,
      cookingAndNutrientNotes,
      positiveHighlights,
    };
  }

  // Verified whole / minimally processed (NOVA 1)
  if (lookup.lookupStatus === "verified" && lookup.novaGroup === 1) {
    if (
      satFatPct >= 18 &&
      nutrients.saturatedFat >= 5 &&
      !WHOLE_FOOD_CATEGORY_IDS.has(categoryId ?? -1)
    ) {
      return {
        tier: "balanced_moderate",
        reasons: reasons.slice(0, 3),
        lookup,
        cookingAndNutrientNotes,
        positiveHighlights,
      };
    }
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.foodReasons.wholeMinimallyProcessed" });
    }
    return {
      tier: "whole_nutrient_dense",
      reasons: reasons.slice(0, 3),
      lookup,
      cookingAndNutrientNotes,
      positiveHighlights,
    };
  }

  if (
    categoryId !== undefined &&
    MODERATE_CATEGORY_IDS.has(categoryId) &&
    fiberPer100 >= 1.8 &&
    nutrients.sodiumMg < 500
  ) {
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.foodReasons.wholeGrainOrBalanced" });
    }
    return {
      tier: "whole_nutrient_dense",
      reasons: reasons.slice(0, 3),
      lookup,
      cookingAndNutrientNotes,
      positiveHighlights,
    };
  }

  if (reasons.length === 0) {
    reasons.push({ key: "aiRecommendation.foodReasons.balancedNutrientProfile" });
  }
  return {
    tier: "balanced_moderate",
    reasons: reasons.slice(0, 3),
    lookup,
    cookingAndNutrientNotes,
    positiveHighlights,
  };
};

export interface FoodUserContext {
  state: NutritionSystemState;
  clinical: ClinicalConditionFlags;
  sport: ResolvedSportContext;
  menstrualPhase: MenstrualCyclePhase;
  poorSleep: boolean;
  lateCaffeine: boolean;
  referenceLookup?: FoodReferenceLookupProvider;
}

export const evaluateFoodImpactForUser = (
  food: Food,
  mealTime: MealTime,
  ctx: FoodUserContext,
  language?: string,
): AnalyzedFoodImpact => {
  const isAr = language?.startsWith("ar");
  const displayName = isAr
    ? food.name_ar || food.name || food.foodName
    : food.name_en || food.name || food.foodName;
  const isSupplement = isSupplementFoodEntry(
    food as Partial<Food> & Record<string, unknown>,
    { mealTime },
  );
  const nutrients = extractFoodNutrients(food);
  const categoryId =
    food.category_id ??
    (food.wweia_category_number > 0 ? food.wweia_category_number : undefined);

  const rawFood = food as Food & Record<string, unknown>;
  const rawDataType =
    (typeof rawFood.dataType === "string" && rawFood.dataType) ||
    (typeof food.food_source === "string" && food.food_source) ||
    null;
  const rawFdcId =
    typeof rawFood.fdc_id === "number" && Number.isFinite(rawFood.fdc_id)
      ? rawFood.fdc_id
      : typeof rawFood.fdcId === "number" && Number.isFinite(rawFood.fdcId)
        ? rawFood.fdcId
        : /^\d+$/.test(String(food.id ?? ""))
          ? Number(food.id)
          : null;
  const rawBrandOwner =
    typeof rawFood.brandOwner === "string"
      ? rawFood.brandOwner
      : typeof rawFood.brand_owner === "string"
        ? rawFood.brand_owner
        : null;

  const combinedFoodName = `${food.name_en ?? food.name ?? ""} ${food.name_ar ?? ""}`;
  const { tier, reasons, lookup, cookingAndNutrientNotes, positiveHighlights } =
    classifyFoodQuality(combinedFoodName, categoryId, nutrients, isSupplement, {
      ingredientsText: getFoodIngredientsText(food),
      dataType: rawDataType,
      fdcId: rawFdcId,
      brandOwner: rawBrandOwner,
      referenceLookup: ctx.referenceLookup,
    });

  // Personalized impact evaluation based on THIS user's clinical, athletic, sleep, and goal inputs
  let impactTone: FoodImpactTone =
    tier === "whole_nutrient_dense"
      ? "positive"
      : tier === "ultra_processed_limit" || tier === "processed_caution"
        ? "caution"
        : "neutral";
  let personalImpact: LocalizedTextRef = {
    key: "aiRecommendation.foodImpacts.balancedNeutral",
  };

  if (isSupplement) {
    impactTone = "neutral";
    personalImpact = { key: "aiRecommendation.foodImpacts.supplementTracked" };
  } else if (
    ctx.clinical.grapefruitSensitiveMed &&
    /(grapefruit|جريب.?فروت|كريب.?فروت)/i.test(combinedFoodName)
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.grapefruitDrugCaution",
    };
  } else if (
    ctx.clinical.celiac &&
    !/(gluten.?free|خالي.?من.?الجلوتين)/i.test(combinedFoodName) &&
    /(wheat|barley|rye|malt|triticale|bread|pasta|pastry|pizza|cake|cookie|biscuit|flour|noodle|قمح|شعير|خبز|مكرونة|معجنات|بيتزا|كيك|بسكويت|دقيق|طحين|شعيرية)/i.test(
      combinedFoodName,
    )
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.celiacGlutenCaution",
    };
  } else if (
    ctx.state.profile.physiologicalStatus === "pregnant" &&
    (nutrients.alcoholG > 0 || nutrients.caffeineMg >= 150)
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.pregnantCaffeineOrAlcoholCaution",
    };
  } else if (
    ctx.clinical.kidneyCaution &&
    (nutrients.protein >= 35 || nutrients.sodiumMg >= 600 || nutrients.potassiumMg >= 700)
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.kidneyLoadCaution",
    };
  } else if (
    ctx.clinical.hypertension &&
    (nutrients.sodiumMg >= 450 ||
      (tier === "ultra_processed_limit" && nutrients.sodiumMg >= 250))
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.hypertensionSodiumCaution",
      params: { sodium: Math.round(nutrients.sodiumMg) },
    };
  } else if (
    ctx.clinical.fattyLiver &&
    SUGARY_BEVERAGE_OR_JUICE_REGEX.test(combinedFoodName) &&
    nutrients.sugars >= 10
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.fattyLiverFructoseCaution",
      params: { sugars: Math.round(nutrients.sugars) },
    };
  } else if (
    ctx.clinical.diabetesOrInsulinResistance &&
    nutrients.sugars >= 12 &&
    nutrients.fiber < 2
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.diabetesGlycemicCaution",
      params: { sugars: Math.round(nutrients.sugars) },
    };
  } else if (
    ctx.clinical.migraine &&
    /(pepperoni|bacon|sausage|salami|deli|ham|hot dog|cured|aged cheese|ببروني|سجق|لانشون|سلامي|مرتديلا|هوت دوج|لحم مدخن|لحم معالج)/i.test(
      combinedFoodName,
    )
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.migraineNitrateCaution",
    };
  } else if (
    ctx.clinical.dyslipidemia &&
    (nutrients.saturatedFat >= 5 || nutrients.transFat >= 0.5)
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.ldlSaturatedFatCaution",
      params: { satFat: Math.round(nutrients.saturatedFat) },
    };
  } else if (nutrients.alcoholG > 0) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.alcoholCaution",
    };
  } else if (
    ctx.clinical.gout &&
    ((SUGARY_BEVERAGE_OR_JUICE_REGEX.test(combinedFoodName) &&
      nutrients.sugars >= 12) ||
      /(liver|kidney|organ|sardine|anchov|shellfish|shrimp|beef|red meat|lamb|كبدة|كبد|سردين|أنشوجة|جمبري|مأكولات بحرية|لحم أحمر)/i.test(
        combinedFoodName,
      ))
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.goutTriggerCaution",
    };
  } else if (
    ctx.clinical.kidneyStones &&
    /(spinach|beet|rhubarb|almond|peanut|wheat bran|سبانخ|بنجر|شمندر|راوند|لوز|فول سوداني|نخالة)/i.test(
      combinedFoodName,
    )
  ) {
    impactTone = "neutral";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.kidneyStonesOxalateTip",
    };
  } else if (
    ctx.clinical.giRefluxOrIbs &&
    (tier === "ultra_processed_limit" ||
      FRIED_OR_HEAVY_NAME_REGEX.test(combinedFoodName) ||
      nutrients.caffeineMg >= 80)
  ) {
    impactTone = "caution";
    personalImpact = { key: "aiRecommendation.foodImpacts.giIrritationCaution" };
  } else if (
    nutrients.caffeineMg >= 40 &&
    (mealTime === "dinner" || ctx.lateCaffeine || ctx.poorSleep)
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.caffeineSleepCaution",
      params: { caffeine: Math.round(nutrients.caffeineMg) },
    };
  } else if (
    ctx.poorSleep &&
    tier === "ultra_processed_limit" &&
    nutrients.sugars >= 10
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.poorSleepSugarSpike",
    };
  } else if (
    ctx.state.profile.goal === "cut" &&
    (tier === "ultra_processed_limit" ||
      (nutrients.calories >= 350 && nutrients.protein < 10 && nutrients.fiber < 3))
  ) {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.cutLowSatietyCaution",
    };
  } else if (
    tier === "ultra_processed_limit" &&
    ctx.sport.hasTrainingToday &&
    (ctx.sport.discipline === "endurance" || ctx.sport.discipline === "explosive") &&
    nutrients.carbs >= 25 &&
    nutrients.saturatedFat < 4 &&
    nutrients.transFat < 0.5
  ) {
    impactTone = "neutral";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.quickWorkoutFuelModerate",
    };
  } else if (tier === "ultra_processed_limit") {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.ultraProcessedSatietyCaution",
    };
  } else if (tier === "processed_caution") {
    impactTone = "caution";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.processedCautionGeneric",
    };
  } else if (
    (ctx.clinical.anemiaOrLowIron || ctx.menstrualPhase === "menstrual") &&
    nutrients.ironMg >= 2
  ) {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.ironSupportPositive",
      params: { iron: nutrients.ironMg.toFixed(1) },
    };
  } else if (
    nutrients.omega3G >= 0.4 ||
    (ctx.state.profile.sunExposure === "minimal" && nutrients.vitaminDMcg >= 2)
  ) {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.omega3VitDSupport",
    };
  } else if (
    ctx.sport.hasTrainingToday &&
    nutrients.protein >= 18 &&
    nutrients.saturatedFat <= 5
  ) {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.trainingProteinRecovery",
      params: { protein: Math.round(nutrients.protein) },
    };
  } else if (
    nutrients.fiber >= 4 &&
    (ctx.clinical.diabetesOrInsulinResistance || ctx.state.profile.goal === "cut")
  ) {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.fiberGlycemicSatietyPositive",
      params: { fiber: Math.round(nutrients.fiber) },
    };
  } else if (
    ctx.clinical.hypertension &&
    nutrients.potassiumMg >= 300 &&
    nutrients.sodiumMg < 150
  ) {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.potassiumBpPositive",
    };
  } else if (tier === "unverified") {
    impactTone = "neutral";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.unverifiedLookupCaution",
    };
  } else if (tier === "context_dependent") {
    if (/(cottage cheese|جبن قريش|جبنة قريش|قريش)/i.test(combinedFoodName)) {
      impactTone = nutrients.protein >= 12 ? "positive" : "neutral";
      personalImpact = {
        key: "aiRecommendation.foodImpacts.cottageCheeseBalancedFit",
        params: { protein: Math.round(nutrients.protein) },
      };
    } else {
      impactTone = "neutral";
      personalImpact = {
        key: "aiRecommendation.foodImpacts.contextDependentNuance",
      };
    }
  } else if (lookup.isHomemadePrepared && lookup.cookingMethodFlag === "fried") {
    impactTone = "neutral";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.homemadePotatoesBalancedFit",
    };
  } else if (tier === "whole_nutrient_dense") {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.wholeFoodPositive",
    };
  }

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
    id: food.id,
    name: displayName,
    name_en: food.name_en ?? food.name,
    name_ar: food.name_ar,
    mealTime,
    categoryId,
    qualityTier: tier,
    impactTone,
    lookupStatus: lookup.lookupStatus,
    groundingStatus: resolvedGroundingStatus,
    novaGroup: lookup.novaGroup,
    lookupSource: lookup.sourceName,
    sourceType:
      lookup.sourceType ??
      (lookup.lookupStatus === "unverified_lookup"
        ? "unverified"
        : "fao_nova_reference"),
    matchConfidence: resolvedMatchConfidence,
    nutrientSourceType: nutrientGrounding.nutrientSourceType,
    nutrientMatchConfidence: nutrientGrounding.nutrientMatchConfidence,
    lookupErrorReason: lookup.lookupErrorReason ?? null,
    lookupNoteRef: { key: lookup.sourceNoteKey },
    cookingAndNutrientNoteRefs: cookingAndNutrientNotes,
    positiveHighlightRefs: positiveHighlights,
    nutrients,
    qualityReasons: reasons,
    personalImpact,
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
    preparationOrigin: resolvedPreparationOrigin,
    recordGroundingStatus: resolvedRecordGroundingStatus,
    suppressVerifiedBadge: resolvedSuppressVerifiedBadge,
    ...(lookup.referenceCitation !== undefined
      ? { referenceCitation: lookup.referenceCitation }
      : {}),
    ...(lookup.nutritionalCaveats !== undefined
      ? { nutritionalCaveats: lookup.nutritionalCaveats }
      : {}),
  };
};

export const summarizeFoodQuality = (
  analyzedFoods: AnalyzedFoodImpact[],
): FoodQualitySummary => {
  let wholeCount = 0;
  let moderateCount = 0;
  let cautionCount = 0;
  let ultraProcessedCount = 0;
  let contextDependentCount = 0;
  let lowConfidenceCount = 0;
  let unverifiedCount = 0;
  let supplementCount = 0;

  let totalCalories = 0;
  let wholeCalories = 0;
  let moderateCalories = 0;
  let processedCalories = 0;
  let unverifiedCalories = 0;
  let totalFiber = 0;
  let totalFreeSugars = 0;
  let totalSatFat = 0;
  let totalTransFat = 0;
  let sodiumMg = 0;
  let potassiumMg = 0;
  let caffeineMg = 0;
  let alcoholG = 0;
  let omega3G = 0;

  for (const item of analyzedFoods) {
    if (item.qualityTier === "supplement") {
      supplementCount += 1;
      continue;
    }

    const kcal = item.nutrients.calories;
    totalCalories += kcal;
    totalFiber += item.nutrients.fiber;
    totalSatFat += item.nutrients.saturatedFat;
    totalTransFat += item.nutrients.transFat;
    sodiumMg += item.nutrients.sodiumMg;
    potassiumMg += item.nutrients.potassiumMg;
    caffeineMg += item.nutrients.caffeineMg;
    alcoholG += item.nutrients.alcoholG;
    omega3G += item.nutrients.omega3G;

    // WHO distinguishes free sugars from intrinsic sugars in intact fresh fruit (9) and plain vegetables (11)
    if (item.categoryId !== 9 && item.categoryId !== 11) {
      totalFreeSugars += item.nutrients.sugars;
    }

    if (item.qualityTier === "whole_nutrient_dense") {
      wholeCount += 1;
      wholeCalories += kcal;
    } else if (item.qualityTier === "balanced_moderate") {
      moderateCount += 1;
      moderateCalories += kcal;
    } else if (item.qualityTier === "context_dependent") {
      // Do NOT distort processed/UPF penalties when classification depends on unprovided source/ingredients
      contextDependentCount += 1;
      moderateCalories += kcal;
    } else if (item.qualityTier === "unverified") {
      // Do NOT distort processed/UPF penalties when no verified lookup match exists
      unverifiedCount += 1;
      unverifiedCalories += kcal;
    } else if (item.qualityTier === "processed_caution") {
      cautionCount += 1;
      processedCalories += kcal;
    } else if (item.qualityTier === "ultra_processed_limit") {
      ultraProcessedCount += 1;
      processedCalories += kcal;
    } else {
      unverifiedCalories += kcal;
    }

    if (item.groundingStatus === "low_confidence") {
      lowConfidenceCount += 1;
    }
  }

  const nonSupplementCount = analyzedFoods.length - supplementCount;
  const overallGroundingStatus: GroundingStatus =
    nonSupplementCount === 0
      ? "verified"
      : unverifiedCount > 0 && unverifiedCount === nonSupplementCount
        ? "unverified"
        : unverifiedCount > 0
          ? "low_confidence"
          : lowConfidenceCount > 0
            ? "low_confidence"
            : contextDependentCount > 0
              ? "ambiguous"
              : "verified";

  const denomKcal = Math.max(1, totalCalories);
  let wholeCaloriesPct = 0;
  let moderateCaloriesPct = 0;
  let processedCaloriesPct = 0;
  let unverifiedCaloriesPct = 0;
  if (totalCalories > 0) {
    // Largest-remainder allocation so the 4 buckets always sum to exactly 100%
    const rawBuckets = [
      { key: "whole" as const, raw: (wholeCalories / denomKcal) * 100 },
      { key: "moderate" as const, raw: (moderateCalories / denomKcal) * 100 },
      { key: "processed" as const, raw: (processedCalories / denomKcal) * 100 },
      { key: "unverified" as const, raw: (unverifiedCalories / denomKcal) * 100 },
    ].map((entry) => ({
      ...entry,
      floor: Math.floor(entry.raw),
      remainder: entry.raw - Math.floor(entry.raw),
    }));
    const allocated: Record<(typeof rawBuckets)[number]["key"], number> = {
      whole: rawBuckets[0].floor,
      moderate: rawBuckets[1].floor,
      processed: rawBuckets[2].floor,
      unverified: rawBuckets[3].floor,
    };
    let remainderUnits =
      100 -
      (allocated.whole +
        allocated.moderate +
        allocated.processed +
        allocated.unverified);
    const byRemainder = [...rawBuckets].sort(
      (a, b) => b.remainder - a.remainder,
    );
    for (let i = 0; i < byRemainder.length && remainderUnits > 0; i += 1) {
      allocated[byRemainder[i].key] += 1;
      remainderUnits -= 1;
    }
    wholeCaloriesPct = allocated.whole;
    moderateCaloriesPct = allocated.moderate;
    processedCaloriesPct = allocated.processed;
    unverifiedCaloriesPct = allocated.unverified;
  }

  return {
    totalFoodItems: nonSupplementCount,
    wholeCount,
    moderateCount,
    cautionCount,
    ultraProcessedCount,
    contextDependentCount,
    lowConfidenceCount,
    unverifiedCount,
    supplementCount,
    groundingStatus: overallGroundingStatus,
    wholeCaloriesPct,
    moderateCaloriesPct,
    processedCaloriesPct,
    unverifiedCaloriesPct,
    fiberPer1000Kcal:
      totalCalories > 0
        ? Math.round((totalFiber / (totalCalories / 1000)) * 10) / 10
        : 0,
    freeSugarPctOfEnergy:
      totalCalories > 0
        ? Math.round(((totalFreeSugars * 4) / denomKcal) * 1000) / 10
        : 0,
    satFatPctOfEnergy:
      totalCalories > 0
        ? Math.round(((totalSatFat * 9) / denomKcal) * 1000) / 10
        : 0,
    transFatGrams: Math.round(totalTransFat * 10) / 10,
    sodiumMg: Math.round(sodiumMg),
    potassiumMg: Math.round(potassiumMg),
    caffeineMg: Math.round(caffeineMg),
    alcoholG: Math.round(alcoholG * 10) / 10,
    omega3G: Math.round(omega3G * 10) / 10,
  };
};

export const analyzeFoodLogHistory = (
  history: FoodLogHistoryEntry[],
  targetDateIso: string,
  language?: string,
): FoodHistoryInsights => {
  const isAr = language?.startsWith("ar");
  const cleanTarget = targetDateIso.slice(0, 10);
  const cutoffDate = new Date(`${cleanTarget}T12:00:00`);
  cutoffDate.setDate(cutoffDate.getDate() - 14);
  const minIso = formatLocalIsoDate(cutoffDate);

  const recent = history.filter((entry) => {
    const day = entry.day?.slice(0, 10) || entry.timestamp?.slice(0, 10) || "";
    return day >= minIso && day <= cleanTarget;
  });

  if (recent.length === 0) {
    return {
      recentDaysCount: 0,
      recentEntriesCount: 0,
      uniqueFoodsCount: 0,
      diversityCategoriesCount: 0,
      ultraProcessedDaysCount: 0,
      ultraProcessedSharePct: 0,
      lowProduceDaysCount: 0,
      hasFishInHistory: false,
      repeatedFoods: [],
      summaryRef: { key: "aiRecommendation.history.empty" },
    };
  }

  const dayEntriesMap = new Map<string, FoodLogHistoryEntry[]>();
  const uniqueFoodIds = new Set<string>();
  const uniqueCategories = new Set<number>();
  const foodFreq = new Map<string, { label: string; count: number }>();
  let ultraCount = 0;
  let hasFishInHistory = false;

  for (const entry of recent) {
    const day = entry.day?.slice(0, 10) || entry.timestamp?.slice(0, 10) || cleanTarget;
    const list = dayEntriesMap.get(day) ?? [];
    list.push(entry);
    dayEntriesMap.set(day, list);

    uniqueFoodIds.add(entry.foodId);
    if (typeof entry.categoryId === "number" && entry.categoryId > 0) {
      uniqueCategories.add(entry.categoryId);
    }

    const label = isAr
      ? entry.name_ar || entry.name
      : entry.name_en || entry.name;
    const existing = foodFreq.get(entry.foodId);
    foodFreq.set(entry.foodId, {
      label,
      count: (existing?.count ?? 0) + 1,
    });

    const combinedName = `${entry.name_en ?? entry.name} ${entry.name_ar ?? ""}`;
    if (isVerifiedUltraProcessedEntry(combinedName, entry.categoryId)) {
      ultraCount += 1;
    }
    if (
      entry.categoryId === 15 ||
      /(salmon|tuna|sardine|mackerel|fish|shrimp|cod|سمك|سلمون|تونة|سردين)/i.test(
        combinedName,
      )
    ) {
      hasFishInHistory = true;
    }
  }

  let ultraProcessedDaysCount = 0;
  let lowProduceDaysCount = 0;

  for (const entries of dayEntriesMap.values()) {
    const hasUltra = entries.some((e) =>
      isVerifiedUltraProcessedEntry(
        `${e.name_en ?? e.name} ${e.name_ar ?? ""}`,
        e.categoryId,
      ),
    );
    if (hasUltra) ultraProcessedDaysCount += 1;

    const hasProduce = entries.some(
      (e) =>
        e.categoryId === 9 ||
        e.categoryId === 11 ||
        /(fruit|vegetable|apple|banana|berry|spinach|broccoli|salad|tomato|خضار|فاكهة|تفاح|موز|سبانخ|سلطة)/i.test(
          `${e.name_en ?? e.name} ${e.name_ar ?? ""}`,
        ),
    );
    if (!hasProduce) lowProduceDaysCount += 1;
  }

  const repeatedFoods = [...foodFreq.values()]
    .filter((item) => item.count >= 3)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((item) => item.label);

  const ultraProcessedSharePct = Math.round((ultraCount / recent.length) * 100);
  const recentDaysCount = dayEntriesMap.size;

  const summaryRef: LocalizedTextRef =
    ultraProcessedSharePct >= 35
      ? {
          key: "aiRecommendation.history.summaryHighProcessed",
          params: {
            days: recentDaysCount,
            pct: ultraProcessedSharePct,
            categories: uniqueCategories.size,
          },
        }
      : lowProduceDaysCount >= Math.max(2, Math.ceil(recentDaysCount * 0.6))
        ? {
            key: "aiRecommendation.history.summaryLowProduce",
            params: {
              days: recentDaysCount,
              lowDays: lowProduceDaysCount,
              unique: uniqueFoodIds.size,
            },
          }
        : {
            key: "aiRecommendation.history.summaryBalanced",
            params: {
              days: recentDaysCount,
              unique: uniqueFoodIds.size,
              categories: uniqueCategories.size,
            },
          };

  return {
    recentDaysCount,
    recentEntriesCount: recent.length,
    uniqueFoodsCount: uniqueFoodIds.size,
    diversityCategoriesCount: uniqueCategories.size,
    ultraProcessedDaysCount,
    ultraProcessedSharePct,
    lowProduceDaysCount,
    hasFishInHistory,
    repeatedFoods,
    summaryRef,
  };
};
