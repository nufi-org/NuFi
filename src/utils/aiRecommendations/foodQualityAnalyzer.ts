import type { Food, MealTime } from "@/src/screens/home/types";
import type {
  MenstrualCyclePhase,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import { isSupplementFoodEntry } from "@/src/utils/nutritionSystem/supplementUtils";
import type {
  AnalyzedFoodImpact,
  ClinicalConditionFlags,
  ExtractedFoodNutrients,
  FoodHistoryInsights,
  FoodImpactTone,
  FoodQualitySummary,
  FoodQualityTier,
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

// USDA WWEIA / Food Group IDs from src/assets/data/usda_metadata.json
const WHOLE_FOOD_CATEGORY_IDS = new Set([
  1, // Dairy and Egg Products (filtered for added sugar below)
  2, // Spices and Herbs
  5, // Poultry Products
  9, // Fruits and Fruit Juices (juices checked by name/fiber)
  11, // Vegetables and Vegetable Products
  12, // Nut and Seed Products
  15, // Finfish and Shellfish Products
  16, // Legumes and Legume Products
]);

const MODERATE_CATEGORY_IDS = new Set([
  4, // Fats and Oils
  6, // Soups, Sauces, and Gravies
  8, // Breakfast Cereals
  13, // Beef Products
  17, // Lamb, Veal, and Game Products
  20, // Cereal Grains and Pasta
  22, // Meals, Entrees, and Side Dishes
  24, // Native Foods
]);

const ULTRA_PROCESSED_CATEGORY_IDS = new Set([
  7, // Sausages and Luncheon Meats (WHO IARC / processed meat)
  19, // Sweets
  21, // Fast Foods
]);

const PROCESSED_CAUTION_CATEGORY_IDS = new Set([
  10, // Pork Products
  14, // Beverages (check sugar/caffeine)
  18, // Baked Products
  23, // Snacks
  25, // Restaurant Foods
  26, // Branded Food Products Database
]);

const ULTRA_PROCESSED_NAME_REGEX =
  /(burger|hamburger|cheeseburger|pizza|fries|french fries|fried chicken|nugget|hot dog|sausage|bacon|pepperoni|salami|bologna|luncheon|soda|cola|pepsi|energy drink|candy|chocolate bar|donut|doughnut|cake|pastry|cookie|ice cream|milkshake|chips|cheetos|doritos|shawarma|broast|crispy|fast food|sweetened|syrup|برجر|بيتزا|بطاطس مقلية|مقلي|ناجتس|سجق|نقانق|بيبروني|سلامي|لانشون|مشروب غازي|كولا|بيبسي|مشروب طاقة|حلوى|شوكولاتة|دونات|كيك|بسكويت|آيس كريم|شيبس|شاورما|بروستد|وجبة سريعة)/i;

const WHOLE_FOOD_NAME_REGEX =
  /(apple|banana|orange|berry|berries|strawberry|blueberry|avocado|spinach|broccoli|kale|tomato|cucumber|carrot|salad|lettuce|chicken breast|turkey|salmon|tuna|sardine|mackerel|shrimp|cod|fish|egg|eggs|oats|oatmeal|quinoa|brown rice|lentil|chickpea|bean|beans|hummus|almonds|walnut|chia|flax|olive oil|greek yogurt|milk|kefir|تفاح|موز|برتقال|توت|فراولة|أفوكادو|سبانخ|بروكلي|طماطم|خيار|جزر|سلطة|صدر دجاج|ديك رومي|سلمون|تونة|سردين|سمك|بيض|شوفان|كينوا|أرز بني|عدس|حمص|فول|لوز|جوز|شيا|كتان|زيت زيتون|زبادي يوناني|حليب)/i;

const SUGARY_BEVERAGE_OR_JUICE_REGEX =
  /(juice|nectar|soda|cola|lemonade|sweet tea|iced tea|latte|frappuccino|mocha|milkshake|smoothie|عصير|صودا|مشروب غازي|موكا|لاتيه|ميلك شيك)/i;

const FRIED_OR_HEAVY_NAME_REGEX =
  /(fried|deep-fried|crispy|breaded|creamy|alfredo|mayo|mayonnaise|butter|ghee|مقلي|مقلية|مقرمش|كريمي|مايونيز|زبدة|سمن)/i;

export const classifyFoodQuality = (
  name: string,
  categoryId: number | undefined,
  nutrients: ExtractedFoodNutrients,
  isSupplement: boolean,
): { tier: FoodQualityTier; reasons: LocalizedTextRef[] } => {
  if (isSupplement) {
    return {
      tier: "supplement",
      reasons: [{ key: "aiRecommendation.foodReasons.supplementEntry" }],
    };
  }

  const reasons: LocalizedTextRef[] = [];
  const kcal = Math.max(1, nutrients.calories);
  const satFatPct = ((nutrients.saturatedFat * 9) / kcal) * 100;
  const sugarPct = ((nutrients.sugars * 4) / kcal) * 100;
  const fiberPer100 = (nutrients.fiber / kcal) * 100;
  const proteinPct = ((nutrients.protein * 4) / kcal) * 100;

  const isWholeName = WHOLE_FOOD_NAME_REGEX.test(name);
  const isUltraName = ULTRA_PROCESSED_NAME_REGEX.test(name);
  const isJuiceOrSugaryDrink = SUGARY_BEVERAGE_OR_JUICE_REGEX.test(name);
  const isFriedName = FRIED_OR_HEAVY_NAME_REGEX.test(name);

  if (nutrients.transFat >= 0.5) {
    reasons.push({ key: "aiRecommendation.foodReasons.containsTransFat" });
  }
  if (satFatPct >= 15 && nutrients.saturatedFat >= 3) {
    reasons.push({ key: "aiRecommendation.foodReasons.highSaturatedFat" });
  }
  if (
    sugarPct >= 25 &&
    nutrients.sugars >= 8 &&
    categoryId !== 9 &&
    !isWholeName
  ) {
    reasons.push({ key: "aiRecommendation.foodReasons.highFreeSugar" });
  } else if (isJuiceOrSugaryDrink && nutrients.sugars >= 10 && nutrients.fiber < 1.5) {
    reasons.push({ key: "aiRecommendation.foodReasons.liquidSugar" });
  }
  if (nutrients.sodiumMg >= 600 || (nutrients.sodiumMg >= 350 && kcal <= 180)) {
    reasons.push({ key: "aiRecommendation.foodReasons.highSodium" });
  }
  if (nutrients.alcoholG > 0) {
    reasons.push({ key: "aiRecommendation.foodReasons.containsAlcohol" });
  }

  if (proteinPct >= 30 && nutrients.saturatedFat < 4 && !isUltraName) {
    reasons.push({ key: "aiRecommendation.foodReasons.leanProtein" });
  }
  if (fiberPer100 >= 1.8 || (nutrients.fiber >= 4 && kcal <= 350)) {
    reasons.push({ key: "aiRecommendation.foodReasons.fiberRich" });
  }
  if (nutrients.omega3G >= 0.4) {
    reasons.push({ key: "aiRecommendation.foodReasons.omega3Rich" });
  }
  if (
    nutrients.potassiumMg >= 300 &&
    nutrients.potassiumMg > nutrients.sodiumMg * 1.5
  ) {
    reasons.push({ key: "aiRecommendation.foodReasons.potassiumRich" });
  }

  // Ultra-processed / Fast Food / Processed Meat / Sweets (NIH NOVA 4 + WHO)
  if (
    (categoryId !== undefined && ULTRA_PROCESSED_CATEGORY_IDS.has(categoryId)) ||
    isUltraName ||
    nutrients.transFat >= 0.5 ||
    (isJuiceOrSugaryDrink && nutrients.sugars >= 12 && nutrients.fiber < 1.5) ||
    nutrients.alcoholG >= 5
  ) {
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.foodReasons.ultraProcessedMatrix" });
    }
    return { tier: "ultra_processed_limit", reasons: reasons.slice(0, 3) };
  }

  // Processed caution (Restaurant/Baked/Snacks/Branded or fried/high-sat-fat/high-sodium)
  if (
    (categoryId !== undefined && PROCESSED_CAUTION_CATEGORY_IDS.has(categoryId) && !isWholeName) ||
    isFriedName ||
    (satFatPct >= 18 && nutrients.saturatedFat >= 5 && !WHOLE_FOOD_CATEGORY_IDS.has(categoryId ?? -1)) ||
    nutrients.sodiumMg >= 700
  ) {
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.foodReasons.processedModerateCaution" });
    }
    return { tier: "processed_caution", reasons: reasons.slice(0, 3) };
  }

  // Whole Nutrient-Dense
  const isWholeCategory =
    (categoryId !== undefined && WHOLE_FOOD_CATEGORY_IDS.has(categoryId)) ||
    isWholeName;
  if (
    isWholeCategory &&
    !isJuiceOrSugaryDrink &&
    !(sugarPct >= 30 && nutrients.sugars >= 12 && categoryId === 1)
  ) {
    if (reasons.length === 0) {
      reasons.push({ key: "aiRecommendation.foodReasons.wholeMinimallyProcessed" });
    }
    return { tier: "whole_nutrient_dense", reasons: reasons.slice(0, 3) };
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
    return { tier: "whole_nutrient_dense", reasons: reasons.slice(0, 3) };
  }

  if (reasons.length === 0) {
    reasons.push({ key: "aiRecommendation.foodReasons.balancedNutrientProfile" });
  }
  return { tier: "balanced_moderate", reasons: reasons.slice(0, 3) };
};

export interface FoodUserContext {
  state: NutritionSystemState;
  clinical: ClinicalConditionFlags;
  sport: ResolvedSportContext;
  menstrualPhase: MenstrualCyclePhase;
  poorSleep: boolean;
  lateCaffeine: boolean;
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

  const { tier, reasons } = classifyFoodQuality(
    `${food.name_en ?? food.name ?? ""} ${food.name_ar ?? ""}`,
    categoryId,
    nutrients,
    isSupplement,
  );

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

  const combinedFoodName = `${food.name_en ?? food.name ?? ""} ${food.name_ar ?? ""}`;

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
  } else if (tier === "whole_nutrient_dense") {
    impactTone = "positive";
    personalImpact = {
      key: "aiRecommendation.foodImpacts.wholeFoodPositive",
    };
  }

  return {
    id: food.id,
    name: displayName,
    name_en: food.name_en ?? food.name,
    name_ar: food.name_ar,
    mealTime,
    categoryId,
    qualityTier: tier,
    impactTone,
    nutrients,
    qualityReasons: reasons,
    personalImpact,
  };
};

export const summarizeFoodQuality = (
  analyzedFoods: AnalyzedFoodImpact[],
): FoodQualitySummary => {
  let wholeCount = 0;
  let moderateCount = 0;
  let cautionCount = 0;
  let ultraProcessedCount = 0;
  let supplementCount = 0;

  let totalCalories = 0;
  let wholeCalories = 0;
  let processedCalories = 0;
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
    } else if (item.qualityTier === "processed_caution") {
      cautionCount += 1;
      processedCalories += kcal;
    } else if (item.qualityTier === "ultra_processed_limit") {
      ultraProcessedCount += 1;
      processedCalories += kcal;
    }
  }

  const denomKcal = Math.max(1, totalCalories);
  return {
    totalFoodItems: analyzedFoods.length - supplementCount,
    wholeCount,
    moderateCount,
    cautionCount,
    ultraProcessedCount,
    supplementCount,
    wholeCaloriesPct:
      totalCalories > 0 ? Math.round((wholeCalories / denomKcal) * 100) : 0,
    processedCaloriesPct:
      totalCalories > 0 ? Math.round((processedCalories / denomKcal) * 100) : 0,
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
  const minIso = cutoffDate.toISOString().slice(0, 10);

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
    if (
      (entry.categoryId !== undefined &&
        ULTRA_PROCESSED_CATEGORY_IDS.has(entry.categoryId)) ||
      ULTRA_PROCESSED_NAME_REGEX.test(combinedName)
    ) {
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
    const hasUltra = entries.some(
      (e) =>
        (e.categoryId !== undefined &&
          ULTRA_PROCESSED_CATEGORY_IDS.has(e.categoryId)) ||
        ULTRA_PROCESSED_NAME_REGEX.test(`${e.name_en ?? e.name} ${e.name_ar ?? ""}`),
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
