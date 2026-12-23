import {
  defaultWhyForContext,
  isLowScore,
  w,
  type TipRuleSpec,
} from "../catalogTypes";
import { phaseBoost, round1 } from "../primitivesAndSeeds";

export const BIOAVAILABILITY_AND_FOOD_RULES: readonly TipRuleSpec[] = [
  // ── 1. Bioavailability (24) ────────────────────────────────────────────────
  {
    id: "b12ProteinAcid",
    category: "bioavailability",
    actionKey: "pairWithProtein",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    include: (ctx) =>
      ctx.age >= 50 ||
      ctx.clinical.ppiOrMetforminB12 ||
      ctx.isPlantBased ||
      isLowScore(ctx.ai.micronutrients) ||
      ctx.takesSupplements,
    why: (ctx) =>
      ctx.clinical.ppiOrMetforminB12
        ? w("ppiOrMetformin")
        : isLowScore(ctx.ai.micronutrients)
          ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.ppiOrMetforminB12
        ? 88
        : ctx.age >= 50 || ctx.isPlantBased
          ? 78
          : isLowScore(ctx.ai.micronutrients)
            ? 70
            : 44,
  },
  {
    id: "zincPhytateSoak",
    category: "bioavailability",
    actionKey: "boilAndDrain",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.foods.hasLegumesOrWholeGrains
        ? w("legumesLogged")
        : isLowScore(ctx.ai.micronutrients)
          ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.isPlantBased && ctx.foods.hasLegumesOrWholeGrains
        ? 82
        : ctx.isPlantBased
          ? 72
          : ctx.foods.hasLegumesOrWholeGrains
            ? 64
            : 45,
  },
  {
    id: "folateVitC",
    category: "bioavailability",
    actionKey: "addLemonJuice",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    why: (ctx, m) =>
      m.isPregnantOrPostpartum
        ? w("pregnantOrPostpartum")
        : ctx.foods.hasLeafyGreens
          ? w("generalDaily")
          : isLowScore(ctx.ai.micronutrients)
            ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
            : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isPregnantOrPostpartum ? 89 : ctx.foods.hasLeafyGreens ? 72 : 48,
  },
  {
    id: "vitAKFatPair",
    category: "bioavailability",
    actionKey: "useHealthyFat",
    sourceLabel: "NIH ODS · AJCN Fat-Soluble Trials",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.foods.hasLeafyGreens
        ? w("generalDaily")
        : isLowScore(ctx.ai.micronutrients)
          ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.hasLeafyGreens && !ctx.foods.hasFatInCurrentMeals
        ? 83
        : ctx.foods.hasLeafyGreens
          ? 69
          : ctx.isCutting
            ? 63
            : 49,
  },
  {
    id: "turmericBlackPepper",
    category: "bioavailability",
    actionKey: "addBlackPepper",
    sourceLabel: "Shoba et al., Planta Medica",
    sourceYear: "1998",
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.sport.hasTrainingToday ? 58 : 44),
  },
  {
    id: "magnesiumMineralGap",
    category: "bioavailability",
    actionKey: "waitTwoHours",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    include: (ctx) => ctx.takesSupplements,
    why: (ctx) =>
      ctx.takesSupplements
        ? defaultWhyForContext(ctx)
        : w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 6) }),
    score: (ctx) => (ctx.takesSupplements ? 71 : 50),
  },
  {
    id: "calciumDoseSplit",
    category: "bioavailability",
    actionKey: "splitCalcium",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    include: (ctx, m) =>
      ctx.takesSupplements ||
      ctx.clinical.osteoporosis ||
      ctx.isOlderAdult ||
      ctx.foods.hasDairyOrHighCalcium ||
      m.isPregnantOrPostpartum,
    why: (ctx, m) =>
      ctx.clinical.osteoporosis
        ? w("osteoporosisCare")
        : m.isPregnantOrPostpartum
          ? w("pregnantOrPostpartum")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.osteoporosis
        ? 88
        : ctx.takesSupplements
          ? 72
          : ctx.foods.hasDairyOrHighCalcium
            ? 61
            : 46,
  },
  {
    id: "garlicRestTenMin",
    category: "bioavailability",
    actionKey: "restTenMin",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.foods.hasGarlicOrOnion
        ? w("generalDaily")
        : ctx.clinical.hypertension || ctx.clinical.dyslipidemia
          ? w("hypertensionCare")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.hasGarlicOrOnion
        ? 79
        : ctx.clinical.hypertension || ctx.clinical.dyslipidemia
          ? 67
          : 50,
  },
  {
    id: "greenTeaLemon",
    category: "bioavailability",
    actionKey: "addLemonJuice",
    sourceLabel: "Purdue / Mol Nutr Food Res",
    sourceYear: "2007",
    include: (ctx) => !ctx.clinical.anemiaOrLowIron,
    why: (ctx) =>
      ctx.foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasTeaOrCoffee && !ctx.isRamadan ? 68 : 43),
  },
  {
    id: "omega3WithMeal",
    category: "bioavailability",
    actionKey: "useHealthyFat",
    sourceLabel: "NIH ODS · Clinical PK Trials",
    sourceYear: "2023",
    include: (ctx) => ctx.takesSupplements,
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.takesSupplements && ctx.ai.noFishHistory
        ? 80
        : ctx.takesSupplements
          ? 68
          : 42,
  },
  {
    id: "nonHemeCitrus",
    category: "bioavailability",
    actionKey: "pairWithVitC",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.menstrualPhase
        ? w("menstrualPhase")
        : ctx.isPlantBased
          ? w("plantBasedIron")
          : ctx.foods.hasIronFoodOrSupplement
            ? w("ironFoodLogged")
            : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.menstrualPhase
        ? 85
        : ctx.clinical.anemiaOrLowIron
          ? 84
          : ctx.isPlantBased
            ? 73
            : ctx.foods.hasIronFoodOrSupplement
              ? 69
              : 48,
  },
  {
    id: "hemeBoostsNonHeme",
    category: "bioavailability",
    actionKey: "pairWithProtein",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    include: (ctx) => !ctx.isPlantBased,
    why: (ctx) =>
      ctx.foods.hasLegumesOrWholeGrains
        ? w("legumesLogged")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      !ctx.isPlantBased && ctx.clinical.anemiaOrLowIron
        ? 80
        : !ctx.isPlantBased && ctx.foods.hasLegumesOrWholeGrains
          ? 64
          : 43,
  },
  {
    id: "boilHighOxalateGreens",
    category: "bioavailability",
    actionKey: "boilAndDrain",
    sourceLabel: "J Agric Food Chem · Oxalate Trials",
    sourceYear: "2005",
    include: (ctx) =>
      ctx.clinical.kidneyStones ||
      ctx.clinical.osteoporosis ||
      ctx.foods.hasLeafyGreens,
    why: (ctx) =>
      ctx.clinical.kidneyStones
        ? w("kidneyStonesCare")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.kidneyStones ? 91 : ctx.clinical.osteoporosis ? 68 : 41,
  },
  {
    id: "iodineCruciferousCook",
    category: "bioavailability",
    actionKey: "steamLightly",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    include: (ctx) => ctx.clinical.thyroid,
    why: (ctx) =>
      ctx.clinical.thyroid ? w("thyroidCare") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.clinical.thyroid ? 88 : 40),
  },
  {
    id: "vitCRawSteamed",
    category: "bioavailability",
    actionKey: "steamLightly",
    sourceLabel: "Nutrient Retention Reviews · USDA",
    sourceYear: "2018",
    why: (ctx) =>
      isLowScore(ctx.ai.micronutrients)
        ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.hasCruciferous
        ? 71
        : isLowScore(ctx.ai.micronutrients)
          ? 67
          : 49,
  },
  {
    id: "potassiumSodiumRatio",
    category: "bioavailability",
    actionKey: "addOneVeggie",
    sourceLabel: "WHO & AHA Dietary Guidance",
    sourceYear: "2023",
    // SAFETY: Do not push extra potassium aggressively for kidney disease without lab guidance.
    include: (ctx) => !ctx.clinical.kidneyCaution,
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : ctx.clinical.hypertension
          ? w("hypertensionCare")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      ctx.clinical.kidneyCaution
        ? 20
        : ctx.clinical.hypertension && m.isHighSodium
          ? 90
          : ctx.clinical.hypertension
            ? 82
            : m.isHighSodium
              ? 84
              : 52,
  },
  {
    id: "zincAnimalProtein",
    category: "bioavailability",
    actionKey: "pairWithProtein",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2023",
    include: (ctx) => !ctx.isPlantBased,
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (!ctx.isPlantBased && ctx.foods.hasNutsOrSeeds ? 64 : 43),
  },
  {
    id: "betaCaroteneChop",
    category: "bioavailability",
    actionKey: "useHealthyFat",
    sourceLabel: "J Nutr · Carotenoid Bioavailability",
    sourceYear: "2002",
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.lowProduceHistory ? 62 : 45),
  },
  {
    id: "copperZincBalance",
    category: "bioavailability",
    actionKey: "checkLabel",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2023",
    include: (ctx) => ctx.takesSupplements,
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (ctx.takesSupplements ? 63 : 41),
  },
  {
    id: "ironAvoidBran",
    category: "bioavailability",
    actionKey: "separateMeals",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    include: (ctx) =>
      ctx.clinical.anemiaOrLowIron || ctx.isPlantBased || ctx.menstrualPhase,
    why: (ctx) =>
      ctx.clinical.anemiaOrLowIron
        ? w("ironRiskProfile")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.anemiaOrLowIron ? 81 : ctx.isPlantBased ? 60 : 42,
  },
  {
    id: "calciumVitaminDLink",
    category: "bioavailability",
    actionKey: "morningLight",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.clinical.osteoporosis
        ? w("osteoporosisCare")
        : ctx.clinical.vitaminDLow
          ? w("vitDLowProfile")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.osteoporosis
        ? 86
        : ctx.clinical.vitaminDLow
          ? 78
          : ctx.isOlderAdult
            ? 70
            : 47,
  },
  {
    id: "flaxGrindFresh",
    category: "bioavailability",
    actionKey: "grindFresh",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.clinical.dyslipidemia
        ? w("dyslipidemiaCare")
        : ctx.ai.noFishHistory
          ? w("noFishHistory")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.ai.noFishHistory || ctx.isPlantBased
        ? 73
        : ctx.clinical.dyslipidemia
          ? 72
          : 46,
  },
  {
    id: "chiaSoakGel",
    category: "bioavailability",
    actionKey: "soakAndRinse",
    sourceLabel: "Functional Food & Satiety Reviews",
    sourceYear: "2021",
    why: (ctx, m) =>
      m.isHighFiberGap
        ? w("fiberLowToday", { fiberG: m.fiberVal })
        : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighFiberGap ? 69 : ctx.foods.hasNutsOrSeeds ? 64 : 46,
  },
  {
    id: "warfarinConsistentK",
    category: "bioavailability",
    actionKey: "regularMeals",
    sourceLabel: "NIH ODS · Anticoagulation Guidance",
    sourceYear: "2024",
    include: (ctx) => ctx.clinical.warfarinOrAnticoagulant,
    why: () => w("warfarinCare"),
    score: () => 92,
  },

  // ── 2. Food Science (28) ───────────────────────────────────────────────────
  {
    id: "whoFiberFloor",
    category: "food_science",
    actionKey: "aim25gFiber",
    sourceLabel: "WHO Healthy Diet Fact Sheet",
    sourceYear: "2024",
    params: (_ctx, m) => ({ fiberG: m.fiberVal }),
    why: (ctx, m) =>
      m.isHighFiberGap
        ? w("fiberLowToday", { fiberG: m.fiberVal })
        : isLowScore(ctx.ai.foodQuality)
          ? w("coachLowFoodQuality", { score: round1(ctx.ai.foodQuality ?? 0) })
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighFiberGap ? 88 : isLowScore(ctx.ai.foodQuality) ? 75 : 53,
  },
  {
    id: "viscousFiberLdl",
    category: "food_science",
    actionKey: "swapWholeGrain",
    sourceLabel: "Harvard T.H. Chan · AHA",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.clinical.dyslipidemia
        ? w("dyslipidemiaCare")
        : ctx.foods.hasOatsOrBarley
          ? w("legumesLogged")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.dyslipidemia ? 89 : ctx.foods.hasOatsOrBarley ? 70 : 51,
  },
  {
    id: "wholeOverRefined",
    category: "food_science",
    actionKey: "swapWholeGrain",
    sourceLabel: "WHO · Dietary Guidelines",
    sourceYear: "2024",
    why: (ctx) =>
      isLowScore(ctx.ai.foodQuality)
        ? w("coachLowFoodQuality", { score: round1(ctx.ai.foodQuality ?? 0) })
        : ctx.clinical.diabetesOrInsulinResistance
          ? w("glycemicProfile")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.fattyLiver
        ? 82
        : isLowScore(ctx.ai.foodQuality)
          ? 74
          : 55,
  },
  {
    id: "whoFreeSugarLimit",
    category: "food_science",
    actionKey: "keepSugarLow",
    sourceLabel: "WHO Guideline: Sugars Intake",
    sourceYear: "2015 / 2024",
    include: (ctx, m) =>
      m.isHighSugar ||
      ctx.clinical.fattyLiver ||
      ctx.clinical.diabetesOrInsulinResistance ||
      ctx.foods.totalItems > 0,
    params: (_ctx, m) => ({ sugarPct: m.sugarVal }),
    why: (ctx, m) =>
      m.isHighSugar
        ? w("sugarHighToday", { sugarPct: m.sugarVal })
        : ctx.clinical.fattyLiver
          ? w("highFattyLiver")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSugar
        ? 89
        : ctx.clinical.fattyLiver || ctx.clinical.diabetesOrInsulinResistance
          ? 79
          : 50,
  },
  {
    id: "liquidSugarSwap",
    category: "food_science",
    actionKey: "cutLiquidSugar",
    sourceLabel: "AHA Scientific Advisory",
    sourceYear: "2023",
    why: (ctx, m) =>
      ctx.foods.hasJuiceOrSugaryDrink
        ? w("sugarHighToday", { sugarPct: m.sugarVal })
        : ctx.clinical.fattyLiver
          ? w("highFattyLiver")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      ctx.foods.hasJuiceOrSugaryDrink
        ? 88
        : m.isHighSugar
          ? 78
          : ctx.clinical.fattyLiver
            ? 72
            : 47,
  },
  {
    id: "whoSodiumLimit",
    category: "food_science",
    actionKey: "keepSodiumLow",
    sourceLabel: "WHO Guideline: Sodium Intake",
    sourceYear: "2023",
    include: (ctx, m) =>
      m.isHighSodium ||
      ctx.clinical.hypertension ||
      ctx.clinical.heartFailure ||
      ctx.clinical.kidneyCaution ||
      ctx.clinical.corticosteroids ||
      ctx.foods.totalItems > 0,
    params: (_ctx, m) => ({ sodiumMg: m.sodiumVal }),
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : ctx.clinical.hypertension
          ? w("hypertensionCare")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSodium &&
      (ctx.clinical.hypertension ||
        ctx.clinical.heartFailure ||
        ctx.clinical.kidneyCaution)
        ? 92
        : m.isHighSodium
          ? 85
          : ctx.clinical.hypertension || ctx.clinical.corticosteroids
            ? 77
            : 49,
  },
  {
    id: "satFatSwap",
    category: "food_science",
    actionKey: "useExtraVirgin",
    sourceLabel: "WHO Saturated & Trans Fat Guideline",
    sourceYear: "2023",
    include: (ctx, m) =>
      m.isHighSatFat || ctx.clinical.dyslipidemia || ctx.foods.totalItems > 0,
    params: (_ctx, m) => ({ satFatPct: m.satFatVal }),
    why: (ctx, m) =>
      m.isHighSatFat
        ? w("satFatHighToday", { satFatPct: m.satFatVal })
        : ctx.clinical.dyslipidemia
          ? w("dyslipidemiaCare")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSatFat && ctx.clinical.dyslipidemia
        ? 90
        : m.isHighSatFat
          ? 84
          : ctx.clinical.dyslipidemia
            ? 78
            : 48,
  },
  {
    id: "transFatZero",
    category: "food_science",
    actionKey: "swapTransFat",
    sourceLabel: "WHO REPLACE / Trans Fat Limit",
    sourceYear: "2023",
    include: (ctx) => ctx.foods.transFatG > 0.2,
    why: () => w("transFatLogged"),
    score: (ctx) => (ctx.foods.transFatG > 0.2 ? 91 : 40),
  },
  {
    id: "upfSwapOne",
    category: "food_science",
    actionKey: "swapProcessed",
    sourceLabel: "AHA 2025 Advisory · WHO",
    sourceYear: "2025",
    why: (ctx) =>
      ctx.ai.upfCount > 0
        ? w("upfLoggedToday", { count: ctx.ai.upfCount })
        : isLowScore(ctx.ai.foodQuality)
          ? w("coachLowFoodQuality", { score: round1(ctx.ai.foodQuality ?? 0) })
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.ai.upfCount >= 2
        ? 89
        : ctx.ai.upfCount === 1
          ? 82
          : isLowScore(ctx.ai.foodQuality)
            ? 74
            : 50,
  },
  {
    id: "rinseCannedBeans",
    category: "food_science",
    actionKey: "rinseCanned",
    sourceLabel: "AHA Sodium Reduction Tips",
    sourceYear: "2024",
    why: (ctx, m) =>
      ctx.foods.hasCannedOrSaltyFood || m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : ctx.clinical.hypertension
          ? w("hypertensionCare")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      ctx.foods.hasCannedOrSaltyFood
        ? 79
        : m.isHighSodium || ctx.clinical.hypertension
          ? 70
          : 48,
  },
  {
    id: "legumeGrainCombo",
    category: "food_science",
    actionKey: "pairWithProtein",
    sourceLabel: "Nutritional Biochemistry · WHO",
    sourceYear: "2022",
    why: (ctx) =>
      ctx.isPlantBased ? w("plantBasedCooking") : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.isPlantBased ? 80 : ctx.foods.hasLegumesOrWholeGrains ? 63 : 45,
  },
  {
    id: "fattyFishTwice",
    category: "food_science",
    actionKey: "eatTwoFish",
    sourceLabel: "AHA · ISSN Omega-3 Position",
    sourceYear: "2023 / 2025",
    include: (ctx) => !ctx.isPlantBased,
    why: (ctx) =>
      ctx.ai.noFishHistory
        ? w("noFishHistory")
        : ctx.clinical.dyslipidemia
          ? w("dyslipidemiaCare")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.ai.noFishHistory && !ctx.isPlantBased
        ? 81
        : ctx.clinical.dyslipidemia && !ctx.isPlantBased
          ? 76
          : 48,
  },
  {
    id: "thirtyPlantsWeek",
    category: "food_science",
    actionKey: "addOnePlant",
    sourceLabel: "American Gut Project Cohort",
    sourceYear: "2018",
    why: (ctx) =>
      ctx.ai.lowDiversityHistory
        ? w("lowDiversityHistory")
        : ctx.ai.lowProduceHistory
          ? w("lowProduceHistory")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.ai.lowDiversityHistory ? 81 : ctx.ai.lowProduceHistory ? 74 : 54,
  },
  {
    id: "prebioticAlliums",
    category: "food_science",
    actionKey: "addPrebiotic",
    sourceLabel: "Sleep Foundation · Gut Reviews",
    sourceYear: "2024",
    include: (ctx) => !ctx.giSymptoms,
    why: (ctx) =>
      ctx.clinical.giRefluxOrIbs ? w("giComfort") : defaultWhyForContext(ctx),
    score: (ctx, m) => (ctx.hasPoorSleep ? 65 : m.isHighFiberGap ? 68 : 49),
  },
  {
    id: "vinegarCarbMeal",
    category: "food_science",
    actionKey: "addLemonJuice",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2023",
    include: (ctx) => !ctx.clinical.giRefluxOrIbs,
    why: (ctx) =>
      ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.pcos
        ? w("glycemicProfile")
        : ctx.foods.hasHeavyCarbMeal
          ? w("carbMealLogged")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.diabetesOrInsulinResistance && !ctx.clinical.giRefluxOrIbs
        ? 78
        : ctx.foods.hasHeavyCarbMeal && !ctx.clinical.giRefluxOrIbs
          ? 69
          : 46,
  },
  {
    id: "extraVirginPolyphenols",
    category: "food_science",
    actionKey: "useExtraVirgin",
    sourceLabel: "PREDIMED · AHA",
    sourceYear: "2018 / 2023",
    why: (ctx) =>
      ctx.hasOliveOilPref || ctx.clinical.dyslipidemia
        ? w("heartHealthProfile")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.dyslipidemia || ctx.clinical.hypertension
        ? 74
        : ctx.hasOliveOilPref
          ? 66
          : 52,
  },
  {
    id: "nutsDailyHandful",
    category: "food_science",
    actionKey: "useUnsaltedNuts",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.clinical.dyslipidemia
        ? w("dyslipidemiaCare")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.clinical.dyslipidemia ? 72 : !ctx.foods.hasNutsOrSeeds ? 58 : 46,
  },
  {
    id: "berriesAnthocyanins",
    category: "food_science",
    actionKey: "addOnePlant",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.ai.lowProduceHistory ? 71 : ctx.sport.hasTrainingToday ? 60 : 51,
  },
  {
    id: "oatsBetaGlucan",
    category: "food_science",
    actionKey: "swapWholeGrain",
    sourceLabel: "AHA · Soluble Fiber Guidance",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.clinical.dyslipidemia
        ? w("dyslipidemiaCare")
        : ctx.phase === "morning"
          ? w("morningPhase")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      (ctx.clinical.dyslipidemia ? 75 : 50) +
      phaseBoost(ctx.phase, ["morning"], 12),
  },
  {
    id: "wholeFruitOverJuice",
    category: "food_science",
    actionKey: "wholeOverJuice",
    sourceLabel: "WHO · Diabetes Cohort Analyses",
    sourceYear: "2024",
    why: (ctx, m) =>
      ctx.foods.hasJuiceOrSugaryDrink
        ? w("sugarHighToday", { sugarPct: m.sugarVal })
        : ctx.clinical.diabetesOrInsulinResistance
          ? w("glycemicProfile")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.hasJuiceOrSugaryDrink
        ? 84
        : ctx.clinical.diabetesOrInsulinResistance
          ? 76
          : 49,
  },
  {
    id: "coffeePolyphenols",
    category: "food_science",
    actionKey: "checkLabel",
    sourceLabel: "Harvard T.H. Chan Nutrition Source",
    sourceYear: "2024",
    include: (ctx) => ctx.foods.hasTeaOrCoffee,
    why: (ctx) =>
      ctx.foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.foods.hasTeaOrCoffee ? 67 : 44),
  },
  {
    id: "eggCholineNutrients",
    category: "food_science",
    actionKey: "pairWithProtein",
    sourceLabel: "NIH ODS · Harvard Nutrition Source",
    sourceYear: "2023",
    include: (ctx) =>
      ctx.dietaryPattern !== "vegan" && !ctx.clinical.dyslipidemia,
    why: (ctx, m) =>
      m.isPregnantOrPostpartum
        ? w("pregnantOrPostpartum")
        : ctx.foods.hasEggs
          ? w("generalDaily")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isPregnantOrPostpartum && !ctx.isPlantBased
        ? 80
        : !ctx.isPlantBased && ctx.foods.hasEggs
          ? 64
          : 44,
  },
  {
    id: "proteinQualityLeucine",
    category: "food_science",
    actionKey: "pairWithProtein",
    sourceLabel: "ISSN Protein Position Stand",
    sourceYear: "2017 / 2024",
    include: (ctx) => !ctx.clinical.kidneyCaution,
    why: (ctx, m) =>
      ctx.foods.proteinGapG >= 25
        ? w("proteinGapToday", { proteinGapG: m.proteinGapVal })
        : ctx.isOlderAdult
          ? w("olderAdult")
          : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.proteinGapG >= 25 && !ctx.clinical.kidneyCaution
        ? 78
        : ctx.isOlderAdult || ctx.sport.discipline === "resistance"
          ? 69
          : 48,
  },
  {
    id: "cookedVsRawColor",
    category: "food_science",
    actionKey: "addOneVeggie",
    sourceLabel: "Harvard Healthy Eating Plate",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.ai.lowProduceHistory ? 68 : 50),
  },
  {
    id: "cocoaFlavanols",
    category: "food_science",
    actionKey: "swapProcessed",
    sourceLabel: "Flavanol Endothelial Trials",
    sourceYear: "2022",
    include: (ctx) => !ctx.clinical.giRefluxOrIbs && !ctx.clinical.migraine,
    why: (ctx) =>
      ctx.lutealPhase ? w("lutealPhase") : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.lutealPhase && !ctx.clinical.giRefluxOrIbs
        ? 70
        : !ctx.clinical.giRefluxOrIbs
          ? 44
          : 20,
  },
  {
    id: "fermentedDairyLactose",
    category: "food_science",
    actionKey: "addOneServing",
    sourceLabel: "NIH NIDDK Lactose Guidance",
    sourceYear: "2023",
    include: (ctx) =>
      ctx.clinical.lactoseIntolerance && ctx.dietaryPattern !== "vegan",
    why: (ctx) =>
      ctx.clinical.lactoseIntolerance
        ? w("lactoseCare")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.clinical.lactoseIntolerance ? 88 : 40),
  },
  {
    id: "seleniumBrazilian",
    category: "food_science",
    actionKey: "eatTwoFish",
    sourceLabel: "NIH Office of Dietary Supplements",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.clinical.thyroid ? w("thyroidCare") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.clinical.thyroid ? 79 : 43),
  },
  {
    id: "potassiumLowNaSnacks",
    category: "food_science",
    actionKey: "keepSodiumLow",
    sourceLabel: "AHA Sodium-Potassium Guidance",
    sourceYear: "2023",
    include: (ctx) => !ctx.clinical.kidneyCaution,
    why: (ctx, m) =>
      m.isHighSodium
        ? w("sodiumHighToday", { sodiumMg: m.sodiumVal })
        : ctx.clinical.hypertension
          ? w("hypertensionCare")
          : defaultWhyForContext(ctx),
    score: (ctx, m) =>
      m.isHighSodium ? 76 : ctx.clinical.hypertension ? 74 : 47,
  },
];
