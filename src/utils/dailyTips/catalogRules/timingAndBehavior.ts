import {
  defaultWhyForContext,
  isLowScore,
  w,
  type TipRuleSpec,
} from "../catalogTypes";
import { phaseBoost, round1 } from "../primitivesAndSeeds";

export const TIMING_AND_BEHAVIOR_RULES: readonly TipRuleSpec[] = [
  // ── 3. Timing (28) ─────────────────────────────────────────────────────────
  {
    id: "preWorkoutCarbs",
    category: "timing",
    actionKey: "fuelBeforeRun",
    sourceLabel: "ACSM / ISSN Position Stand",
    sourceYear: "2016 / 2024",
    include: (ctx, m) =>
      ctx.sport.hasTrainingToday && m.workoutMinVal >= 30 && !ctx.isRamadan,
    isTimeSensitive: true,
    params: (_ctx, m) => ({ minutes: m.workoutMinVal }),
    why: (ctx, m) =>
      ctx.sport.durationMinutes >= 60
        ? w("longSession", { minutes: m.workoutMinVal })
        : w("generalDaily"),
    score: (ctx) =>
      (ctx.sport.hasTrainingToday ? 78 : 30) +
      phaseBoost(ctx.phase, ["morning", "midday"], 10),
  },
  {
    id: "intraWorkoutFuel",
    category: "timing",
    actionKey: "intraWorkoutFuel",
    sourceLabel: "ISSN Endurance Guidelines",
    sourceYear: "2023",
    include: (ctx, m) =>
      ctx.sport.hasTrainingToday &&
      m.workoutMinVal >= 60 &&
      (ctx.sport.discipline === "endurance" ||
        ctx.sport.discipline === "mixed") &&
      !ctx.isRamadan,
    isTimeSensitive: true,
    why: (_ctx, m) => w("longSession", { minutes: m.workoutMinVal }),
    score: (ctx) =>
      86 + phaseBoost(ctx.phase, ["morning", "midday", "afternoon"], 6),
  },
  {
    id: "postWorkoutCombo",
    category: "timing",
    actionKey: "refuelFast",
    sourceLabel: "ISSN Nutrient Timing Stand",
    sourceYear: "2017",
    include: (ctx) => ctx.sport.hasTrainingToday && !ctx.isRamadan,
    isTimeSensitive: true,
    why: (ctx) =>
      ctx.sport.setsCount >= 16
        ? w("highVolumeSets", { sets: ctx.sport.setsCount })
        : ctx.sport.discipline === "endurance"
          ? w("enduranceDay")
          : w("resistanceTrainingDay"),
    score: (ctx) =>
      (ctx.sport.hasTrainingToday ? 79 : 30) +
      phaseBoost(ctx.phase, ["midday", "afternoon", "evening"], 9),
  },
  {
    id: "rapidDoubleSession",
    category: "timing",
    actionKey: "refuelFast",
    sourceLabel: "ISSN Nutrient Timing Stand",
    sourceYear: "2017",
    include: (ctx, m) =>
      ctx.sport.hasTrainingToday &&
      ctx.sport.exertionTier === "high" &&
      m.workoutMinVal >= 90,
    why: (_ctx, m) => w("longSession", { minutes: m.workoutMinVal }),
    score: (ctx, m) =>
      ctx.sport.exertionTier === "high" && m.workoutMinVal >= 90 ? 83 : 42,
  },
  {
    id: "breakfastProteinAnchor",
    category: "timing",
    actionKey: "anchorBreakfast",
    sourceLabel: "Clinical Meal-Timing Trials",
    sourceYear: "2015 / 2022",
    include: (ctx) => !ctx.isRamadan && !ctx.isNightShift,
    why: (ctx) =>
      ctx.foods.totalItems > 0 && ctx.foods.breakfastProtein < 18
        ? w("skewedProtein")
        : ctx.phase === "morning"
          ? w("morningPhase")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.foods.totalItems > 0 && ctx.foods.breakfastProtein < 18 ? 82 : 55) +
      phaseBoost(ctx.phase, ["morning"], 14),
  },
  {
    id: "afternoonSlumpSnack",
    category: "timing",
    actionKey: "midAfternoonPair",
    sourceLabel: "Glycemic & Satiety Reviews",
    sourceYear: "2020",
    include: (ctx) => !ctx.isRamadan,
    isTimeSensitive: (ctx) => ctx.phase === "afternoon",
    why: (ctx) =>
      ctx.phase === "afternoon" ? w("afternoonPhase") : defaultWhyForContext(ctx),
    score: (ctx) => 52 + phaseBoost(ctx.phase, ["afternoon"], 24),
  },
  {
    id: "noCoffeeEmptyStomach",
    category: "timing",
    actionKey: "noEmptyCoffee",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2024",
    include: (ctx) => ctx.foods.hasTeaOrCoffee || ctx.clinical.giRefluxOrIbs,
    why: (ctx) =>
      ctx.foods.hasTeaOrCoffee
        ? w("teaOrCoffeeLogged")
        : ctx.clinical.giRefluxOrIbs
          ? w("refluxCare")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.clinical.giRefluxOrIbs && ctx.foods.hasTeaOrCoffee
        ? 83
        : ctx.foods.hasTeaOrCoffee
          ? 67
          : 48) + phaseBoost(ctx.phase, ["morning"], 10),
  },
  {
    id: "consistentMealRhythm",
    category: "timing",
    actionKey: "regularMeals",
    sourceLabel: "Chrononutrition Reviews",
    sourceYear: "2023",
    include: (ctx) => !ctx.isRamadan,
    why: (ctx) =>
      isLowScore(ctx.ai.recoveryAndTiming)
        ? w("coachLowTiming", { score: round1(ctx.ai.recoveryAndTiming ?? 0) })
        : ctx.clinical.migraine
          ? w("migraineCare")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.migraine
        ? 81
        : isLowScore(ctx.ai.recoveryAndTiming)
          ? 74
          : 50,
  },
  {
    id: "weekendScheduleAnchor",
    category: "timing",
    actionKey: "weekendAnchor",
    sourceLabel: "Circadian Epidemiology Reviews",
    sourceYear: "2022",
    include: (ctx) => ctx.isWeekend && !ctx.isRamadan && !ctx.isNightShift,
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isWeekend ? 75 : 35),
  },
  {
    id: "avoidHugeGaps",
    category: "timing",
    actionKey: "midAfternoonPair",
    sourceLabel: "Behavioral Appetite Trials",
    sourceYear: "2021",
    include: (ctx) => !ctx.isRamadan && ctx.mealsPerDay >= 3,
    why: (ctx) => (ctx.isCutting ? w("cutGoal") : w("postMealGap")),
    score: (ctx) =>
      ctx.isCutting && !ctx.isRamadan ? 68 : !ctx.isRamadan ? 49 : 20,
  },
  {
    id: "lunchFocusBalance",
    category: "timing",
    actionKey: "plateMethod",
    sourceLabel: "Postprandial Alertness Studies",
    sourceYear: "2020",
    include: (ctx) => !ctx.isRamadan,
    why: (ctx) =>
      ctx.phase === "midday"
        ? w("middayPhase")
        : ctx.isDeskWork
          ? w("deskWork")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      50 + phaseBoost(ctx.phase, ["midday"], 22) + (ctx.isDeskWork ? 8 : 0),
  },
  {
    id: "enduranceCarbLoadDay",
    category: "timing",
    actionKey: "fuelBeforeRun",
    sourceLabel: "ACSM / ISSN Endurance Stand",
    sourceYear: "2016 / 2024",
    include: (ctx) =>
      ctx.sport.hasTrainingToday && ctx.sport.discipline === "endurance",
    why: () => w("enduranceDay"),
    score: (ctx) =>
      ctx.sport.discipline === "endurance" && ctx.sport.exertionTier === "high"
        ? 86
        : 74,
  },
  {
    id: "restDayCarbScale",
    category: "timing",
    actionKey: "plateMethod",
    sourceLabel: "Periodized Nutrition Guidelines",
    sourceYear: "2021",
    include: (ctx) =>
      !ctx.sport.hasTrainingToday || ctx.sport.discipline === "mobility",
    why: (ctx) =>
      ctx.sport.adherenceStatus === "missed"
        ? w("missedWorkout")
        : ctx.sport.discipline === "mobility"
          ? w("mobilityDay")
          : w("restDay"),
    score: (ctx) =>
      ctx.sport.adherenceStatus === "missed"
        ? 78
        : !ctx.sport.hasTrainingToday
          ? 60
          : 30,
  },
  {
    id: "morningWaterFrontLoad",
    category: "timing",
    actionKey: "sipSteadily",
    sourceLabel: "Physiological Hydration Guidance",
    sourceYear: "2023",
    include: (ctx, m) =>
      !ctx.clinical.heartFailure && !ctx.isRamadan && m.waterGapVal >= 250,
    isTimeSensitive: true,
    params: (_ctx, m) => ({ waterGapMl: m.waterGapVal }),
    why: (_ctx, m) =>
      m.isLowWater
        ? w("waterGapLarge", { waterGapMl: m.waterGapVal })
        : w("morningPhase"),
    score: (ctx, m) =>
      (m.isLowWater ? 79 : 54) + phaseBoost(ctx.phase, ["morning"], 13),
  },
  {
    id: "spreadWaterEvenly",
    category: "timing",
    actionKey: "sipSteadily",
    sourceLabel: "ACSM Hydration Guidance",
    sourceYear: "2023",
    include: (ctx) =>
      !ctx.clinical.heartFailure && !ctx.isRamadan && ctx.foods.waterTargetMl > 0,
    params: (_ctx, m) => ({ waterPct: m.waterPctVal }),
    why: (ctx, m) =>
      isLowScore(ctx.ai.hydration)
        ? w("coachLowHydration", { score: round1(ctx.ai.hydration ?? 0) })
        : w("waterLowPct", { waterPct: m.waterPctVal }),
    score: (ctx) =>
      isLowScore(ctx.ai.hydration) ? 84 : ctx.foods.waterPct < 60 ? 78 : 50,
  },
  {
    id: "ramadanSuhoorSlow",
    category: "timing",
    actionKey: "regularMeals",
    sourceLabel: "WHO Ramadan Nutrition Guidance",
    sourceYear: "2024",
    include: (ctx) => ctx.isRamadan,
    why: () => w("ramadanMode"),
    score: () => 92,
  },
  {
    id: "ramadanIftarGentle",
    category: "timing",
    actionKey: "twentyMinMeal",
    sourceLabel: "WHO Ramadan Nutrition Guidance",
    sourceYear: "2024",
    include: (ctx) => ctx.isRamadan,
    why: () => w("ramadanMode"),
    score: () => 91,
  },
  {
    id: "nightShiftAnchor",
    category: "timing",
    actionKey: "regularMeals",
    sourceLabel: "CDC / NIOSH Shift-Work Guidance",
    sourceYear: "2023",
    include: (ctx) => ctx.isNightShift,
    why: () => w("nightShiftMode"),
    score: () => 92,
  },
  {
    id: "preRunLowFiber",
    category: "timing",
    actionKey: "fuelBeforeRun",
    sourceLabel: "Sports Gastroenterology Consensus",
    sourceYear: "2020",
    include: (ctx) =>
      ctx.sport.hasTrainingToday &&
      ctx.sport.discipline === "endurance" &&
      !ctx.isRamadan,
    why: () => w("enduranceDay"),
    score: (ctx) => (ctx.sport.discipline === "endurance" ? 73 : 42),
  },
  {
    id: "waterWithCreatine",
    category: "timing",
    actionKey: "sipSteadily",
    sourceLabel: "ISSN Creatine Position Stand",
    sourceYear: "2017",
    include: (ctx) =>
      ctx.takesSupplements &&
      !ctx.clinical.kidneyCaution &&
      !ctx.clinical.heartFailure &&
      ctx.sport.hasTrainingToday,
    why: () => w("takesSupplementsGeneral"),
    score: (ctx) =>
      ctx.sport.discipline === "resistance" ||
      ctx.sport.discipline === "explosive"
        ? 71
        : 50,
  },
  {
    id: "olderAdultProteinDose",
    category: "timing",
    actionKey: "spreadAcrossMeals",
    sourceLabel: "ESPEN Geriatric Nutrition Guideline",
    sourceYear: "2022",
    include: (ctx) => ctx.isOlderAdult && !ctx.clinical.kidneyCaution,
    params: (ctx) => ({ meals: ctx.mealsPerDay }),
    why: () => w("olderAdult"),
    score: (ctx) => (ctx.isOlderAdult ? 83 : 30),
  },
  {
    id: "glycemicLateNightAvoid",
    category: "timing",
    actionKey: "frontLoadCalories",
    sourceLabel: "Circadian Nutrition Trials",
    sourceYear: "2020",
    include: (ctx) => !ctx.isRamadan && !ctx.isNightShift,
    why: (ctx) =>
      ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.pcos
        ? w("glycemicProfile")
        : ctx.phase === "evening" || ctx.phase === "night"
          ? w("nightPhase")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.pcos ? 79 : 50) +
      phaseBoost(ctx.phase, ["evening", "night"], 11),
  },
  {
    id: "hydrationPreWorkout",
    category: "timing",
    actionKey: "sipSteadily",
    sourceLabel: "ACSM / ISSN Pre-Exercise Fluid",
    sourceYear: "2023",
    include: (ctx) =>
      ctx.sport.hasTrainingToday && !ctx.clinical.heartFailure && !ctx.isRamadan,
    isTimeSensitive: true,
    why: () => w("heatOrHydration"),
    score: (ctx) =>
      (ctx.sport.hasTrainingToday ? 71 : 30) +
      phaseBoost(ctx.phase, ["morning", "midday"], 8),
  },
  {
    id: "electrolyteHotDay",
    category: "timing",
    actionKey: "addElectrolytes",
    sourceLabel: "ACSM Exercise Hydration Stand",
    sourceYear: "2023",
    include: (ctx, m) =>
      m.sweatVal >= 35 &&
      !ctx.clinical.heartFailure &&
      !ctx.clinical.kidneyCaution &&
      !ctx.clinical.hypertension &&
      !ctx.isRamadan,
    params: (_ctx, m) => ({ sweatMin: m.sweatVal }),
    why: (_ctx, m) => w("sweatHighToday", { sweatMin: m.sweatVal }),
    score: (_ctx, m) => (m.sweatVal >= 60 ? 86 : 74),
  },
  {
    id: "gallbladderSmallFat",
    category: "timing",
    actionKey: "regularMeals",
    sourceLabel: "Clinical Biliary Nutrition Guidance",
    sourceYear: "2023",
    include: (ctx) => ctx.clinical.gallbladderCare,
    why: () => w("gallbladderCare"),
    score: () => 89,
  },
  {
    id: "thyroidMedGap",
    category: "timing",
    actionKey: "waitTwoHours",
    sourceLabel: "Endocrine Society Levothyroxine Guide",
    sourceYear: "2023",
    include: (ctx) => ctx.clinical.thyroid,
    why: () => w("thyroidCare"),
    score: () => 90,
  },
  {
    id: "spaceFattyMealSleep",
    category: "timing",
    actionKey: "finishThreeHoursEarly",
    sourceLabel: "ACG GERD & Sleep Studies",
    sourceYear: "2022",
    include: (ctx) => !ctx.isRamadan,
    why: (ctx) =>
      ctx.clinical.giRefluxOrIbs
        ? w("refluxCare")
        : ctx.phase === "evening" || ctx.phase === "night"
          ? w("nightPhase")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.clinical.giRefluxOrIbs ? 85 : 53) +
      phaseBoost(ctx.phase, ["evening", "night"], 14),
  },
  {
    id: "spacingForFocus",
    category: "timing",
    actionKey: "regularMeals",
    sourceLabel: "ISSN Protein-Pacing Guidance",
    sourceYear: "2018",
    include: (ctx) => !ctx.isRamadan,
    why: (ctx) => w("mealsPerDayConfigured", { meals: ctx.mealsPerDay }),
    score: (ctx) => (ctx.mealsPerDay >= 3 && ctx.mealsPerDay <= 5 ? 51 : 40),
  },

  // ── 4. Behavior (28) ───────────────────────────────────────────────────────
  {
    id: "hungerVsThirstCheck",
    category: "behavior",
    actionKey: "pauseAndCheck",
    sourceLabel: "Behavioral Appetite Reviews",
    sourceYear: "2020",
    include: (ctx) => !ctx.clinical.heartFailure && !ctx.isRamadan,
    why: (ctx, m) =>
      m.isLowWater
        ? w("waterLowPct", { waterPct: m.waterPctVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) => (m.isLowWater ? 74 : ctx.isCutting ? 65 : 49),
  },
  {
    id: "hungerScalePause",
    category: "behavior",
    actionKey: "pauseAndCheck",
    sourceLabel: "Mindful-Eating Interventions",
    sourceYear: "2021",
    why: (ctx) =>
      ctx.hasHighStress ? w("stressDay") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.hasHighStress ? 75 : ctx.isCutting ? 64 : 47),
  },
  {
    id: "stopAtEightyPct",
    category: "behavior",
    actionKey: "stopAt80",
    sourceLabel: "Satiety-Delay Research",
    sourceYear: "2019",
    why: (ctx) =>
      ctx.isCutting
        ? w("cutGoal")
        : ctx.clinical.glp1Medication
          ? w("glp1Care")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.glp1Medication ? 81 : ctx.isCutting ? 70 : 48,
  },
  {
    id: "plateTemplateHalfVeg",
    category: "behavior",
    actionKey: "plateMethod",
    sourceLabel: "Harvard Healthy Eating Plate",
    sourceYear: "2024",
    why: (ctx) =>
      isLowScore(ctx.ai.macroAlignment)
        ? w("coachLowMacros", { score: round1(ctx.ai.macroAlignment ?? 0) })
        : ctx.ai.lowProduceHistory
          ? w("lowProduceHistory")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      isLowScore(ctx.ai.macroAlignment) ? 80 : ctx.ai.lowProduceHistory ? 72 : 57,
  },
  {
    id: "smallerPlateCue",
    category: "behavior",
    actionKey: "stopAt80",
    sourceLabel: "Food-Environment Meta-Analyses",
    sourceYear: "2019",
    include: (ctx) => !ctx.isBulking,
    why: (ctx) => (ctx.isCutting ? w("cutGoal") : defaultWhyForContext(ctx)),
    score: (ctx) => (ctx.isCutting ? 67 : 44),
  },
  {
    id: "shopGroceryPerimeter",
    category: "behavior",
    actionKey: "shopPerimeter",
    sourceLabel: "WHO & AHA Shopping Guidance",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.ai.upfCount > 0
        ? w("upfLoggedToday", { count: ctx.ai.upfCount })
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.upfCount > 0 ? 70 : ctx.isWeekend ? 65 : 46),
  },
  {
    id: "labelTopThree",
    category: "behavior",
    actionKey: "checkLabel",
    sourceLabel: "WHO / AHA Nutrition Literacy",
    sourceYear: "2024",
    why: (ctx, m) =>
      ctx.ai.upfCount > 0
        ? w("upfLoggedToday", { count: ctx.ai.upfCount })
        : m.isHighSugar || m.isHighSodium
          ? w("sugarHighToday", { sugarPct: m.sugarVal })
          : defaultWhyForContext(ctx),
    score: (ctx, m) => (ctx.ai.upfCount > 0 || m.isHighSugar ? 73 : 48),
  },
  {
    id: "visibleFruitBowl",
    category: "behavior",
    actionKey: "addOnePlant",
    sourceLabel: "Choice-Architecture Trials",
    sourceYear: "2019",
    why: (ctx) =>
      ctx.ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.lowProduceHistory ? 66 : 45),
  },
  {
    id: "restaurantOrderFirst",
    category: "behavior",
    actionKey: "orderSmart",
    sourceLabel: "AHA Dining-Out Tips",
    sourceYear: "2024",
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) => (ctx.isWeekend ? 66 : m.isHighSodium ? 69 : 46),
  },
  {
    id: "cravingTenMinSurf",
    category: "behavior",
    actionKey: "pauseAndCheck",
    sourceLabel: "Behavioral Urge-Surfing Studies",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.lutealPhase
        ? w("lutealPhase")
        : ctx.hasPoorSleep
          ? w("poorSleepDay")
          : ctx.hasHighStress
            ? w("stressDay")
            : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.lutealPhase || ctx.hasPoorSleep ? 74 : ctx.isCutting ? 63 : 45,
  },
  {
    id: "chewThoroughly",
    category: "behavior",
    actionKey: "twentyMinMeal",
    sourceLabel: "Clinical Chewing & Satiety Trials",
    sourceYear: "2018",
    why: (ctx) =>
      ctx.clinical.glp1Medication ? w("glp1Care") : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.glp1Medication ? 77 : ctx.giSymptoms ? 68 : 47,
  },
  {
    id: "kitchenCloseCue",
    category: "behavior",
    actionKey: "herbalTeaNight",
    sourceLabel: "Implementation-Intention Research",
    sourceYear: "2020",
    include: (ctx) => !ctx.isRamadan && !ctx.isNightShift && !ctx.isBulking,
    why: (ctx) =>
      ctx.phase === "evening" || ctx.phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.isCutting ? 61 : 45) + phaseBoost(ctx.phase, ["evening", "night"], 15),
  },
  {
    id: "eatSeatedAtTable",
    category: "behavior",
    actionKey: "putScreensAway",
    sourceLabel: "Eating-Context Studies",
    sourceYear: "2018",
    why: (ctx) =>
      ctx.isPhysicalWork ? w("physicalWork") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.hasHighStress ? 66 : 46),
  },
  {
    id: "snackPairingRule",
    category: "behavior",
    actionKey: "midAfternoonPair",
    sourceLabel: "Combined Macronutrient Trials",
    sourceYear: "2021",
    why: (ctx) =>
      ctx.clinical.pcos
        ? w("pcosCare")
        : ctx.clinical.diabetesOrInsulinResistance
          ? w("glycemicProfile")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.pcos || ctx.clinical.diabetesOrInsulinResistance
        ? 78
        : isLowScore(ctx.ai.macroAlignment)
          ? 68
          : 50,
  },
  {
    id: "logRightAfterMeal",
    category: "behavior",
    actionKey: "logRightAway",
    sourceLabel: "Self-Monitoring Behavior Trials",
    sourceYear: "2019",
    why: (ctx) =>
      ctx.foods.totalItems === 0 ? w("noMealsYet") : w("consistentLogging"),
    score: (ctx) => (ctx.foods.totalItems === 0 ? 74 : 46),
  },
  {
    id: "singleIngredientSwap",
    category: "behavior",
    actionKey: "swapProcessed",
    sourceLabel: "AHA Healthy Eating Guidance",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.ai.upfCount > 0
        ? w("upfLoggedToday", { count: ctx.ai.upfCount })
        : isLowScore(ctx.ai.foodQuality)
          ? w("coachLowFoodQuality", { score: round1(ctx.ai.foodQuality ?? 0) })
          : defaultWhyForContext(ctx),
    score: (ctx) => (isLowScore(ctx.ai.foodQuality) ? 76 : 51),
  },
  {
    id: "mindfulFirstThreeBites",
    category: "behavior",
    actionKey: "twentyMinMeal",
    sourceLabel: "Sensory-Specific Satiety Research",
    sourceYear: "2017",
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isCutting ? 57 : 42),
  },
  {
    id: "packTravelSnackKit",
    category: "behavior",
    actionKey: "packBackup",
    sourceLabel: "Environmental-Planning Studies",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.isPhysicalWork ? w("physicalWork") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isPhysicalWork ? 66 : 46),
  },
  {
    id: "socialEventBuffer",
    category: "behavior",
    actionKey: "midAfternoonPair",
    sourceLabel: "Restraint-Disinhibition Studies",
    sourceYear: "2018",
    include: (ctx) => !ctx.isRamadan,
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isWeekend ? 68 : 42),
  },
  {
    id: "selfCompassionReset",
    category: "behavior",
    actionKey: "pauseAndCheck",
    sourceLabel: "Psychological Weight-Management",
    sourceYear: "2021",
    why: (ctx, m) =>
      ctx.sport.adherenceStatus === "missed"
        ? w("missedWorkout")
        : ctx.ai.overall !== null && ctx.ai.overall < 5
          ? w("coachLowFoodQuality", { score: m.aiScoreVal })
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.sport.adherenceStatus === "missed" ||
      (ctx.ai.overall !== null && ctx.ai.overall < 5)
        ? 79
        : 44,
  },
  {
    id: "celebrateHabitStreak",
    category: "behavior",
    actionKey: "celebrateWin",
    sourceLabel: "Habit-Formation Science",
    sourceYear: "2020",
    include: (ctx) => ctx.ai.overall !== null && ctx.ai.overall >= 8,
    params: (_ctx, m) => ({ aiScore: m.aiScoreVal }),
    why: (_ctx, m) => w("coachHighScore", { score: m.aiScoreVal }),
    score: () => 82,
  },
  {
    id: "coachFocusWeakest",
    category: "behavior",
    actionKey: "reviewCoach",
    sourceLabel: "Goal-Setting & Adherence Research",
    sourceYear: "2019",
    include: (ctx, m) =>
      ctx.ai.overall !== null && ctx.ai.overall < 7.2 && m.weakestCoach !== null,
    params: (_ctx, m) => ({ aiScore: m.aiScoreVal }),
    why: (_ctx, m) => {
      const weakest = m.weakestCoach;
      if (weakest?.key === "foodQuality") {
        return w("coachLowFoodQuality", { score: round1(weakest.score) });
      }
      if (weakest?.key === "macros") {
        return w("coachLowMacros", { score: round1(weakest.score) });
      }
      if (weakest?.key === "hydration") {
        return w("coachLowHydration", { score: round1(weakest.score) });
      }
      if (weakest?.key === "micros") {
        return w("coachLowMicros", { score: round1(weakest.score) });
      }
      return w("coachLowTiming", { score: round1(weakest?.score ?? 5) });
    },
    score: () => 80,
  },
  {
    id: "stressEatPause",
    category: "behavior",
    actionKey: "breathBeforeMeal",
    sourceLabel: "Autonomic Breathing Studies",
    sourceYear: "2021",
    include: (ctx) => ctx.hasHighStress || ctx.clinical.giRefluxOrIbs,
    why: () => w("stressDay"),
    score: (ctx) => (ctx.hasHighStress ? 83 : 42),
  },
  {
    id: "reduceDistractionDesk",
    category: "behavior",
    actionKey: "putScreensAway",
    sourceLabel: "Occupational & Attentive-Eating",
    sourceYear: "2019",
    include: (ctx) => ctx.isDeskWork,
    why: () => w("deskWork"),
    score: (ctx) =>
      (ctx.isDeskWork ? 68 : 42) + phaseBoost(ctx.phase, ["midday"], 10),
  },
  {
    id: "swapSaltForCitrus",
    category: "behavior",
    actionKey: "seasonWithHerbs",
    sourceLabel: "WHO & AHA Culinary Guidance",
    sourceYear: "2023",
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : ctx.clinical.hypertension
          ? w("hypertensionCare")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSodium ? 78 : ctx.clinical.hypertension ? 74 : 49,
  },
  {
    id: "drinkZeroSugarHabit",
    category: "behavior",
    actionKey: "cutLiquidSugar",
    sourceLabel: "Habit-Loop Beverage Literature",
    sourceYear: "2020",
    why: (ctx) => (ctx.isDeskWork ? w("deskWork") : defaultWhyForContext(ctx)),
    score: (ctx) =>
      ctx.foods.hasJuiceOrSugaryDrink ? 77 : ctx.isDeskWork ? 60 : 45,
  },
  {
    id: "addOneExtraVeg",
    category: "behavior",
    actionKey: "addOneVeggie",
    sourceLabel: "WHO Fruit & Vegetable Floor (≥400g)",
    sourceYear: "2024",
    why: (ctx, m) =>
      ctx.ai.lowProduceHistory
        ? w("lowProduceHistory")
        : m.isHighFiberGap
          ? w("fiberLowToday", { fiberG: m.fiberVal })
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      ctx.ai.lowProduceHistory ? 78 : m.isHighFiberGap ? 72 : 53,
  },
  {
    id: "planFirstMealTonight",
    category: "behavior",
    actionKey: "planTomorrow",
    sourceLabel: "Implementation-Intention Research",
    sourceYear: "2020",
    isTimeSensitive: (ctx) => ctx.phase === "evening" || ctx.phase === "night",
    why: (ctx) =>
      ctx.phase === "evening" || ctx.phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    score: (ctx) => 48 + phaseBoost(ctx.phase, ["evening", "night"], 19),
  },
];
