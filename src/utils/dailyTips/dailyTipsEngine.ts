import type { Food } from "@/src/screens/home/types";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import { parseIsoDateToDayOfWeek } from "@/src/utils/nutritionSystem/activeTargets";
import { resolveConfiguredMainMealSlots } from "@/src/utils/nutritionSystem/mealSlots";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import {
  detectLateCaffeineFromInputs,
  extractClinicalFlags,
  resolveSportContext,
  resolveTimeOfDayPhase,
} from "@/src/utils/aiRecommendations/contextExtractors";
import {
  evaluateRelativeDayPosition,
  formatDecimalHourHHMM,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
} from "@/src/utils/aiRecommendations/circadianProfile";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import type {
  AIRecommendation,
  TimeOfDayPhase,
} from "@/src/utils/aiRecommendations/types";
import {
  buildCatalogDailyTips,
  type DailyTipEvalContext,
  type DailyTipFoodEval,
} from "./tipCatalogRules";
import type { DailyTipsEngineInput, PersonalizedDailyTip } from "./types";

const MAX_DEFAULT_TIPS = 5;

const getFoodText = (food: Food): string =>
  [
    food.name ?? "",
    food.name_en ?? "",
    food.name_ar ?? "",
    food.foodName ?? "",
    food.main_food_description ?? "",
    food.main_food_description_ar ?? "",
    food.category_description ?? "",
  ]
    .join(" ")
    .toLowerCase();

const hashDateSeed = (dateIso: string): number => {
  let hash = 0;
  for (let i = 0; i < dateIso.length; i += 1) {
    hash = (hash * 31 + dateIso.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
};

const getOptionalNumber = (food: Food, key: string): number => {
  const val = (food as unknown as Record<string, unknown>)[key];
  const n = Number(val ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const detectFoodSignals = (
  meals: DailyTipsEngineInput["meals"],
  firstMainSlot: string = "breakfast",
  lastMainSlot: string = "dinner",
  waterMl: number = 0,
  targetWaterMl: number = 2200,
  targetProteinG: number = 100,
): DailyTipFoodEval => {
  const entries = Object.entries(meals ?? {});
  let totalItems = 0;
  let hasTeaOrCoffee = false;
  let hasRiceOrPotato = false;
  let hasCruciferous = false;
  let hasTomato = false;
  let hasLegumesOrWholeGrains = false;
  let hasDairyOrHighCalcium = false;
  let hasFermentedFood = false;
  let hasIronFoodOrSupplement = false;
  let hasVitaminDSupplement = false;
  let hasFatInCurrentMeals = false;
  let hasHeavyCarbMeal = false;
  let hasLoggedDinner = false;
  let hasFishOrSeafood = false;
  let hasLeafyGreens = false;
  let hasGarlicOrOnion = false;
  let hasBerriesOrFruit = false;
  let hasOatsOrBarley = false;
  let hasJuiceOrSugaryDrink = false;
  let hasNutsOrSeeds = false;
  let hasEggs = false;
  let hasCannedOrSaltyFood = false;
  let dinnerCalories = 0;
  let breakfastProtein = 0;
  let totalProtein = 0;
  let totalCalories = 0;
  let caffeineItems = 0;
  let fiberG = 0;
  let sodiumMg = 0;
  let sugarsG = 0;
  let satFatG = 0;
  let transFatG = 0;
  let caffeineMg = 0;
  let alcoholG = 0;
  let omega3G = 0;

  for (const [bucket, items] of entries) {
    if (!Array.isArray(items)) continue;
    for (const food of items) {
      totalItems += 1;
      const mult =
        typeof food.multiplier === "number" &&
        Number.isFinite(food.multiplier) &&
        food.multiplier > 0
          ? food.multiplier
          : 1;
      const text = getFoodText(food);
      const calories = (Number(food.energy ?? 0) || 0) * mult;
      const protein = (Number(food.protein ?? 0) || 0) * mult;
      const carbs = (Number(food.carbohydrate ?? 0) || 0) * mult;
      const fat =
        (Number(food.total_fat ?? (food as { fat?: number }).fat ?? 0) || 0) *
        mult;

      totalCalories += calories;
      totalProtein += protein;
      fiberG += (Number(food.fiber_total ?? 0) || 0) * mult;
      sodiumMg += (Number(food.sodium ?? 0) || 0) * mult;
      sugarsG += (Number(food.sugars_total ?? 0) || 0) * mult;
      satFatG += (Number(food.fatty_acids ?? 0) || 0) * mult;
      transFatG += getOptionalNumber(food, "trans_fat") * mult;
      caffeineMg += (Number(food.caffeine ?? 0) || 0) * mult;
      alcoholG += (Number(food.alcohol ?? 0) || 0) * mult;
      omega3G += getOptionalNumber(food, "omega_3") * mult;

      if (bucket === "breakfast" || bucket === firstMainSlot) {
        breakfastProtein += protein;
      }
      if (bucket === "dinner" || bucket === lastMainSlot) {
        hasLoggedDinner = true;
        dinnerCalories += calories;
      }
      if (fat >= 8) {
        hasFatInCurrentMeals = true;
      }
      if (carbs >= 35) {
        hasHeavyCarbMeal = true;
      }

      if (
        /(coffee|espresso|latte|cappuccino|americano|tea\b|black tea|green tea|matcha|yerba|mate|caffeine|قهوة|اسبريسو|نسكافيه|لاتيه|كابتشينو|شاي|ماتشا|متة|كافيين)/.test(
          text,
        )
      ) {
        hasTeaOrCoffee = true;
        caffeineItems += 1;
      }

      if (
        /(rice|potato|pasta|noodle|spaghetti|macaroni|couscous|أرز|ارز|رز|بطاطا|بطاطس|مكرونة|معكرونة|باستا|كسكس)/.test(
          text,
        )
      ) {
        hasRiceOrPotato = true;
      }

      if (
        /(broccoli|cauliflower|cabbage|kale|brussels|bok choy|بروكلي|قرنبيط|ملفوف|كرنب|كيل)/.test(
          text,
        )
      ) {
        hasCruciferous = true;
      }

      if (
        /(tomato|marinara|salsa|shakshuka|طماطم|بندورة|صلصة طماطم|شكشوكة)/.test(
          text,
        )
      ) {
        hasTomato = true;
      }

      if (
        /(lentil|chickpea|bean|fava|hummus|oat|barley|quinoa|whole wheat|عدس|حمص|فول|فاصوليا|لوبيا|شوفان|شعير|كينوا)/.test(
          text,
        )
      ) {
        hasLegumesOrWholeGrains = true;
      }

      if (
        /(milk|yogurt|yoghurt|kefir|cheese|labneh|cottage|whey|calcium|حليب|لبن|زبادي|روب|لبنة|جبن|جبنة|قريش|كالسيوم)/.test(
          text,
        )
      ) {
        hasDairyOrHighCalcium = true;
      }

      if (
        /(yogurt|yoghurt|kefir|kimchi|sauerkraut|kombucha|miso|pickle|laban rayeb|زبادي|روب|كفير|لبن رايب|كيمتشي|مخلل|مخمر|كمبوتشا|ميسو)/.test(
          text,
        )
      ) {
        hasFermentedFood = true;
      }

      if (
        /(iron|ferrous|spinach|lentil|liver|red meat|beef|sardine|حديد|سبانخ|كبدة|كبده|عدس|لحم|لحوم حمراء)/.test(
          text,
        )
      ) {
        hasIronFoodOrSupplement = true;
      }

      if (
        /(vitamin d|vit d|cholecalciferol|d3|فيتامين د|فيتامين d|د3)/.test(text)
      ) {
        hasVitaminDSupplement = true;
      }

      if (
        /(salmon|sardine|mackerel|tuna|trout|fish|shrimp|seafood|سمك|سلمون|سردين|تونة|تونه|ماكريل|جمبري|مأكولات بحرية)/.test(
          text,
        )
      ) {
        hasFishOrSeafood = true;
      }

      if (
        /(spinach|arugula|lettuce|kale|parsley|chard|collard|greens|سبانخ|جرجير|خس|بقدونس|ملوخية|سلق|ورقيات)/.test(
          text,
        )
      ) {
        hasLeafyGreens = true;
      }

      if (/(garlic|onion|leek|shallot|ثوم|بصل|كراث)/.test(text)) {
        hasGarlicOrOnion = true;
      }

      if (
        /(berry|berries|blueberry|strawberry|raspberry|blackberry|apple|orange|banana|kiwi|pomegranate|توت|فراولة|تفاح|برتقال|موز|كيوي|رمان)/.test(
          text,
        )
      ) {
        hasBerriesOrFruit = true;
      }

      if (/(oat|oatmeal|porridge|barley|شوفان|شعير)/.test(text)) {
        hasOatsOrBarley = true;
      }

      if (
        /(soda|cola|soft drink|energy drink|juice|sweetened tea|syrup|frappuccino|مشروب غازي|كولا|بيبسي|عصير|مشروب طاقة|شراب محلى)/.test(
          text,
        )
      ) {
        hasJuiceOrSugaryDrink = true;
      }

      if (
        /(almond|walnut|pistachio|cashew|nut|chia|flax|pumpkin seed|sesame|tahini|لوز|جوز|فستق|كاجو|مكسرات|شيا|كتان|بذور|سمسم|طحينة)/.test(
          text,
        )
      ) {
        hasNutsOrSeeds = true;
      }

      if (/(egg|omelet|omelette|بيض|أومليت|اومليت)/.test(text)) {
        hasEggs = true;
      }

      if (
        /(canned|soup|noodle|instant|chips|pickle|salami|sausage|bacon|cured|fast food|burger|pizza|fries|معلب|شوربة جاهزة|اندومي|نودلز|شيبس|مخلل|سجق|مرتديلا|لانشون|برجر|بيتزا|مقلي)/.test(
          text,
        )
      ) {
        hasCannedOrSaltyFood = true;
      }
    }
  }

  const safeWaterTarget = Math.max(0, Number(targetWaterMl) || 0);
  const safeWaterMl = Math.max(0, Number(waterMl) || 0);
  const waterGapMl = Math.max(0, safeWaterTarget - safeWaterMl);
  const waterPct = safeWaterTarget > 0 ? (safeWaterMl / safeWaterTarget) * 100 : 0;
  const sugarPct =
    totalCalories > 0 ? ((sugarsG * 4) / totalCalories) * 100 : 0;
  const satFatPct =
    totalCalories > 0 ? ((satFatG * 9) / totalCalories) * 100 : 0;
  const proteinGapG = Math.max(0, targetProteinG - totalProtein);

  return {
    totalItems,
    hasTeaOrCoffee,
    hasRiceOrPotato,
    hasCruciferous,
    hasTomato,
    hasLegumesOrWholeGrains,
    hasDairyOrHighCalcium,
    hasFermentedFood,
    hasIronFoodOrSupplement,
    hasVitaminDSupplement,
    hasFatInCurrentMeals,
    hasHeavyCarbMeal,
    hasLoggedDinner,
    hasFishOrSeafood,
    hasLeafyGreens,
    hasGarlicOrOnion,
    hasBerriesOrFruit,
    hasOatsOrBarley,
    hasJuiceOrSugaryDrink,
    hasNutsOrSeeds,
    hasEggs,
    hasCannedOrSaltyFood,
    dinnerCalories,
    breakfastProtein,
    totalProtein,
    totalCalories,
    caffeineItems,
    fiberG,
    sodiumMg,
    sugarPct,
    satFatPct,
    transFatG,
    caffeineMg,
    alcoholG,
    omega3G,
    proteinGapG,
    waterMl: safeWaterMl,
    waterTargetMl: safeWaterTarget,
    waterGapMl,
    waterPct,
  };
};

const phaseWeight = (
  currentPhase: TimeOfDayPhase,
  preferred: TimeOfDayPhase[],
): number => {
  if (currentPhase === "past_day") return 0;
  return preferred.includes(currentPhase) ? 16 : 0;
};

/**
 * Generates personalized, science-backed, non-overlapping Daily Tips that
 * complement (never duplicate) the AI Nutrition Coach by combining 19 core
 * high-priority clinical/food-synergy rules with 160 evidence-backed adaptive
 * catalog tips (179 total distinct tips).
 */
export const generatePersonalizedDailyTips = (
  input: DailyTipsEngineInput,
): PersonalizedDailyTip[] => {
  const {
    date,
    now = new Date(),
    nutritionState,
    meals,
    waterMl = 0,
    aiRecommendation = null,
    maxTips = MAX_DEFAULT_TIPS,
    retiredTipIds,
  } = input;
  const retiredSet =
    retiredTipIds instanceof Set
      ? retiredTipIds
      : new Set(retiredTipIds ?? []);

  const cleanDate = /^\d{4}-\d{2}-\d{2}/.test(date)
    ? date.slice(0, 10)
    : formatLocalDayKey(now);
  const unifiedState = selectUnifiedAdvisorState(
    aiRecommendation as Partial<AIRecommendation> | null,
    "daily_tips",
  );
  const unifiedTimeVerified =
    !unifiedState.isUnifiedContractValid ||
    (unifiedState.timeBindingApplied &&
      unifiedState.timeBasis !== "time_unverified");
  const rawUnifiedTimeOfDay = aiRecommendation?.dailyContext?.timeOfDay;
  const phase: TimeOfDayPhase =
    unifiedState.isUnifiedContractValid && rawUnifiedTimeOfDay
      ? rawUnifiedTimeOfDay === "late_night"
        ? "night"
        : rawUnifiedTimeOfDay
      : resolveTimeOfDayPhase(cleanDate, now);
  const isPastDay =
    phase === "past_day" ||
    (unifiedState.isUnifiedContractValid && !unifiedTimeVerified);
  const dayOfWeek = parseIsoDateToDayOfWeek(cleanDate);
  const isWeekend = dayOfWeek === "friday" || dayOfWeek === "saturday" || dayOfWeek === "sunday";
  const dayEntry = nutritionState.weeklySchedule?.[dayOfWeek];
  const profile = nutritionState.profile;
  const clinical = extractClinicalFlags(profile);
  const estimatedSweatMinutes =
    dayEntry?.hasTraining &&
    typeof dayEntry.trainingDurationMinutes === "number" &&
    dayEntry.trainingDurationMinutes > 0
      ? Math.round(dayEntry.trainingDurationMinutes)
      : profile.doesExercise
        ? 45
        : 0;
  const sport = resolveSportContext(
    nutritionState,
    dayEntry,
    estimatedSweatMinutes,
  );
  const configuredMainSlots = resolveConfiguredMainMealSlots(
    profile.mealsPerDay,
    profile.mainMealOrder,
  );
  const firstMainSlot = configuredMainSlots[0] ?? "breakfast";
  const lastMainSlot =
    configuredMainSlots[configuredMainSlots.length - 1] ?? "dinner";

  const coachWaterTarget = aiRecommendation?.targetsSnapshot?.waterTargetMl;
  const coachWaterConsumed = aiRecommendation?.targetsSnapshot?.waterConsumedMl;
  const coachProteinTarget = aiRecommendation?.targetsSnapshot?.proteinTarget;
  const effectiveWaterMl =
    waterMl > 0
      ? waterMl
      : typeof coachWaterConsumed === "number" && coachWaterConsumed > 0
        ? coachWaterConsumed
        : 0;
  const targetsExplicitlyUnconfigured =
    unifiedState.isUnifiedContractValid && !unifiedState.targetsConfigured;
  const effectiveWaterTargetMl = targetsExplicitlyUnconfigured
    ? 0
    : typeof coachWaterTarget === "number" && coachWaterTarget > 0
      ? coachWaterTarget
      : Math.max(2000, Math.round((profile.weightKg || 70) * 32));
  const effectiveProteinTargetG = targetsExplicitlyUnconfigured
    ? 0
    : typeof coachProteinTarget === "number" && coachProteinTarget > 0
      ? coachProteinTarget
      : Math.max(60, Math.round((profile.weightKg || 70) * 1.4));

  const foodsRaw = detectFoodSignals(
    meals,
    firstMainSlot,
    lastMainSlot,
    effectiveWaterMl,
    effectiveWaterTargetMl,
    effectiveProteinTargetG,
  );

  // Prefer AI Coach aggregated nutrient summaries when available and non-zero
  const fq = aiRecommendation?.foodQualitySummary;
  const foods: DailyTipFoodEval = {
    ...foodsRaw,
    sodiumMg:
      typeof fq?.sodiumMg === "number" && fq.sodiumMg > foodsRaw.sodiumMg
        ? fq.sodiumMg
        : foodsRaw.sodiumMg,
    sugarPct:
      typeof fq?.freeSugarPctOfEnergy === "number" &&
      fq.freeSugarPctOfEnergy > foodsRaw.sugarPct
        ? fq.freeSugarPctOfEnergy
        : foodsRaw.sugarPct,
    satFatPct:
      typeof fq?.satFatPctOfEnergy === "number" &&
      fq.satFatPctOfEnergy > foodsRaw.satFatPct
        ? fq.satFatPctOfEnergy
        : foodsRaw.satFatPct,
    transFatG:
      typeof fq?.transFatGrams === "number" &&
      fq.transFatGrams > foodsRaw.transFatG
        ? fq.transFatGrams
        : foodsRaw.transFatG,
    caffeineMg:
      typeof fq?.caffeineMg === "number" && fq.caffeineMg > foodsRaw.caffeineMg
        ? fq.caffeineMg
        : foodsRaw.caffeineMg,
    alcoholG:
      typeof fq?.alcoholG === "number" && fq.alcoholG > foodsRaw.alcoholG
        ? fq.alcoholG
        : foodsRaw.alcoholG,
    omega3G:
      typeof fq?.omega3G === "number" && fq.omega3G > foodsRaw.omega3G
        ? fq.omega3G
        : foodsRaw.omega3G,
    fiberG:
      typeof aiRecommendation?.targetsSnapshot?.fiberConsumed === "number" &&
      aiRecommendation.targetsSnapshot.fiberConsumed > foodsRaw.fiberG
        ? aiRecommendation.targetsSnapshot.fiberConsumed
        : foodsRaw.fiberG,
  };

  const age = profile.age ?? 30;
  const isOlderAdult = age >= 60;
  const mealsPerDay = Math.max(1, Math.min(6, Math.round(profile.mealsPerDay || 3)));
  const takesSupplements = Boolean(profile.takesSupplements);
  const dietaryPattern = profile.foodSources?.dietaryPattern ?? "omnivore";
  const isPlantBased =
    dietaryPattern === "vegan" || dietaryPattern === "vegetarian";
  const isCutting = profile.goal === "cut";
  const isBulking = profile.goal === "bulk";
  const fastCutPace = isCutting && profile.goalPace === "aggressive";
  const executionLog = dayEntry?.executionLog;
  const stateTags = executionLog?.stateTags ?? [];
  const sleepHours =
    typeof executionLog?.sleepHours === "number" &&
    Number.isFinite(executionLog.sleepHours)
      ? executionLog.sleepHours
      : null;
  const hasPoorSleep =
    (sleepHours !== null && sleepHours < 6.5) ||
    (executionLog?.sleepQuality !== null &&
      executionLog?.sleepQuality !== undefined &&
      executionLog.sleepQuality <= 2) ||
    stateTags.includes("poor_sleep");
  const hasHighStress =
    stateTags.includes("high_stress") || stateTags.includes("low_energy");
  const lowEnergy =
    stateTags.includes("low_energy") ||
    (typeof executionLog?.energyLevel === "number" &&
      executionLog.energyLevel <= 2);
  const poorWakeFeeling = executionLog?.wakeFeeling === "fatigued";
  const semanticEnabled = nutritionState.semanticParsingEnabled !== false;
  const semanticGuardCtx = {
    enabled: semanticEnabled,
    activeAllergies: profile.allergies,
    activeReligiousRules: profile.religiousDietaryRules,
    dietaryPattern: profile.foodSources?.dietaryPattern,
  };
  const symptomsRaw = executionLog?.headachesOrSymptoms ?? "";
  const mealTimingRaw = executionLog?.mealTimingNotes ?? "";
  const adjustmentNotesRaw = executionLog?.adjustmentNotes ?? "";
  const profileNotesRaw = profile.foodSources?.notes ?? "";

  const parsedSymptoms = parseNutritionText(symptomsRaw, {
    ...semanticGuardCtx,
    field: "headachesOrSymptoms",
  });
  const parsedMealTiming = parseNutritionText(mealTimingRaw, {
    ...semanticGuardCtx,
    field: "mealTimingNotes",
  });
  const parsedAdjustmentNotes = parseNutritionText(adjustmentNotesRaw, {
    ...semanticGuardCtx,
    field: "adjustmentNotes",
  });
  const parsedProfileNotes = parseNutritionText(profileNotesRaw, {
    ...semanticGuardCtx,
    field: "foodSourcesNotes",
  });

  const combinedActiveCodes: Record<string, boolean> = {
    ...parsedSymptoms.activeCodes,
    ...parsedMealTiming.activeCodes,
    ...parsedAdjustmentNotes.activeCodes,
    ...parsedProfileNotes.activeCodes,
  };
  const conflictCodes = new Map<string, "P1" | "P2" | "P3" | "P4">();
  for (const c of [
    ...(nutritionState.auditLog ?? []),
    ...parsedAdjustmentNotes.conflicts,
    ...parsedMealTiming.conflicts,
    ...parsedSymptoms.conflicts,
    ...parsedProfileNotes.conflicts,
  ]) {
    if (c.status === "needs_confirmation" && !conflictCodes.has(c.code)) {
      conflictCodes.set(c.code, c.precedence);
    }
  }

  const symptomsText = symptomsRaw.toLowerCase();
  const hasHeadacheGiTag = stateTags.includes("headache_gi");
  const fallbackNegated = /\b(no|not|never|without)\b|لا|ما|مش|مو/;
  const giSymptoms =
    hasHeadacheGiTag ||
    (semanticEnabled
      ? Boolean(
          combinedActiveCodes.giSymptomsCue ||
            combinedActiveCodes.giRefluxOrIbs,
        )
      : /(stomach|nausea|bloat|reflux|diarrhea|constipat|gi\b|معدة|غثيان|انتفاخ|ارتجاع|اسهال|إسهال|امساك|إمساك|قولون)/.test(
          `${symptomsText} ${adjustmentNotesRaw.toLowerCase()}`,
        ) && !fallbackNegated.test(symptomsText));
  const headache =
    hasHeadacheGiTag ||
    (semanticEnabled
      ? Boolean(
          combinedActiveCodes.headacheCue ||
            combinedActiveCodes.dizzinessSymptom,
        )
      : /(headache|migraine|dizzy|صداع|شقيقة|دوخة)/.test(
          `${symptomsText} ${adjustmentNotesRaw.toLowerCase()}`,
        ) && !fallbackNegated.test(symptomsText));
  const menstrualPhase = executionLog?.menstrualCyclePhase === "menstrual";
  const lutealPhase = executionLog?.menstrualCyclePhase === "luteal";
  const lifestyleText = [
    mealTimingRaw,
    adjustmentNotesRaw,
    profileNotesRaw,
    symptomsRaw,
  ]
    .join(" ")
    .toLowerCase();
  const isRamadan =
    unifiedState.isUnifiedContractValid && unifiedState.stateFlags
      ? unifiedState.stateFlags.ramadanFasting
      : semanticEnabled
        ? Boolean(combinedActiveCodes.ramadanFasting)
        : /(ramadan|suhoor|suhur|iftar|sahoor|رمضان|سحور|إفطار.?صائم|صيام.?رمضان|صائم|صيام.?إسلامي)/.test(
            lifestyleText,
          ) && !fallbackNegated.test(lifestyleText);
  const isNightShift =
    unifiedState.isUnifiedContractValid && unifiedState.stateFlags
      ? unifiedState.stateFlags.nightShift
      : semanticEnabled
        ? Boolean(combinedActiveCodes.nightShift)
        : /(night shift|shift work|graveyard shift|overnight shift|مناوبة.?ليلية|شفت.?ليلي|عمل.?ليلي|دوام.?ليلي|وردية.?ليلية)/.test(
            lifestyleText,
          ) && !fallbackNegated.test(lifestyleText);
  const isMenstrualOrLowIronRisk =
    menstrualPhase ||
    clinical.anemiaOrLowIron ||
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "postpartum";

  const lateCaffeine =
    unifiedState.isUnifiedContractValid && unifiedState.stateFlags
      ? unifiedState.stateFlags.lateCaffeineFlag
      : detectLateCaffeineFromInputs(
          dayEntry,
          meals as Record<string, Food[]>,
          now,
          cleanDate,
          true,
          aiRecommendation?.dailyContext?.timezone,
          undefined,
          semanticEnabled,
        );
  const hasCaffeineEveningOrLogged =
    foods.hasTeaOrCoffee || lateCaffeine || hasPoorSleep;

  const isDeskWork =
    profile.dailyWorkLevel === "desk" ||
    dayEntry?.workMovement === "sedentary";
  const isPhysicalWork =
    profile.dailyWorkLevel === "moderate_active" ||
    profile.dailyWorkLevel === "heavy_physical" ||
    dayEntry?.workMovement === "moderate_active" ||
    dayEntry?.workMovement === "heavy_physical";
  const hasOliveOilPref = (profile.foodSources?.fatSources ?? []).some((s) =>
    /olive|زيتون/i.test(s),
  );
  const hasEveningWorkout = sport.workoutTiming === "evening";

  const resolvedCircadianSchedule =
    aiRecommendation?.dailyContext?.circadianSchedule ??
    resolveCircadianSchedule({
      timezone: aiRecommendation?.dailyContext?.timezone ?? null,
      usualWakeTime: profile.usualWakeTime ?? null,
      usualBedtime: executionLog?.usualBedtime ?? profile.usualBedtime ?? null,
      scheduleNotesText: [mealTimingRaw, adjustmentNotesRaw, profileNotesRaw].join(
        " ",
      ),
      nightShift: isNightShift,
    });

  const localTimeParsed = parseHHMMToDecimalHour(
    aiRecommendation?.dailyContext?.localTime,
  );
  const nowDecimalHour =
    localTimeParsed ?? now.getHours() + now.getMinutes() / 60;
  const relPos = evaluateRelativeDayPosition(
    nowDecimalHour,
    resolvedCircadianSchedule,
  );
  const hoursUntilBed =
    typeof aiRecommendation?.dailyContext?.hoursUntilBedtime === "number"
      ? aiRecommendation.dailyContext.hoursUntilBedtime
      : !isPastDay
        ? relPos.hoursUntilBedtime
        : null;

  const coachCalorieTarget = aiRecommendation?.targetsSnapshot?.caloriesTarget;
  const coachCaloriesConsumed = aiRecommendation?.targetsSnapshot?.caloriesConsumed;
  const effectiveCaloriesConsumed =
    typeof coachCaloriesConsumed === "number" &&
    coachCaloriesConsumed > foods.totalCalories
      ? coachCaloriesConsumed
      : foods.totalCalories;
  const isMinorProfile = age < 18;
  const effectiveCalorieTarget = targetsExplicitlyUnconfigured
    ? 0
    : typeof coachCalorieTarget === "number" && coachCalorieTarget > 0
      ? coachCalorieTarget
      : profile.weightKg > 0
        ? Math.max(
            isMinorProfile ? 0 : 1200,
            Math.round(
              profile.weightKg *
                (isCutting && !isMinorProfile ? 24 : isBulking ? 36 : 30),
            ),
          )
        : 0;
  const effectiveProteinIntake =
    typeof aiRecommendation?.targetsSnapshot?.proteinConsumed === "number" &&
    aiRecommendation.targetsSnapshot.proteinConsumed > foods.totalProtein
      ? aiRecommendation.targetsSnapshot.proteinConsumed
      : foods.totalProtein;
  const weightKgSafe = profile.weightKg > 0 ? profile.weightKg : 70;
  const proteinPerKg = effectiveProteinIntake / weightKgSafe;

  const seed = hashDateSeed(cleanDate);

  const candidates: PersonalizedDailyTip[] = [];

  const pushTip = (tip: PersonalizedDailyTip) => {
    candidates.push(tip);
  };

  if (conflictCodes.size > 0) {
    const highestTier = [...conflictCodes.values()].includes("P1")
      ? "P1"
      : [...conflictCodes.values()][0];
    pushTip({
      id: "safety_conflict_needs_confirmation",
      category: "behavior",
      priorityScore: 100,
      titleRef: { key: "dailyTips.conflictNeedsConfirmation.title" },
      bodyRef: {
        key: "dailyTips.conflictNeedsConfirmation.body",
        params: { count: conflictCodes.size, tier: highestTier },
      },
      whyRef: {
        key: "dailyTips.conflictNeedsConfirmation.why",
        params: { tier: highestTier },
      },
      sourceLabel: "P1 > P2 > P3 > P4",
      sourceYear: "2026",
      studySummaryRef: {
        key: "dailyTips.conflictNeedsConfirmation.studySummary",
      },
      actionTagRef: { key: "dailyTips.conflictNeedsConfirmation.actionTag" },
      isTimeSensitive: true,
    });
  }

  // 1. Iron + Vitamin C vs Tea/Coffee Polyphenols (Hurrell & Egli 2010; Ahmad Fuzi et al. 2017; NIH ODS)
  if (
    foods.hasTeaOrCoffee ||
    foods.hasIronFoodOrSupplement ||
    isMenstrualOrLowIronRisk ||
    isPlantBased
  ) {
    let score = 62;
    let whyKey = "dailyTips.why.plantBasedIron";
    if (foods.hasTeaOrCoffee && foods.hasIronFoodOrSupplement) {
      score = 98;
      whyKey = "dailyTips.why.teaWithIronLogged";
    } else if (isMenstrualOrLowIronRisk && foods.hasTeaOrCoffee) {
      score = 96;
      whyKey = "dailyTips.why.ironRiskWithCoffee";
    } else if (foods.hasTeaOrCoffee) {
      score = 84;
      whyKey = "dailyTips.why.teaOrCoffeeLogged";
    } else if (isMenstrualOrLowIronRisk) {
      score = 86;
      whyKey = "dailyTips.why.ironRiskProfile";
    } else if (foods.hasIronFoodOrSupplement) {
      score = 78;
      whyKey = "dailyTips.why.ironFoodLogged";
    } else if (isPlantBased) {
      score = 76;
    }
    score += phaseWeight(phase, ["morning", "midday"]);

    pushTip({
      id: "iron_vitamin_c_tea_gap",
      category: "bioavailability",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.ironTeaGap.title" },
      bodyRef: { key: "dailyTips.tips.ironTeaGap.body" },
      whyRef: { key: whyKey },
      sourceLabel: "Ahmad Fuzi et al., AJCN · Hurrell & Egli",
      sourceYear: "2010 / 2017",
      studySummaryRef: { key: "dailyTips.tips.ironTeaGap.study" },
      actionTagRef: { key: "dailyTips.actions.waitOneHour" },
      isTimeSensitive: false,
    });
  }

  // 2. Alternate-day iron supplementation (Stoffel et al., Lancet Haematology 2017)
  if (takesSupplements && (isMenstrualOrLowIronRisk || foods.hasIronFoodOrSupplement)) {
    const score =
      (clinical.anemiaOrLowIron ? 94 : 80) + phaseWeight(phase, ["morning"]);
    pushTip({
      id: "alternate_day_iron",
      category: "bioavailability",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.alternateDayIron.title" },
      bodyRef: { key: "dailyTips.tips.alternateDayIron.body" },
      whyRef: {
        key: clinical.anemiaOrLowIron
          ? "dailyTips.why.supplementAnemia"
          : "dailyTips.why.takesSupplementsIron",
      },
      sourceLabel: "Stoffel et al., Lancet Haematology",
      sourceYear: "2017",
      studySummaryRef: { key: "dailyTips.tips.alternateDayIron.study" },
      actionTagRef: { key: "dailyTips.actions.morningEveryOtherDay" },
      isTimeSensitive: false,
    });
  }

  // 3. Calcium vs Iron separation (Hallberg et al., AJCN 1991)
  if (
    foods.hasDairyOrHighCalcium &&
    (foods.hasIronFoodOrSupplement || isMenstrualOrLowIronRisk || takesSupplements)
  ) {
    const score =
      (foods.hasIronFoodOrSupplement ? 90 : 75) +
      phaseWeight(phase, ["morning", "midday", "evening"]);
    pushTip({
      id: "calcium_iron_separation",
      category: "bioavailability",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.calciumIronGap.title" },
      bodyRef: { key: "dailyTips.tips.calciumIronGap.body" },
      whyRef: {
        key: foods.hasIronFoodOrSupplement
          ? "dailyTips.why.dairyAndIronLogged"
          : "dailyTips.why.dairyLoggedIronCare",
      },
      sourceLabel: "Hallberg et al., AJCN",
      sourceYear: "1991",
      studySummaryRef: { key: "dailyTips.tips.calciumIronGap.study" },
      actionTagRef: { key: "dailyTips.actions.separateMeals" },
      isTimeSensitive: false,
    });
  }

  // 4. Vitamin D3 absorption with dietary fat (Dawson-Hughes et al., JAND 2015)
  if (takesSupplements || clinical.vitaminDLow || foods.hasVitaminDSupplement) {
    const score =
      (foods.hasVitaminDSupplement
        ? 95
        : clinical.vitaminDLow
          ? 88
          : 74) + phaseWeight(phase, ["morning", "midday"]);
    pushTip({
      id: "vitamin_d_with_fat",
      category: "bioavailability",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.vitaminDFat.title" },
      bodyRef: { key: "dailyTips.tips.vitaminDFat.body" },
      whyRef: {
        key: foods.hasVitaminDSupplement
          ? "dailyTips.why.vitDLogged"
          : clinical.vitaminDLow
            ? "dailyTips.why.vitDLowProfile"
            : "dailyTips.why.takesSupplementsGeneral",
      },
      sourceLabel: "Dawson-Hughes et al., JAND",
      sourceYear: "2015",
      studySummaryRef: { key: "dailyTips.tips.vitaminDFat.study" },
      actionTagRef: { key: "dailyTips.actions.takeWithFatMeal" },
      isTimeSensitive: false,
    });
  }

  // 5. Meal sequencing: veggies & protein before carbs (Shukla et al., Diabetes Care 2015 / DOM 2018)
  {
    let score = 60;
    let whyKey = "dailyTips.why.generalMealOrder";
    if (clinical.diabetesOrInsulinResistance || clinical.pcos) {
      score = 93;
      whyKey = "dailyTips.why.glycemicProfile";
    } else if (foods.hasHeavyCarbMeal) {
      score = 86;
      whyKey = "dailyTips.why.carbMealLogged";
    } else if (isCutting) {
      score = 72;
      whyKey = "dailyTips.why.cutGoal";
    }
    score += phaseWeight(phase, ["midday", "evening"]);

    pushTip({
      id: "meal_sequencing_order",
      category: "behavior",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.mealOrder.title" },
      bodyRef: { key: "dailyTips.tips.mealOrder.body" },
      whyRef: { key: whyKey },
      sourceLabel: "Shukla et al., Diabetes Care",
      sourceYear: "2015 / 2017",
      studySummaryRef: { key: "dailyTips.tips.mealOrder.study" },
      actionTagRef: { key: "dailyTips.actions.veggiesProteinFirst" },
      isTimeSensitive: false,
    });
  }

  // 6. Post-meal gentle walk (2–15 min) — Buffey et al. 2022 Sports Medicine & DiPietro et al. 2013 Diabetes Care
  if (!isPastDay) {
    let score = 58;
    let whyKey = "dailyTips.why.generalPostMeal";
    if (clinical.diabetesOrInsulinResistance || clinical.pcos) {
      score = 91;
      whyKey = "dailyTips.why.glycemicProfile";
    } else if (foods.hasHeavyCarbMeal || foods.hasLoggedDinner) {
      score = 84;
      whyKey = foods.hasLoggedDinner
        ? "dailyTips.why.dinnerLogged"
        : "dailyTips.why.carbMealLogged";
    } else if (isOlderAdult) {
      score = 76;
      whyKey = "dailyTips.why.olderAdult";
    } else if (!sport.hasTrainingToday) {
      score = 70;
      whyKey = "dailyTips.why.restDay";
    }
    score += phaseWeight(phase, ["midday", "evening"]);

    pushTip({
      id: "post_meal_light_walk",
      category: "timing",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.postMealWalk.title" },
      bodyRef: { key: "dailyTips.tips.postMealWalk.body" },
      whyRef: { key: whyKey },
      sourceLabel: "Buffey et al., Sports Medicine · DiPietro et al.",
      sourceYear: "2013 / 2022",
      studySummaryRef: { key: "dailyTips.tips.postMealWalk.study" },
      actionTagRef: { key: "dailyTips.actions.walkTenMinutes" },
      isTimeSensitive: true,
    });
  }

  // 7. Cooked, chilled & reheated rice/potatoes (Resistant Starch RS3) — Sonia et al. 2015 APJCN
  if (
    foods.hasRiceOrPotato ||
    clinical.diabetesOrInsulinResistance ||
    clinical.pcos ||
    isCutting
  ) {
    const score =
      (foods.hasRiceOrPotato ? 92 : 68) +
      (clinical.diabetesOrInsulinResistance ? 8 : 0) +
      phaseWeight(phase, ["afternoon", "evening"]);
    pushTip({
      id: "resistant_starch_cooling",
      category: "food_science",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.cooledRice.title" },
      bodyRef: { key: "dailyTips.tips.cooledRice.body" },
      whyRef: {
        key: foods.hasRiceOrPotato
          ? "dailyTips.why.riceOrPotatoLogged"
          : "dailyTips.why.glycemicOrCutPrep",
      },
      sourceLabel: "Sonia et al., Asia Pac J Clin Nutr",
      sourceYear: "2015",
      studySummaryRef: { key: "dailyTips.tips.cooledRice.study" },
      actionTagRef: { key: "dailyTips.actions.chillAndReheat" },
      isTimeSensitive: false,
    });
  }

  // 8. Rescue cooked broccoli sulforaphane with raw mustard seed — Okunade et al. 2018 & Dosz & Jeffery 2013
  if (foods.hasCruciferous || isPlantBased || clinical.fattyLiver) {
    const score =
      (foods.hasCruciferous ? 94 : isPlantBased ? 76 : 62) +
      phaseWeight(phase, ["midday", "evening"]);
    pushTip({
      id: "broccoli_mustard_myrosinase",
      category: "food_science",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.broccoliMustard.title" },
      bodyRef: { key: "dailyTips.tips.broccoliMustard.body" },
      whyRef: {
        key: foods.hasCruciferous
          ? "dailyTips.why.cruciferousLogged"
          : "dailyTips.why.plantBasedCooking",
      },
      sourceLabel: "Okunade et al., Mol Nutr Food Res",
      sourceYear: "2018",
      studySummaryRef: { key: "dailyTips.tips.broccoliMustard.study" },
      actionTagRef: { key: "dailyTips.actions.addMustardPinch" },
      isTimeSensitive: false,
    });
  }

  // 9. Cooked tomatoes + olive oil for lycopene bioavailability — Fielding et al. 2005 APJCN
  if (
    foods.hasTomato ||
    clinical.dyslipidemia ||
    clinical.hypertension ||
    hasOliveOilPref
  ) {
    const score =
      (foods.hasTomato ? 89 : 66) + phaseWeight(phase, ["midday", "evening"]);
    pushTip({
      id: "tomato_olive_oil_lycopene",
      category: "food_science",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.tomatoOliveOil.title" },
      bodyRef: { key: "dailyTips.tips.tomatoOliveOil.body" },
      whyRef: {
        key: foods.hasTomato
          ? "dailyTips.why.tomatoLogged"
          : "dailyTips.why.heartHealthProfile",
      },
      sourceLabel: "Fielding et al., Asia Pac J Clin Nutr",
      sourceYear: "2005",
      studySummaryRef: { key: "dailyTips.tips.tomatoOliveOil.study" },
      actionTagRef: { key: "dailyTips.actions.cookWithOliveOil" },
      isTimeSensitive: false,
    });
  }

  // 10. Soaking legumes & grains to reduce phytates — Hotz & Gibson 2007 J Nutr
  if (foods.hasLegumesOrWholeGrains || isPlantBased || clinical.giRefluxOrIbs) {
    const score =
      (foods.hasLegumesOrWholeGrains ? 85 : isPlantBased ? 79 : 70) +
      phaseWeight(phase, ["afternoon", "evening"]);
    pushTip({
      id: "soak_legumes_phytate",
      category: "prep",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.soakLegumes.title" },
      bodyRef: { key: "dailyTips.tips.soakLegumes.body" },
      whyRef: {
        key: foods.hasLegumesOrWholeGrains
          ? "dailyTips.why.legumesLogged"
          : clinical.giRefluxOrIbs
            ? "dailyTips.why.giComfort"
            : "dailyTips.why.plantBasedCooking",
      },
      sourceLabel: "Hotz & Gibson, Journal of Nutrition",
      sourceYear: "2007",
      studySummaryRef: { key: "dailyTips.tips.soakLegumes.study" },
      actionTagRef: { key: "dailyTips.actions.soakAndRinse" },
      isTimeSensitive: false,
    });
  }

  // 11. Fermented foods for gut microbiome diversity — Wastyk & Sonnenburg et al., Cell 2021
  if (!foods.hasFermentedFood || clinical.giRefluxOrIbs || clinical.antibiotics) {
    const score =
      (clinical.antibiotics
        ? 91
        : clinical.giRefluxOrIbs
          ? 83
          : !foods.hasFermentedFood
            ? 64
            : 50) + phaseWeight(phase, ["midday", "evening"]);
    pushTip({
      id: "fermented_foods_microbiome",
      category: "food_science",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.fermentedFoods.title" },
      bodyRef: { key: "dailyTips.tips.fermentedFoods.body" },
      whyRef: {
        key: clinical.antibiotics
          ? "dailyTips.why.antibioticsRecovery"
          : clinical.giRefluxOrIbs
            ? "dailyTips.why.giComfort"
            : "dailyTips.why.noFermentedToday",
      },
      sourceLabel: "Wastyk & Sonnenburg et al., Cell",
      sourceYear: "2021",
      studySummaryRef: { key: "dailyTips.tips.fermentedFoods.study" },
      actionTagRef: { key: "dailyTips.actions.addOneServing" },
      isTimeSensitive: false,
    });
  }

  // 12. Even protein pacing across user's configured mealsPerDay — Mamerow et al., J Nutr 2014
  if (mealsPerDay >= 2) {
    const isSkewedBreakfast =
      foods.totalItems > 0 &&
      foods.breakfastProtein < 15 &&
      foods.totalProtein >= 40;
    const score =
      (isSkewedBreakfast
        ? 88
        : sport.hasTrainingToday || isOlderAdult || isBulking
          ? 77
          : 61) + phaseWeight(phase, ["morning"]);
    pushTip({
      id: "even_protein_pacing",
      category: "timing",
      priorityScore: score,
      titleRef: {
        key: "dailyTips.tips.proteinPacing.title",
        params: { meals: mealsPerDay },
      },
      bodyRef: {
        key: "dailyTips.tips.proteinPacing.body",
        params: { meals: mealsPerDay },
      },
      whyRef: {
        key: isSkewedBreakfast
          ? "dailyTips.why.skewedProtein"
          : isOlderAdult
            ? "dailyTips.why.olderAdult"
            : "dailyTips.why.mealsPerDayConfigured",
        params: { meals: mealsPerDay },
      },
      sourceLabel: "Mamerow et al., Journal of Nutrition",
      sourceYear: "2014",
      studySummaryRef: { key: "dailyTips.tips.proteinPacing.study" },
      actionTagRef: { key: "dailyTips.actions.spreadAcrossMeals" },
      isTimeSensitive: false,
    });
  }

  // 13. Pre-meal water loading (500 mL ~30 min before main meals) — Dennis et al., Obesity 2010
  // SAFETY: Never suggest high pre-meal water loading when heart failure / fluid caution is active.
  if (isCutting && !clinical.heartFailure && !isRamadan && !isPastDay) {
    const score =
      (isOlderAdult ? 83 : 71) + phaseWeight(phase, ["morning", "midday"]);
    pushTip({
      id: "pre_meal_water_loading",
      category: "behavior",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.preMealWater.title" },
      bodyRef: { key: "dailyTips.tips.preMealWater.body" },
      whyRef: {
        key: isOlderAdult
          ? "dailyTips.why.cutAndOlderAdult"
          : "dailyTips.why.cutGoal",
      },
      sourceLabel: "Dennis et al., Obesity",
      sourceYear: "2010",
      studySummaryRef: { key: "dailyTips.tips.preMealWater.study" },
      actionTagRef: { key: "dailyTips.actions.thirtyMinBeforeMeal" },
      isTimeSensitive: true,
    });
  }

  // 14. Eating slowly for GLP-1 / PYY satiety — Kokkinos et al. 2010 JCEM; Hurst & Fukuda 2018 BMJ Open
  {
    const score =
      (isCutting || clinical.diabetesOrInsulinResistance || clinical.glp1Medication
        ? 78
        : hasHighStress
          ? 82
          : 55) + phaseWeight(phase, ["midday", "evening"]);
    pushTip({
      id: "slow_eating_satiety",
      category: "behavior",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.slowEating.title" },
      bodyRef: { key: "dailyTips.tips.slowEating.body" },
      whyRef: {
        key: hasHighStress
          ? "dailyTips.why.stressDay"
          : clinical.glp1Medication
            ? "dailyTips.why.glp1Care"
            : isCutting
              ? "dailyTips.why.cutGoal"
              : "dailyTips.why.generalSatiety",
      },
      sourceLabel: "Kokkinos et al., JCEM · Hurst & Fukuda",
      sourceYear: "2010 / 2018",
      studySummaryRef: { key: "dailyTips.tips.slowEating.study" },
      actionTagRef: { key: "dailyTips.actions.twentyMinMeal" },
      isTimeSensitive: false,
    });
  }

  // 15. Screen-free attentive eating & meal memory — Robinson et al., AJCN 2013
  {
    const score =
      (hasHighStress
        ? 85
        : isCutting
          ? 74
          : 54) + phaseWeight(phase, ["midday", "evening"]);
    pushTip({
      id: "attentive_screen_free_eating",
      category: "behavior",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.attentiveEating.title" },
      bodyRef: { key: "dailyTips.tips.attentiveEating.body" },
      whyRef: {
        key: hasHighStress ? "dailyTips.why.stressDay" : "dailyTips.why.mealMemory",
      },
      sourceLabel: "Robinson et al., AJCN",
      sourceYear: "2013",
      studySummaryRef: { key: "dailyTips.tips.attentiveEating.study" },
      actionTagRef: { key: "dailyTips.actions.putScreensAway" },
      isTimeSensitive: false,
    });
  }

  // 16. Caffeine cutoff timing (6–8.8 h before sleep) — Drake et al. 2013 JCSM; Gardiner et al. 2023 Sleep Med Rev
  if ((hasCaffeineEveningOrLogged || isNightShift) && !isPastDay) {
    const score =
      (phase === "afternoon" || phase === "evening"
        ? 95
        : hasPoorSleep
          ? 90
          : foods.hasTeaOrCoffee
            ? 79
            : 60) + phaseWeight(phase, ["afternoon", "evening"]);
    pushTip({
      id: "caffeine_sleep_cutoff",
      category: "recovery",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.caffeineCutoff.title" },
      bodyRef: { key: "dailyTips.tips.caffeineCutoff.body" },
      whyRef: {
        key: hasPoorSleep
          ? "dailyTips.why.poorSleepDay"
          : foods.hasTeaOrCoffee
            ? "dailyTips.why.teaOrCoffeeLogged"
            : "dailyTips.why.afternoonWindow",
      },
      sourceLabel: "Gardiner et al., Sleep Med Rev · Drake et al.",
      sourceYear: "2013 / 2023",
      studySummaryRef: { key: "dailyTips.tips.caffeineCutoff.study" },
      actionTagRef: { key: "dailyTips.actions.switchToHerbal" },
      isTimeSensitive: true,
    });
  }

  // 17. Dinner 2–3 h before bedtime — Gu et al. 2020 JCEM & ACG GERD Guideline
  if (!isRamadan && !isNightShift) {
    const score =
      (clinical.giRefluxOrIbs
        ? 94
        : phase === "evening" || phase === "night"
          ? 86
          : 57) + phaseWeight(phase, ["evening", "night"]);
    pushTip({
      id: "dinner_bedtime_gap",
      category: "timing",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.dinnerGap.title" },
      bodyRef: { key: "dailyTips.tips.dinnerGap.body" },
      whyRef: {
        key: clinical.giRefluxOrIbs
          ? "dailyTips.why.refluxCare"
          : phase === "evening" || phase === "night"
            ? "dailyTips.why.eveningWindow"
            : "dailyTips.why.generalCircadian",
      },
      sourceLabel: "Gu et al., JCEM · ACG GERD Guideline",
      sourceYear: "2020 / 2022",
      studySummaryRef: { key: "dailyTips.tips.dinnerGap.study" },
      actionTagRef: { key: "dailyTips.actions.finishThreeHoursEarly" },
      isTimeSensitive: phase === "evening" || phase === "night",
    });
  }

  // 18. Early circadian eating window — Sutton et al. 2018 Cell Metabolism
  if (!isRamadan && !isNightShift && !isBulking) {
    const score =
      (clinical.diabetesOrInsulinResistance || clinical.hypertension
        ? 81
        : 52) + phaseWeight(phase, ["morning"]);
    pushTip({
      id: "early_circadian_window",
      category: "timing",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.earlyWindow.title" },
      bodyRef: { key: "dailyTips.tips.earlyWindow.body" },
      whyRef: {
        key: clinical.diabetesOrInsulinResistance
          ? "dailyTips.why.glycemicProfile"
          : "dailyTips.why.generalCircadian",
      },
      sourceLabel: "Sutton et al., Cell Metabolism",
      sourceYear: "2018",
      studySummaryRef: { key: "dailyTips.tips.earlyWindow.study" },
      actionTagRef: { key: "dailyTips.actions.frontLoadCalories" },
      isTimeSensitive: false,
    });
  }

  // 19. Pre-sleep casein / slow protein on resistance training days or older adults
  // SAFETY: Do not suggest heavy pre-sleep snacks for users with GERD / acid reflux.
  if (
    !clinical.giRefluxOrIbs &&
    !isRamadan &&
    (sport.discipline === "resistance" || isOlderAdult || isBulking)
  ) {
    const score =
      (sport.hasTrainingToday && sport.discipline === "resistance"
        ? 87
        : isOlderAdult
          ? 79
          : 66) + phaseWeight(phase, ["night", "evening"]);
    pushTip({
      id: "pre_sleep_slow_protein",
      category: "recovery",
      priorityScore: score,
      titleRef: { key: "dailyTips.tips.preSleepProtein.title" },
      bodyRef: { key: "dailyTips.tips.preSleepProtein.body" },
      whyRef: {
        key: sport.hasTrainingToday
          ? "dailyTips.why.resistanceTrainingDay"
          : isOlderAdult
            ? "dailyTips.why.olderAdult"
            : "dailyTips.why.bulkGoal",
      },
      sourceLabel: "Trommelen & van Loon · Snijders et al.",
      sourceYear: "2016 / 2019",
      studySummaryRef: { key: "dailyTips.tips.preSleepProtein.study" },
      actionTagRef: { key: "dailyTips.actions.caseinBeforeSleep" },
      isTimeSensitive: phase === "evening" || phase === "night",
    });
  }

  // ── 220-tip evidence-backed adaptive catalog ──────────────────────────────
  const scoreBreakdown = aiRecommendation?.scoreBreakdown;
  const historyInsights = aiRecommendation?.historyInsights;
  const checkIns = Array.isArray(nutritionState.checkIns)
    ? nutritionState.checkIns
    : [];
  const weeklyValues = Object.values(nutritionState.weeklySchedule ?? {});
  const missedOrAdjustedDaysThisWeek = weeklyValues.filter(
    (d) =>
      d?.executionLog?.adherenceStatus === "missed" ||
      d?.executionLog?.adherenceStatus === "adjusted",
  ).length;
  const lastTwoCheckIns = checkIns.slice(-2);
  const lowAdherenceStreak =
    lastTwoCheckIns.length >= 2 &&
    lastTwoCheckIns.every((c) => Number(c.adherencePct ?? 100) < 75);
  const weeksInDeficit = Number(nutritionState.calibration?.weeksInDeficit ?? 0);
  const dietBreakFlagged = Boolean(
    aiRecommendation?.activeScenarios?.some((s) =>
      /diet.?break/i.test(s.id ?? ""),
    ),
  );
  const recentLoggedDaysCount =
    typeof historyInsights?.recentDaysCount === "number"
      ? historyInsights.recentDaysCount
      : 0;
  const hasCustomBedtime = Boolean(
    (executionLog?.usualBedtime && executionLog.usualBedtime.trim()) ||
      (profile.usualBedtime && profile.usualBedtime.trim()),
  );
  const hasBodyComposition =
    (typeof profile.directBodyFatPct === "number" &&
      profile.directBodyFatPct > 0) ||
    Boolean(
      profile.circumferences?.waist?.[0] &&
        profile.circumferences.waist[0] > 0,
    );
  const waterConsistencyDays = Math.max(
    0,
    Math.round(Number(profile.waterConsistencyDays ?? 0)),
  );
  const isDefaultMainOrder =
    !profile.mainMealOrder || profile.mainMealOrder.length === 0;
  const hasCustomMealPrefs = mealsPerDay !== 3 || !isDefaultMainOrder;

  const evalCtx: DailyTipEvalContext = {
    cleanDate,
    phase,
    isPastDay,
    dayOfWeek,
    isWeekend,
    seed,
    age,
    isOlderAdult,
    mealsPerDay,
    takesSupplements,
    dietaryPattern,
    isPlantBased,
    isCutting,
    isBulking,
    fastCutPace,
    physiologicalStatus: profile.physiologicalStatus ?? "standard",
    hasOliveOilPref,
    clinical,
    sport,
    isDeskWork,
    isPhysicalWork,
    hasPoorSleep,
    sleepHours,
    hasHighStress,
    poorWakeFeeling,
    lowEnergy,
    giSymptoms,
    headache,
    menstrualPhase,
    lutealPhase,
    isRamadan,
    isNightShift,
    lateCaffeine,
    hasEveningWorkout,
    circadian: {
      chronotypeTier: resolvedCircadianSchedule.tier,
      hasCustomBedtime,
      bedtimeLabel: resolvedCircadianSchedule.bedLocalTime,
      lastMealCutoffLabel: resolvedCircadianSchedule.lastMealCutoffLocalTime,
      caffeineCutoffLabel: formatDecimalHourHHMM(
        resolvedCircadianSchedule.lateCaffeineCutoffHour,
      ),
      hoursUntilBed,
      isNearBedtimeCutoff:
        !isPastDay &&
        ((hoursUntilBed !== null && hoursUntilBed <= 3.5) ||
          relPos.isDinnerBufferOrLater),
      isPastCaffeineCutoff: !isPastDay && relPos.isPastCaffeineCutoff,
      isSleepWindow: !isPastDay && relPos.isSleepWindow,
      timezoneShiftDetected: Boolean(
        aiRecommendation?.dailyContext?.timezoneShiftDetected ||
          aiRecommendation?.diagnostics?.timezoneShiftDetected,
      ),
    },
    limits: {
      calorieTarget: effectiveCalorieTarget,
      caloriesConsumed: effectiveCaloriesConsumed,
      isCalorieSurplusOverLimit:
        effectiveCalorieTarget > 0 &&
        effectiveCaloriesConsumed >= effectiveCalorieTarget * 1.15,
      proteinPerKg,
      isExtremeProteinIntake:
        effectiveProteinIntake > 0 && proteinPerKg >= 2.6,
      isOverhydration:
        foods.waterMl >= 4500 ||
        (foods.waterTargetMl > 0 &&
          foods.waterMl >= Math.max(3800, foods.waterTargetMl * 1.65)),
    },
    logging: {
      noMealsLoggedToday: foods.totalItems === 0,
      noMealsByMiddayOrLater:
        !isPastDay &&
        foods.totalItems === 0 &&
        (phase === "midday" ||
          phase === "afternoon" ||
          phase === "evening" ||
          phase === "night"),
      waterOnlyDay: foods.totalItems === 0 && foods.waterMl > 0,
      supplementsOnlyDay:
        foods.totalItems > 0 && foods.totalCalories < 60 && takesSupplements,
      eveningUnderlogged:
        !isPastDay &&
        (phase === "evening" || phase === "night") &&
        foods.totalItems > 0 &&
        effectiveCalorieTarget > 0 &&
        effectiveCaloriesConsumed < effectiveCalorieTarget * 0.35,
      recentLoggedDaysCount,
      hasSparseRecentHistory:
        typeof historyInsights?.recentDaysCount === "number" &&
        recentLoggedDaysCount >= 1 &&
        recentLoggedDaysCount <= 2,
      isPastDayUnderlogged:
        isPastDay &&
        effectiveCalorieTarget > 0 &&
        effectiveCaloriesConsumed > 0 &&
        effectiveCaloriesConsumed < effectiveCalorieTarget * 0.45,
    },
    sparseInputs: {
      targetsUnconfigured:
        targetsExplicitlyUnconfigured ||
        !(profile.weightKg > 0 && profile.heightCm > 0 && profile.age > 0),
      isStandardTier: nutritionState.systemTier === "standard",
      healthNotConfirmed: profile.healthStatusConfirmed === false,
      missingBedtime: !hasCustomBedtime && !isNightShift,
      missingBodyComposition: !hasBodyComposition,
      waterConsistencyDays,
      lowWaterConsistency: waterConsistencyDays <= 1,
      noCheckInsYet: checkIns.length === 0,
      emptyDailyStateTags:
        stateTags.length === 0 &&
        sleepHours === null &&
        !executionLog?.wakeFeeling &&
        !executionLog?.energyLevel,
      hasDietaryPatternConfigured: Boolean(
        dietaryPattern !== "omnivore" ||
          (profile.foodSources?.proteinSources?.length ?? 0) > 0 ||
          (profile.foodSources?.fatSources?.length ?? 0) > 0 ||
          (profile.foodSources?.fiberSources?.length ?? 0) > 0,
      ),
      hasCustomMealPrefs,
    },
    drift: {
      weeksInDeficit,
      longDeficitNeedsBreak:
        isCutting && (weeksInDeficit >= 6 || dietBreakFlagged),
      missedWorkoutToday: executionLog?.adherenceStatus === "missed",
      missedOrAdjustedDaysThisWeek,
      lowAdherenceStreak,
      plateauOrDriftRisk:
        missedOrAdjustedDaysThisWeek >= 2 ||
        lowAdherenceStreak ||
        Boolean(aiRecommendation?.activeScenarios?.some((s) => /plateau|drift/i.test(s.id ?? ""))),
    },
    neglected: {
      isTeen: age > 0 && age < 18,
      isLactating: profile.physiologicalStatus === "lactating",
      noProduceToday:
        foods.totalItems > 0 &&
        !foods.hasLeafyGreens &&
        !foods.hasBerriesOrFruit &&
        !foods.hasCruciferous &&
        !foods.hasTomato &&
        foods.fiberG < 10,
      noWaterLoggedToday: foods.waterMl === 0,
    },
    foods,
    ai: {
      overall:
        typeof scoreBreakdown?.overall === "number"
          ? scoreBreakdown.overall
          : null,
      macroAlignment:
        typeof scoreBreakdown?.macroAlignment === "number"
          ? scoreBreakdown.macroAlignment
          : null,
      foodQuality:
        typeof scoreBreakdown?.foodQuality === "number"
          ? scoreBreakdown.foodQuality
          : null,
      hydration:
        typeof scoreBreakdown?.hydration === "number"
          ? scoreBreakdown.hydration
          : null,
      micronutrients:
        typeof scoreBreakdown?.micronutrients === "number"
          ? scoreBreakdown.micronutrients
          : null,
      recoveryAndTiming:
        typeof scoreBreakdown?.recoveryAndTiming === "number"
          ? scoreBreakdown.recoveryAndTiming
          : null,
      upfCount:
        typeof fq?.ultraProcessedCount === "number"
          ? fq.ultraProcessedCount
          : 0,
      lowProduceHistory:
        typeof historyInsights?.lowProduceDaysCount === "number" &&
        historyInsights.lowProduceDaysCount >= 2,
      lowDiversityHistory:
        typeof historyInsights?.uniqueFoodsCount === "number" &&
        historyInsights.recentDaysCount !== undefined &&
        historyInsights.recentDaysCount >= 3 &&
        historyInsights.uniqueFoodsCount <= 8,
      noFishHistory:
        historyInsights?.hasFishInHistory === false &&
        (historyInsights?.recentDaysCount ?? 0) >= 2,
      inputsActiveCount: aiRecommendation?.inputsActiveCount ?? 0,
    },
  };

  for (const tip of buildCatalogDailyTips(evalCtx)) {
    candidates.push(tip);
  }

  // Rank deterministically: priority score desc, then gentle date-based rotation on close ties
  // so tips adapt to user inputs and evolve across days without jumping randomly mid-day.
  const ranked = candidates.sort((a, b) => {
    const diff = b.priorityScore - a.priorityScore;
    if (Math.abs(diff) > 3) return diff;
    const hashA = (hashDateSeed(`${a.id}:${cleanDate}`) + seed) % 97;
    const hashB = (hashDateSeed(`${b.id}:${cleanDate}`) + seed) % 97;
    if (hashB !== hashA) return hashB - hashA;
    return diff;
  });

  // Deduplicate first and filter out permanently retired one-time tips
  const seen = new Set<string>();
  const uniqueRanked: PersonalizedDailyTip[] = [];
  for (const tip of ranked) {
    if (seen.has(tip.id) || retiredSet.has(tip.id)) continue;
    seen.add(tip.id);
    uniqueRanked.push(tip);
  }

  // For the standard 5-tip daily deck, pick the top tip first and then favor
  // distinct categories across the remaining slots so the user gets balanced,
  // varied, evidence-backed daily practice instead of 5 repeats of one category.
  if (maxTips <= 5 && uniqueRanked.length > 0) {
    const result: PersonalizedDailyTip[] = [uniqueRanked[0]];
    const pickedIds = new Set<string>([uniqueRanked[0].id]);
    const pickedCategories = new Set<string>([uniqueRanked[0].category]);
    const topScore = uniqueRanked[0].priorityScore;

    for (const tip of uniqueRanked) {
      if (result.length >= maxTips) break;
      if (pickedIds.has(tip.id)) continue;
      if (pickedCategories.has(tip.category)) continue;
      if (tip.priorityScore < topScore - 34) continue;
      pickedIds.add(tip.id);
      pickedCategories.add(tip.category);
      result.push(tip);
    }

    for (const tip of uniqueRanked) {
      if (result.length >= maxTips) break;
      if (pickedIds.has(tip.id)) continue;
      pickedIds.add(tip.id);
      result.push(tip);
    }

    return result;
  }

  return uniqueRanked.slice(0, maxTips);
};
