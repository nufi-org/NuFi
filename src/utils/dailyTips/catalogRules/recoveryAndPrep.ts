import { defaultWhyForContext, w, type TipRuleSpec } from "../catalogTypes";
import { phaseBoost } from "../primitivesAndSeeds";

export const RECOVERY_AND_PREP_RULES: readonly TipRuleSpec[] = [
  // ── 5. Recovery (26) ───────────────────────────────────────────────────────
  {
    id: "morningSunlight",
    category: "recovery",
    actionKey: "morningLight",
    sourceLabel: "Sleep Foundation Circadian Guide",
    sourceYear: "2024",
    include: (ctx) => !ctx.isNightShift,
    isTimeSensitive: (ctx) => ctx.phase === "morning",
    why: (ctx) =>
      ctx.poorWakeFeeling
        ? w("poorWakeFeeling")
        : ctx.hasPoorSleep
          ? w("poorSleepDay")
          : w("morningPhase"),
    score: (ctx) =>
      (ctx.hasPoorSleep || ctx.poorWakeFeeling ? 76 : 52) +
      phaseBoost(ctx.phase, ["morning"], 18),
  },
  {
    id: "digitalSunset",
    category: "recovery",
    actionKey: "dimScreens",
    sourceLabel: "Sleep Foundation",
    sourceYear: "2024",
    isTimeSensitive: (ctx) => ctx.phase === "evening" || ctx.phase === "night",
    why: (ctx) =>
      ctx.hasPoorSleep
        ? w("poorSleepDay")
        : ctx.phase === "evening" || ctx.phase === "night"
          ? w("nightPhase")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.hasPoorSleep ? 77 : 49) +
      phaseBoost(ctx.phase, ["evening", "night"], 18),
  },
  {
    id: "consistentWakeTime",
    category: "recovery",
    actionKey: "consistentWake",
    sourceLabel: "CDC & Sleep Foundation",
    sourceYear: "2024",
    include: (ctx) => !ctx.isNightShift,
    why: (ctx) =>
      ctx.hasPoorSleep ? w("poorSleepDay") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isWeekend || ctx.hasPoorSleep ? 71 : 47),
  },
  {
    id: "sleepDebtAppetite",
    category: "recovery",
    actionKey: "anchorBreakfast",
    sourceLabel: "Controlled Sleep-Restriction Trials",
    sourceYear: "2022",
    include: (ctx) => ctx.hasPoorSleep,
    params: (_ctx, m) => ({ sleepHours: m.sleepVal }),
    why: (_ctx, m) => w("sleepHoursLow", { sleepHours: m.sleepVal }),
    score: (ctx) => (ctx.hasPoorSleep ? 88 : 25),
  },
  {
    id: "powerNapShort",
    category: "recovery",
    actionKey: "shortNap",
    sourceLabel: "Sleep Foundation",
    sourceYear: "2024",
    include: (ctx) => (ctx.hasPoorSleep || ctx.lowEnergy) && !ctx.isPastDay,
    isTimeSensitive: true,
    why: (ctx) => (ctx.lowEnergy ? w("lowEnergyDay") : w("poorSleepDay")),
    score: (ctx) =>
      (ctx.hasPoorSleep || ctx.lowEnergy ? 69 : 40) +
      phaseBoost(ctx.phase, ["midday", "afternoon"], 12),
  },
  {
    id: "rehydrate125PostSweat",
    category: "recovery",
    actionKey: "rehydrate125",
    sourceLabel: "ACSM / ISSN Recovery Guidelines",
    sourceYear: "2023",
    include: (ctx, m) =>
      m.sweatVal >= 35 && !ctx.clinical.heartFailure && !ctx.isRamadan,
    params: (_ctx, m) => ({ sweatMin: m.sweatVal }),
    why: (_ctx, m) => w("sweatHighToday", { sweatMin: m.sweatVal }),
    score: (_ctx, m) => (m.sweatVal >= 60 ? 85 : 74),
  },
  {
    id: "omega3Soreness",
    category: "recovery",
    actionKey: "eatTwoFish",
    sourceLabel: "ISSN Omega-3 Recovery Update",
    sourceYear: "2025",
    why: (ctx) =>
      ctx.sport.setsCount >= 14
        ? w("highVolumeSets", { sets: ctx.sport.setsCount })
        : ctx.ai.noFishHistory
          ? w("noFishHistory")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.sport.hasTrainingToday && ctx.ai.noFishHistory
        ? 78
        : ctx.sport.hasTrainingToday
          ? 64
          : 44,
  },
  {
    id: "avoidMegaAntioxAroundTrain",
    category: "recovery",
    actionKey: "avoidHighAntiox",
    sourceLabel: "ISSN Exercise Adaptation Guidance",
    sourceYear: "2023",
    include: (ctx) => ctx.takesSupplements && ctx.sport.hasTrainingToday,
    why: () => w("takesSupplementsGeneral"),
    score: (ctx) => (ctx.sport.hasTrainingToday && ctx.takesSupplements ? 73 : 42),
  },
  {
    id: "alcoholSleepWarning",
    category: "recovery",
    actionKey: "sipSteadily",
    sourceLabel: "Sleep Medicine REM Reviews",
    sourceYear: "2023",
    include: (ctx) => ctx.foods.alcoholG >= 5,
    why: () => w("alcoholLoggedToday"),
    score: () => 92,
  },
  {
    id: "tartCherryPolyphenols",
    category: "recovery",
    actionKey: "addOnePlant",
    sourceLabel: "Sports Nutrition Polyphenol Trials",
    sourceYear: "2021",
    include: (ctx) =>
      ctx.sport.hasTrainingToday &&
      (ctx.sport.exertionTier === "high" || ctx.sport.setsCount >= 14),
    why: (ctx, m) =>
      ctx.sport.setsCount >= 16
        ? w("highVolumeSets", { sets: ctx.sport.setsCount })
        : w("longSession", { minutes: m.workoutMinVal }),
    score: (ctx) => (ctx.sport.exertionTier === "high" ? 71 : 48),
  },
  {
    id: "magnesiumDinnerFoods",
    category: "recovery",
    actionKey: "eveningWindDown",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.hasPoorSleep
        ? w("poorSleepDay")
        : ctx.phase === "evening"
          ? w("nightPhase")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.hasPoorSleep ? 73 : 48) + phaseBoost(ctx.phase, ["evening"], 10),
  },
  {
    id: "eveningHerbalTea",
    category: "recovery",
    actionKey: "herbalTeaNight",
    sourceLabel: "Sleep Foundation",
    sourceYear: "2024",
    isTimeSensitive: (ctx) => ctx.phase === "evening" || ctx.phase === "night",
    why: (ctx, m) =>
      m.isHighCaffeine
        ? w("caffeineHighToday", { caffeineMg: m.caffeineVal })
        : ctx.phase === "evening" || ctx.phase === "night"
          ? w("nightPhase")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      (m.isHighCaffeine ? 82 : 46) +
      phaseBoost(ctx.phase, ["evening", "night"], 15),
  },
  {
    id: "coolDarkBedroom",
    category: "recovery",
    actionKey: "coolBedroom",
    sourceLabel: "CDC & Sleep Foundation",
    sourceYear: "2024",
    isTimeSensitive: (ctx) => ctx.phase === "night",
    why: (ctx) =>
      ctx.hasPoorSleep ? w("poorSleepDay") : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.hasPoorSleep ? 72 : 44) + phaseBoost(ctx.phase, ["night"], 16),
  },
  {
    id: "activeRecoveryWalk",
    category: "recovery",
    actionKey: "walkTenMinutes",
    sourceLabel: "WHO Physical-Activity Guidelines",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.sport.steps < 5000
        ? w("stepsLowToday", { steps: ctx.sport.steps })
        : w("restDay"),
    score: (ctx) =>
      !ctx.sport.hasTrainingToday && ctx.sport.steps < 5500
        ? 73
        : !ctx.sport.hasTrainingToday
          ? 58
          : 35,
  },
  {
    id: "hourlyMoveBreak",
    category: "recovery",
    actionKey: "standAndStretch",
    sourceLabel: "WHO Sedentary-Behavior Guidelines",
    sourceYear: "2020",
    include: (ctx) => ctx.isDeskWork || ctx.sport.steps < 6000,
    why: (ctx) =>
      ctx.isDeskWork
        ? w("deskWork")
        : w("stepsLowToday", { steps: ctx.sport.steps }),
    score: (ctx) => (ctx.isDeskWork ? 74 : ctx.sport.steps < 5000 ? 67 : 44),
  },
  {
    id: "menstrualIronComfort",
    category: "recovery",
    actionKey: "gentleFoods",
    sourceLabel: "WHO & NIH ODS",
    sourceYear: "2024",
    include: (ctx) => ctx.menstrualPhase,
    why: () => w("menstrualPhase"),
    score: () => 90,
  },
  {
    id: "lutealAppetiteSupport",
    category: "recovery",
    actionKey: "aim25gFiber",
    sourceLabel: "Cycle Physiology Reviews",
    sourceYear: "2022",
    include: (ctx) => ctx.lutealPhase,
    why: () => w("lutealPhase"),
    score: () => 86,
  },
  {
    id: "lowEnergyDiagnostic",
    category: "recovery",
    actionKey: "checkPeeColor",
    sourceLabel: "Clinical Fatigue Evaluation Guide",
    sourceYear: "2023",
    include: (ctx) => ctx.lowEnergy || ctx.poorWakeFeeling,
    params: (_ctx, m) => ({ waterPct: m.waterPctVal }),
    why: () => w("lowEnergyDay"),
    score: () => 84,
  },
  {
    id: "headacheHydrationCheck",
    category: "recovery",
    actionKey: "sipSteadily",
    sourceLabel: "Clinical Headache Prevention Guide",
    sourceYear: "2023",
    include: (ctx) => ctx.headache || ctx.clinical.migraine,
    why: (ctx) => (ctx.headache ? w("headacheDay") : w("migraineCare")),
    score: (ctx) => (ctx.headache ? 88 : 79),
  },
  {
    id: "giGentleRecovery",
    category: "recovery",
    actionKey: "gentleFoods",
    sourceLabel: "Clinical Gastroenterology Guidance",
    sourceYear: "2023",
    include: (ctx) => ctx.giSymptoms || ctx.clinical.giRefluxOrIbs,
    why: (ctx) => (ctx.giSymptoms ? w("giSymptomDay") : w("giComfort")),
    score: (ctx) => (ctx.giSymptoms ? 90 : 72),
  },
  {
    id: "lateHardExerciseBuffer",
    category: "recovery",
    actionKey: "eveningWindDown",
    sourceLabel: "Sleep & Exercise Timing Studies",
    sourceYear: "2022",
    include: (ctx) =>
      ctx.hasEveningWorkout && ctx.sport.hasTrainingToday && !ctx.isPastDay,
    isTimeSensitive: true,
    why: () => w("nightPhase"),
    score: () => 76,
  },
  {
    id: "urineHydrationCue",
    category: "recovery",
    actionKey: "checkPeeColor",
    sourceLabel: "ACSM Athletic Hydration Stand",
    sourceYear: "2023",
    include: (ctx) => !ctx.clinical.heartFailure,
    why: (ctx, m) =>
      m.isLowWater
        ? w("waterLowPct", { waterPct: m.waterPctVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) => (m.isLowWater ? 71 : ctx.sport.hasTrainingToday ? 58 : 45),
  },
  {
    id: "cutSleepMuscleShield",
    category: "recovery",
    actionKey: "coolBedroom",
    sourceLabel: "Nedeltcheva et al., Ann Intern Med",
    sourceYear: "2010",
    include: (ctx) => ctx.isCutting,
    why: (ctx) => (ctx.hasPoorSleep ? w("poorSleepDay") : w("fastCutPace")),
    score: (ctx) =>
      ctx.isCutting && ctx.hasPoorSleep ? 87 : ctx.fastCutPace ? 75 : 58,
  },
  {
    id: "nightSmallSipsOnly",
    category: "recovery",
    actionKey: "coolBedroom",
    sourceLabel: "Sleep-Hygiene Fluid Guidance",
    sourceYear: "2023",
    include: (ctx) =>
      ctx.phase === "night" && !ctx.isRamadan && !ctx.isPastDay,
    isTimeSensitive: true,
    why: () => w("nightPhase"),
    score: () => 66,
  },
  {
    id: "goutHydrationPurine",
    category: "recovery",
    actionKey: "sipSteadily",
    sourceLabel: "ACR Gout Dietary Guidelines",
    sourceYear: "2023",
    include: (ctx) => ctx.clinical.gout,
    why: () => w("goutCare"),
    score: () => 90,
  },
  {
    id: "kidneyProteinCaution",
    category: "recovery",
    actionKey: "checkLabel",
    sourceLabel: "KDIGO Nephrology Nutrition Guide",
    sourceYear: "2024",
    include: (ctx) => ctx.clinical.kidneyCaution,
    why: () => w("kidneyCare"),
    score: () => 92,
  },

  // ── 6. Prep (26) ───────────────────────────────────────────────────────────
  {
    id: "batchCookLeanProtein",
    category: "prep",
    actionKey: "prepAhead",
    sourceLabel: "Meal-Prep Cohort Studies",
    sourceYear: "2020",
    why: (ctx, m) =>
      ctx.foods.proteinGapG >= 25
        ? w("proteinGapToday", { proteinGapG: m.proteinGapVal })
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.isWeekend ? 74 : ctx.foods.proteinGapG >= 25 ? 69 : 48,
  },
  {
    id: "preWashCutVeggies",
    category: "prep",
    actionKey: "addOneVeggie",
    sourceLabel: "Behavioral Produce-Prep Studies",
    sourceYear: "2019",
    why: (ctx) =>
      ctx.ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.lowProduceHistory ? 71 : 47),
  },
  {
    id: "freezeBerrySpinach",
    category: "prep",
    actionKey: "useFrozenProduce",
    sourceLabel: "Nutrient-Retention Frozen Studies",
    sourceYear: "2017",
    why: (ctx) =>
      ctx.ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.lowProduceHistory ? 67 : 45),
  },
  {
    id: "overnightOatsPrep",
    category: "prep",
    actionKey: "prepAhead",
    sourceLabel: "Advance Breakfast Prep Studies",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.phase === "evening" || ctx.phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      (m.isHighFiberGap ? 64 : 46) +
      phaseBoost(ctx.phase, ["evening", "night"], 12),
  },
  {
    id: "marinateBeforeGrill",
    category: "prep",
    actionKey: "marinateFirst",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2023",
    include: (ctx) => !ctx.isPlantBased,
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (!ctx.isPlantBased ? 56 : 30),
  },
  {
    id: "moistHeatAges",
    category: "prep",
    actionKey: "useMoistHeat",
    sourceLabel: "Dietary AGEs & Cooking Guidance",
    sourceYear: "2021",
    why: (ctx) =>
      ctx.clinical.diabetesOrInsulinResistance
        ? w("glycemicProfile")
        : ctx.clinical.fattyLiver
          ? w("highFattyLiver")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.fattyLiver
        ? 74
        : 49,
  },
  {
    id: "preFillDeskBottle",
    category: "prep",
    actionKey: "sipSteadily",
    sourceLabel: "Cue-Based Hydration Studies",
    sourceYear: "2021",
    include: (ctx, m) =>
      !ctx.clinical.heartFailure && !ctx.isRamadan && m.waterGapVal >= 250,
    params: (_ctx, m) => ({ waterGapMl: m.waterGapVal }),
    why: (_ctx, m) => w("waterGapLarge", { waterGapMl: m.waterGapVal }),
    score: (_ctx, m) =>
      m.isLowWater && m.waterGapVal >= 1000 ? 85 : m.isLowWater ? 79 : 51,
  },
  {
    id: "measureCookingOil",
    category: "prep",
    actionKey: "measureOil",
    sourceLabel: "Energy-Density Nutrition Research",
    sourceYear: "2019",
    include: (ctx) => !ctx.isBulking,
    why: (ctx) => (ctx.isCutting ? w("cutGoal") : defaultWhyForContext(ctx)),
    score: (ctx) => (ctx.isCutting ? 68 : 44),
  },
  {
    id: "storeOliveOilDark",
    category: "prep",
    actionKey: "storeDarkCool",
    sourceLabel: "Food-Chemistry Stability Studies",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.hasOliveOilPref ? w("heartHealthProfile") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.hasOliveOilPref ? 60 : 41),
  },
  {
    id: "washBerriesDry",
    category: "prep",
    actionKey: "washBerriesDry",
    sourceLabel: "USDA Produce Food-Safety Guide",
    sourceYear: "2023",
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasBerriesOrFruit ? 57 : 40),
  },
  {
    id: "planTwoFishNights",
    category: "prep",
    actionKey: "eatTwoFish",
    sourceLabel: "AHA Weekly Fish Guidance",
    sourceYear: "2023",
    include: (ctx) => !ctx.isPlantBased,
    why: () => w("noFishHistory"),
    score: (ctx) => (ctx.ai.noFishHistory && !ctx.isPlantBased ? 77 : 44),
  },
  {
    id: "extraLentilsSalad",
    category: "prep",
    actionKey: "aim25gFiber",
    sourceLabel: "WHO Fiber & Pulse Prep",
    sourceYear: "2024",
    why: (ctx, m) =>
      m.isHighFiberGap
        ? w("fiberLowToday", { fiberG: m.fiberVal })
        : ctx.isPlantBased
          ? w("plantBasedCooking")
          : defaultWhyForContext(ctx),
    score: (ctx, m) => (ctx.isPlantBased || m.isHighFiberGap ? 69 : 46),
  },
  {
    id: "portionSnacksBags",
    category: "prep",
    actionKey: "useUnsaltedNuts",
    sourceLabel: "Portion-Control Trials",
    sourceYear: "2018",
    include: (ctx) => !ctx.isBulking,
    why: (ctx) => (ctx.isCutting ? w("cutGoal") : defaultWhyForContext(ctx)),
    score: (ctx) => (ctx.isCutting ? 64 : 43),
  },
  {
    id: "lemonAfterCooking",
    category: "prep",
    actionKey: "addLemonJuice",
    sourceLabel: "Culinary Vitamin C Retention",
    sourceYear: "2020",
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSodium || ctx.foods.hasIronFoodOrSupplement ? 67 : 49,
  },
  {
    id: "herbsUprightWater",
    category: "prep",
    actionKey: "seasonWithHerbs",
    sourceLabel: "Culinary Herb Preservation",
    sourceYear: "2021",
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.lowDiversityHistory ? 56 : 41),
  },
  {
    id: "steamCruciferousShort",
    category: "prep",
    actionKey: "steamLightly",
    sourceLabel: "Food-Science Vitamin Retention",
    sourceYear: "2018",
    why: (ctx) =>
      ctx.foods.hasCruciferous
        ? w("cruciferousLogged")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasCruciferous ? 74 : 45),
  },
  {
    id: "dryRoastNutsGentle",
    category: "prep",
    actionKey: "useUnsaltedNuts",
    sourceLabel: "AHA & Harvard Nutrition Source",
    sourceYear: "2023",
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasNutsOrSeeds ? 60 : 44),
  },
  {
    id: "deskEmergencyDrawer",
    category: "prep",
    actionKey: "packBackup",
    sourceLabel: "Workplace Choice Architecture",
    sourceYear: "2020",
    why: () => w("deskWork"),
    score: (ctx) => (ctx.isDeskWork ? 65 : 42),
  },
  {
    id: "packPostWorkoutBottle",
    category: "prep",
    actionKey: "packBackup",
    sourceLabel: "Exercise Preparation Studies",
    sourceYear: "2020",
    include: (ctx) => ctx.sport.hasTrainingToday && !ctx.clinical.heartFailure,
    why: (ctx) =>
      ctx.sport.hasTrainingToday
        ? w("resistanceTrainingDay")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.sport.hasTrainingToday && !ctx.clinical.heartFailure ? 64 : 38,
  },
  {
    id: "keepFrozenEdamame",
    category: "prep",
    actionKey: "useFrozenProduce",
    sourceLabel: "Soy Protein & Folate Reviews",
    sourceYear: "2021",
    why: (ctx) =>
      ctx.isPlantBased ? w("plantBasedCooking") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isPlantBased ? 71 : 45),
  },
  {
    id: "makeJarDressing",
    category: "prep",
    actionKey: "useExtraVirgin",
    sourceLabel: "WHO / AHA Dressing Swaps",
    sourceYear: "2023",
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSodium || ctx.clinical.hypertension ? 66 : 47,
  },
  {
    id: "coolLeftoversSafely",
    category: "prep",
    actionKey: "prepAhead",
    sourceLabel: "WHO / CDC Food-Safety Guide",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.foods.hasRiceOrPotato
        ? w("riceOrPotatoLogged")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasRiceOrPotato ? 63 : 41),
  },
  {
    id: "reheatSteamingHot",
    category: "prep",
    actionKey: "chillAndReheat",
    sourceLabel: "CDC · Sonia et al. (RS3)",
    sourceYear: "2015 / 2024",
    why: (ctx) =>
      ctx.foods.hasRiceOrPotato
        ? w("riceOrPotatoLogged")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasRiceOrPotato ? 65 : 40),
  },
  {
    id: "keepSpiceRackReady",
    category: "prep",
    actionKey: "seasonWithHerbs",
    sourceLabel: "AHA Sodium-Reduction Advice",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.clinical.hypertension
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.clinical.hypertension ? 68 : 45),
  },
  {
    id: "prepCinnamonOats",
    category: "prep",
    actionKey: "keepSugarLow",
    sourceLabel: "Flavor-Substitution Strategies",
    sourceYear: "2021",
    why: (ctx, m) =>
      m.isHighSugar
        ? w("sugarHighToday", { sugarPct: m.sugarVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSugar ? 68 : ctx.foods.hasOatsOrBarley ? 61 : 43,
  },
  {
    id: "hydrationPairWithCoffee",
    category: "prep",
    actionKey: "sipSteadily",
    sourceLabel: "Habit-Stacking Behavioral Science",
    sourceYear: "2020",
    include: (ctx) =>
      ctx.foods.hasTeaOrCoffee && !ctx.clinical.heartFailure && !ctx.isRamadan,
    why: (ctx) =>
      ctx.foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.hasTeaOrCoffee && !ctx.clinical.heartFailure && !ctx.isRamadan
        ? 73
        : 40,
  },
];
