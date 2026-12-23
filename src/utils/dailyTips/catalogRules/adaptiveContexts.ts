import {
  defaultWhyForContext,
  isLowScore,
  w,
  type TipRuleSpec,
} from "../catalogTypes";
import { round1 } from "../primitivesAndSeeds";

export const ADAPTIVE_CONTEXT_RULES: readonly TipRuleSpec[] = [
  // ── 7. Sleep, Personal Bedtime & Chronobiology (8) ─────────────────────────
  {
    id: "personalBedtimeCutoff",
    category: "timing",
    actionKey: "finishBeforeCutoff",
    sourceLabel: "Mason et al., PNAS · Qian et al.",
    sourceYear: "2019 / 2022",
    include: (ctx) => !ctx.isRamadan && !ctx.isNightShift,
    params: (ctx) => ({
      bedtime: ctx.circadian.bedtimeLabel,
      cutoff: ctx.circadian.lastMealCutoffLabel,
    }),
    why: (ctx) =>
      w("personalBedtimeCue", {
        bedtime: ctx.circadian.bedtimeLabel,
        cutoff: ctx.circadian.lastMealCutoffLabel,
      }),
    score: (ctx) =>
      ctx.circadian.isNearBedtimeCutoff
        ? 89
        : ctx.circadian.hasCustomBedtime
          ? 73
          : 54,
  },
  {
    id: "personalCaffeineBedAnchor",
    category: "recovery",
    actionKey: "switchToHerbal",
    sourceLabel: "Drake et al., JCSM · Gardiner et al.",
    sourceYear: "2013 / 2023",
    include: (ctx) => !ctx.isPastDay && !ctx.isNightShift,
    isTimeSensitive: true,
    params: (ctx) => ({
      bedtime: ctx.circadian.bedtimeLabel,
      caffeineCutoff: ctx.circadian.caffeineCutoffLabel,
    }),
    why: (ctx) =>
      w("personalCaffeineWindow", {
        bedtime: ctx.circadian.bedtimeLabel,
        caffeineCutoff: ctx.circadian.caffeineCutoffLabel,
      }),
    score: (ctx) =>
      ctx.circadian.isPastCaffeineCutoff &&
      (ctx.foods.hasTeaOrCoffee || ctx.hasPoorSleep)
        ? 88
        : ctx.circadian.hasCustomBedtime
          ? 67
          : 48,
  },
  {
    id: "lateCityChronotypeWindow",
    category: "timing",
    actionKey: "anchorSleepWindow",
    sourceLabel: "Global Chrononutrition & Sleep Cycle Cohorts",
    sourceYear: "2022",
    include: (ctx) =>
      !ctx.isRamadan &&
      !ctx.isNightShift &&
      (ctx.circadian.chronotypeTier === "late" ||
        ctx.circadian.chronotypeTier === "very_late"),
    params: (ctx) => ({ bedtime: ctx.circadian.bedtimeLabel }),
    why: (ctx) => w("lateChronotypeCity", { bedtime: ctx.circadian.bedtimeLabel }),
    score: (ctx) =>
      ctx.circadian.chronotypeTier === "late" ||
      ctx.circadian.chronotypeTier === "very_late"
        ? 74
        : 42,
  },
  {
    id: "earlyRiserFrontLoad",
    category: "timing",
    actionKey: "frontLoadCalories",
    sourceLabel: "Sutton et al., Cell Metabolism",
    sourceYear: "2018",
    include: (ctx) =>
      !ctx.isRamadan &&
      !ctx.isNightShift &&
      (ctx.circadian.chronotypeTier === "early" ||
        ctx.circadian.chronotypeTier === "very_early"),
    params: (ctx) => ({ bedtime: ctx.circadian.bedtimeLabel }),
    why: (ctx) =>
      w("earlyChronotypeSchedule", { bedtime: ctx.circadian.bedtimeLabel }),
    score: (ctx) =>
      ctx.circadian.chronotypeTier === "early" ||
      ctx.circadian.chronotypeTier === "very_early"
        ? 74
        : 44,
  },
  {
    id: "jetlagDestinationAnchor",
    category: "timing",
    actionKey: "matchDestinationTime",
    sourceLabel: "Northwestern Chronobiology (Chaos)",
    sourceYear: "2023",
    why: (ctx) =>
      ctx.circadian.timezoneShiftDetected
        ? w("timezoneShiftCue")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.circadian.timezoneShiftDetected ? 90 : 41),
  },
  {
    id: "socialJetlagWeekendDrift",
    category: "recovery",
    actionKey: "keepSleepSteady",
    sourceLabel: "Roenneberg et al., Chronobiology",
    sourceYear: "2019",
    why: (ctx) =>
      ctx.isWeekend ? w("weekendSocialJetlag") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isWeekend ? 74 : ctx.hasPoorSleep ? 65 : 44),
  },
  {
    id: "awakePastBedtimeLight",
    category: "recovery",
    actionKey: "lightNightSip",
    sourceLabel: "Garaulet et al., Diabetes Care",
    sourceYear: "2022",
    include: (ctx) => ctx.circadian.isSleepWindow && !ctx.isNightShift,
    isTimeSensitive: true,
    params: (ctx) => ({ bedtime: ctx.circadian.bedtimeLabel }),
    why: (ctx) => w("awakePastBedtime", { bedtime: ctx.circadian.bedtimeLabel }),
    score: (ctx) => (ctx.circadian.isSleepWindow ? 91 : 40),
  },
  {
    id: "sleepIrregularityGlycemia",
    category: "recovery",
    actionKey: "consistentWake",
    sourceLabel: "Chaput et al., Sleep Health Consensus",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.hasPoorSleep || ctx.poorWakeFeeling
        ? w("poorWakeFeeling")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.hasPoorSleep ? 73 : 49),
  },

  // ── 8. Exceeding Limits & Recovery (9) ─────────────────────────────────────
  {
    id: "calorieSurplusNoCrashFast",
    category: "behavior",
    actionKey: "resumeNormalMeal",
    sourceLabel: "CBT & Behavioral Weight-Loss Trials",
    sourceYear: "2021",
    include: (ctx) => ctx.limits.calorieTarget > 0,
    params: (_ctx, m) => ({
      caloriesConsumed: m.caloriesConsumedVal,
      calorieTarget: m.calorieTargetVal,
    }),
    why: (ctx, m) =>
      ctx.limits.isCalorieSurplusOverLimit
        ? w("calorieSurplusToday", {
            caloriesConsumed: m.caloriesConsumedVal,
            calorieTarget: m.calorieTargetVal,
          })
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.limits.isCalorieSurplusOverLimit ? 90 : 46),
  },
  {
    id: "postSurplusScaleWaterTruth",
    category: "recovery",
    actionKey: "walkTenMinutes",
    sourceLabel: "Hall & Guo, Gastroenterology",
    sourceYear: "2017",
    why: (ctx, m) =>
      ctx.limits.isCalorieSurplusOverLimit || m.isHighSodium
        ? w("calorieSurplusToday", {
            caloriesConsumed: m.caloriesConsumedVal,
            calorieTarget: m.calorieTargetVal,
          })
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.limits.isCalorieSurplusOverLimit ? 83 : 43),
  },
  {
    id: "overhydrationSodiumGuard",
    category: "recovery",
    actionKey: "drinkToThirst",
    sourceLabel: "Hew-Butler et al., Clin J Sport Med · NIH",
    sourceYear: "2020",
    include: (ctx) => ctx.limits.isOverhydration,
    params: (_ctx, m) => ({ waterMl: m.waterMlVal }),
    why: (_ctx, m) => w("overhydrationAlert", { waterMl: m.waterMlVal }),
    score: (ctx) => (ctx.limits.isOverhydration ? 93 : 38),
  },
  {
    id: "highProteinHydrationFiber",
    category: "food_science",
    actionKey: "aim25gFiber",
    sourceLabel: "Antonio et al., ISSN Protein Position Stand",
    sourceYear: "2017",
    include: (ctx) =>
      !ctx.clinical.kidneyCaution &&
      (ctx.limits.isExtremeProteinIntake || ctx.foods.totalProtein >= 150),
    params: (_ctx, m) => ({ proteinG: m.totalProteinVal }),
    why: (_ctx, m) => w("extremeProteinLoad", { proteinG: m.totalProteinVal }),
    score: (ctx) => (ctx.limits.isExtremeProteinIntake ? 85 : 46),
  },
  {
    id: "supplementStackingUpperLimits",
    category: "bioavailability",
    actionKey: "auditSupplementLabels",
    sourceLabel: "NIH Office of Dietary Supplements (UL Tables)",
    sourceYear: "2024",
    include: (ctx) => ctx.takesSupplements,
    why: () => w("supplementStackRisk"),
    score: (ctx) => (ctx.takesSupplements ? 74 : 38),
  },
  {
    id: "preformedVitARetinolSafety",
    category: "bioavailability",
    actionKey: "auditSupplementLabels",
    sourceLabel: "NIH ODS Vitamin A Fact Sheet",
    sourceYear: "2023",
    include: (ctx, m) => ctx.takesSupplements || m.isPregnantOrPostpartum,
    why: (_ctx, m) =>
      m.isPregnantOrPostpartum
        ? w("pregnantOrPostpartum")
        : w("supplementStackRisk"),
    score: (ctx, m) =>
      m.isPregnantOrPostpartum && ctx.takesSupplements
        ? 86
        : ctx.takesSupplements
          ? 63
          : 35,
  },
  {
    id: "caffeineDailyCeilingCheck",
    category: "recovery",
    actionKey: "switchToHerbal",
    sourceLabel: "EFSA · FDA · ACOG Caffeine Limits",
    sourceYear: "2023",
    include: (ctx, m) =>
      m.isHighCaffeine || (m.isPregnantOrPostpartum && ctx.foods.caffeineMg >= 150),
    params: (_ctx, m) => ({ caffeineMg: m.caffeineVal }),
    why: (_ctx, m) => w("caffeineHighToday", { caffeineMg: m.caffeineVal }),
    score: (_ctx, m) => (m.isHighCaffeine ? 87 : 42),
  },
  {
    id: "highSodiumAcuteRecovery",
    category: "food_science",
    actionKey: "swapPotassiumFoods",
    sourceLabel: "WHO Sodium-Potassium Ratio · Nutrients",
    sourceYear: "2023",
    include: (ctx, m) =>
      !ctx.clinical.kidneyCaution && (m.isHighSodium || ctx.clinical.hypertension),
    params: (_ctx, m) => ({ sodiumMg: m.sodiumVal }),
    why: (_ctx, m) => w("sodiumHighToday", { sodiumMg: m.sodiumVal }),
    score: (ctx, m) => (m.isHighSodium && !ctx.clinical.kidneyCaution ? 86 : 45),
  },
  {
    id: "bulkExcessSurplusControl",
    category: "behavior",
    actionKey: "resumeNormalMeal",
    sourceLabel: "Iraki et al., Sports (MDPI)",
    sourceYear: "2019",
    include: (ctx) => ctx.isBulking,
    why: (ctx, m) =>
      ctx.limits.isCalorieSurplusOverLimit && ctx.isBulking
        ? w("calorieSurplusToday", {
            caloriesConsumed: m.caloriesConsumedVal,
            calorieTarget: m.calorieTargetVal,
          })
        : w("bulkGoal"),
    score: (ctx) =>
      ctx.isBulking && ctx.limits.isCalorieSurplusOverLimit
        ? 84
        : ctx.isBulking
          ? 64
          : 36,
  },

  // ── 9. Forgetting to Log & Logging Gaps Recovery (8) ───────────────────────
  {
    id: "waterOnlyDayAnchorMeal",
    category: "behavior",
    actionKey: "logQuickAnchor",
    sourceLabel: "Burke et al., J Acad Nutr Diet",
    sourceYear: "2011",
    include: (ctx) => ctx.logging.waterOnlyDay,
    params: (_ctx, m) => ({ waterMl: m.waterMlVal }),
    why: (_ctx, m) => w("waterOnlyToday", { waterMl: m.waterMlVal }),
    score: (ctx) => (ctx.logging.waterOnlyDay ? 88 : 38),
  },
  {
    id: "eveningUnderloggedBackfillCheck",
    category: "behavior",
    actionKey: "logQuickAnchor",
    sourceLabel: "Digital Self-Monitoring Adherence Studies",
    sourceYear: "2020",
    include: (ctx) => ctx.logging.eveningUnderlogged,
    isTimeSensitive: true,
    params: (_ctx, m) => ({ caloriesConsumed: m.caloriesConsumedVal }),
    why: (_ctx, m) =>
      w("eveningUnderlogged", { caloriesConsumed: m.caloriesConsumedVal }),
    score: (ctx) => (ctx.logging.eveningUnderlogged ? 86 : 40),
  },
  {
    id: "supplementOnlyNeedsRealMeal",
    category: "bioavailability",
    actionKey: "logQuickAnchor",
    sourceLabel: "NIH ODS Fat-Soluble Absorption · Coach Logic",
    sourceYear: "2023",
    include: (ctx) => ctx.logging.supplementsOnlyDay,
    why: () => w("supplementsOnlyToday"),
    score: (ctx) => (ctx.logging.supplementsOnlyDay ? 87 : 38),
  },
  {
    id: "sparseRecentHistoryMomentum",
    category: "behavior",
    actionKey: "celebrateWin",
    sourceLabel: "JMIR mHealth Adherence & Restart Research",
    sourceYear: "2021",
    include: (ctx) =>
      ctx.logging.hasSparseRecentHistory || ctx.logging.isPastDayUnderlogged,
    params: (ctx) => ({ days: Math.max(1, ctx.logging.recentLoggedDaysCount) }),
    why: (ctx) =>
      w("sparseHistoryDays", {
        days: Math.max(1, ctx.logging.recentLoggedDaysCount),
      }),
    score: (ctx) => (ctx.logging.hasSparseRecentHistory ? 81 : 44),
  },
  {
    id: "middayEmptyLogQuickStart",
    category: "behavior",
    actionKey: "logQuickAnchor",
    sourceLabel: "Ecological Momentary Assessment Recall Studies",
    sourceYear: "2019",
    include: (ctx) => ctx.logging.noMealsByMiddayOrLater && !ctx.isRamadan,
    isTimeSensitive: true,
    why: () => w("middayNoMeals"),
    score: (ctx) => (ctx.logging.noMealsByMiddayOrLater ? 83 : 42),
  },
  {
    id: "forgottenYesterdayBackdateTip",
    category: "prep",
    actionKey: "backdateYesterday",
    sourceLabel: "Behavioral Self-Monitoring Continuity",
    sourceYear: "2020",
    why: (ctx) =>
      ctx.logging.isPastDayUnderlogged
        ? w("sparseHistoryDays", {
            days: Math.max(1, ctx.logging.recentLoggedDaysCount),
          })
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.logging.isPastDayUnderlogged || ctx.logging.noMealsByMiddayOrLater
        ? 75
        : 46,
  },
  {
    id: "diningOutRoughEstimateRule",
    category: "prep",
    actionKey: "estimateWithHand",
    sourceLabel: "Dietary Portion-Estimation Trials",
    sourceYear: "2018",
    why: (ctx) =>
      ctx.isWeekend ? w("consistentLogging") : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.logging.hasSparseRecentHistory || ctx.isWeekend ? 64 : 45,
  },
  {
    id: "drinksSilentCaloriesCapture",
    category: "prep",
    actionKey: "logLiquidCalories",
    sourceLabel: "USDA Dietary Recall Omission Research",
    sourceYear: "2019",
    why: (ctx) =>
      ctx.foods.hasTeaOrCoffee || ctx.foods.hasJuiceOrSugaryDrink
        ? w("teaOrCoffeeLogged")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.foods.hasJuiceOrSugaryDrink
        ? 77
        : ctx.logging.noMealsLoggedToday
          ? 58
          : 47,
  },

  // ── 10. Sparse Inputs & Unconfigured Profile Signals (8) ───────────────────
  {
    id: "completeCoreTargetsSetup",
    category: "behavior",
    actionKey: "completeSetupInfo",
    sourceLabel: "Mifflin-St Jeor & Personalized TDEE Standards",
    sourceYear: "2023",
    include: (ctx) => ctx.sparseInputs.targetsUnconfigured,
    why: () => w("targetsUnconfigured"),
    score: (ctx) => (ctx.sparseInputs.targetsUnconfigured ? 89 : 34),
  },
  {
    id: "setPersonalBedtimeOverride",
    category: "timing",
    actionKey: "setBedtimeNow",
    sourceLabel: "Chrononutrition & Individual DLMO Alignment",
    sourceYear: "2022",
    include: (ctx) => ctx.sparseInputs.missingBedtime,
    params: (ctx) => ({ bedtime: ctx.circadian.bedtimeLabel }),
    why: (ctx) =>
      w("missingCustomBedtime", { bedtime: ctx.circadian.bedtimeLabel }),
    score: (ctx) => (ctx.sparseInputs.missingBedtime ? 76 : 36),
  },
  {
    id: "confirmHealthSafetyProfile",
    category: "recovery",
    actionKey: "completeSetupInfo",
    sourceLabel: "Clinical Drug-Nutrient Interaction Screening",
    sourceYear: "2023",
    include: (ctx) => ctx.sparseInputs.healthNotConfirmed,
    why: () => w("healthUnconfirmed"),
    score: (ctx) => (ctx.sparseInputs.healthNotConfirmed ? 78 : 35),
  },
  {
    id: "addWaistOrBodyFatEstimate",
    category: "behavior",
    actionKey: "completeSetupInfo",
    sourceLabel: "Katch-McArdle LBM · WHO Waist-to-Height",
    sourceYear: "2022",
    include: (ctx) => ctx.sparseInputs.missingBodyComposition,
    why: () => w("missingBodyComposition"),
    score: (ctx) =>
      ctx.sparseInputs.missingBodyComposition && !ctx.sparseInputs.isStandardTier
        ? 72
        : 46,
  },
  {
    id: "buildThreeDayWaterStreak",
    category: "recovery",
    actionKey: "sipSteadily",
    sourceLabel: "Hydration Stability & Body-Mass Variance",
    sourceYear: "2021",
    include: (ctx) =>
      ctx.sparseInputs.lowWaterConsistency && !ctx.clinical.heartFailure,
    params: (ctx) => ({ waterDays: ctx.sparseInputs.waterConsistencyDays }),
    why: (ctx) =>
      w("waterStreakLow", { waterDays: ctx.sparseInputs.waterConsistencyDays }),
    score: (ctx) => (ctx.sparseInputs.lowWaterConsistency ? 73 : 42),
  },
  {
    id: "logWeeklyCalibrationCheckIn",
    category: "behavior",
    actionKey: "logWeeklyCheckIn",
    sourceLabel: "Adaptive Energy-Balance Modeling (Hall)",
    sourceYear: "2019",
    include: (ctx) => ctx.sparseInputs.noCheckInsYet,
    why: () => w("noCheckInsYet"),
    score: (ctx) =>
      ctx.sparseInputs.noCheckInsYet && !ctx.sparseInputs.isStandardTier
        ? 71
        : 44,
  },
  {
    id: "fillTodayStateEnergyTags",
    category: "recovery",
    actionKey: "completeSetupInfo",
    sourceLabel: "Biopsychosocial Nutrition Adaptation",
    sourceYear: "2022",
    include: (ctx) => ctx.sparseInputs.emptyDailyStateTags,
    why: () => w("emptyDailyStateTags"),
    score: (ctx) => (ctx.sparseInputs.emptyDailyStateTags ? 69 : 39),
  },
  {
    id: "chooseDietaryPatternPreferences",
    category: "food_science",
    actionKey: "completeSetupInfo",
    sourceLabel: "Academy of Nutrition Dietary Personalization",
    sourceYear: "2021",
    why: (ctx) => defaultWhyForContext(ctx),
    score: (ctx) => (!ctx.sparseInputs.hasDietaryPatternConfigured ? 66 : 41),
  },

  // ── 11. App Feature Discovery (9) ──────────────────────────────────────────
  {
    id: "discoverDrinkShortcutHome",
    category: "prep",
    actionKey: "openDrinkShortcut",
    sourceLabel: "Nutrition App Workflow Guide",
    sourceYear: "2025",
    why: () => w("featureDiscoveryTip"),
    score: (ctx) =>
      ctx.logging.waterOnlyDay ||
      ctx.foods.hasTeaOrCoffee ||
      ctx.foods.hasJuiceOrSugaryDrink
        ? 63
        : 49,
  },
  {
    id: "discoverConsumedAtTimePicker",
    category: "timing",
    actionKey: "useConsumedAtChip",
    sourceLabel: "Chrononutrition Time-Stamping Feature",
    sourceYear: "2025",
    why: () => w("featureDiscoveryTip"),
    score: (ctx) =>
      ctx.logging.eveningUnderlogged ||
      ctx.isPastDay ||
      ctx.logging.hasSparseRecentHistory
        ? 67
        : 50,
  },
  {
    id: "discoverCustomMealCountOrder",
    category: "prep",
    actionKey: "customizeMealsOrder",
    sourceLabel: "Personalized Meal-Slot Architecture",
    sourceYear: "2025",
    why: () => w("featureDiscoveryTip"),
    score: (ctx) => (!ctx.sparseInputs.hasCustomMealPrefs ? 58 : 44),
  },
  {
    id: "discoverCoachContextTapEdit",
    category: "timing",
    actionKey: "tapCoachBadge",
    sourceLabel: "Interactive AI Coach Navigation",
    sourceYear: "2025",
    why: () => w("featureDiscoveryTip"),
    score: (ctx) =>
      ctx.sparseInputs.missingBedtime || ctx.hasPoorSleep ? 65 : 48,
  },
  {
    id: "discoverMicronutrientsHubVsToday",
    category: "bioavailability",
    actionKey: "openMicrosHub",
    sourceLabel: "Daily vs 7-Day Micronutrient Analytics",
    sourceYear: "2025",
    why: (ctx) =>
      isLowScore(ctx.ai.micronutrients)
        ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
        : w("featureDiscoveryTip"),
    score: (ctx) => (isLowScore(ctx.ai.micronutrients) ? 69 : 51),
  },
  {
    id: "discoverCustomizeScreenLayouts",
    category: "prep",
    actionKey: "openCustomizeMode",
    sourceLabel: "Adaptive Mobile Screen Customization",
    sourceYear: "2025",
    why: () => w("featureDiscoveryTip"),
    score: () => 50,
  },
  {
    id: "discoverVoiceAndCameraLogging",
    category: "prep",
    actionKey: "tryVoiceOrPhoto",
    sourceLabel: "Low-Friction Food Capture Research",
    sourceYear: "2024",
    why: (ctx) =>
      ctx.logging.noMealsByMiddayOrLater || ctx.logging.hasSparseRecentHistory
        ? w("featureDiscoveryTip")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.logging.noMealsByMiddayOrLater || ctx.logging.hasSparseRecentHistory
        ? 68
        : 49,
  },
  {
    id: "discoverHandPortionEstimator",
    category: "behavior",
    actionKey: "estimateWithHand",
    sourceLabel: "Visual Hand-Portion Estimation Validation",
    sourceYear: "2021",
    why: () => w("featureDiscoveryTip"),
    score: () => 52,
  },
  {
    id: "discoverNutritionTiersAndSchedule",
    category: "prep",
    actionKey: "tryNutritionTiers",
    sourceLabel: "Progressive 3-Tier Nutrition Engine",
    sourceYear: "2025",
    why: () => w("featureDiscoveryTip"),
    score: (ctx) => (ctx.sparseInputs.isStandardTier ? 61 : 47),
  },

  // ── 12. Goal Drift, Plateaus, Diet Breaks & Missed Days (8) ────────────────
  {
    id: "matadorStructuredDietBreak",
    category: "recovery",
    actionKey: "takeDietBreak",
    sourceLabel: "Byrne et al., Int J Obesity (MATADOR Trial)",
    sourceYear: "2018",
    include: (ctx) => ctx.isCutting,
    params: (ctx) => ({ weeks: Math.max(6, ctx.drift.weeksInDeficit) }),
    why: (ctx) =>
      w("extendedDeficitBreak", { weeks: Math.max(6, ctx.drift.weeksInDeficit) }),
    score: (ctx) =>
      ctx.drift.longDeficitNeedsBreak ? 91 : ctx.isCutting ? 54 : 35,
  },
  {
    id: "plateauSilentNeatDrop",
    category: "behavior",
    actionKey: "hourlyMoveBreak",
    sourceLabel: "Trexler et al., JISSN Metabolic Adaptation",
    sourceYear: "2014",
    include: (ctx) => ctx.isCutting || ctx.drift.plateauOrDriftRisk,
    why: (ctx) =>
      ctx.drift.plateauOrDriftRisk ? w("plateauOrDriftCue") : w("cutGoal"),
    score: (ctx) =>
      ctx.drift.plateauOrDriftRisk ? 82 : ctx.isCutting ? 61 : 43,
  },
  {
    id: "returnAfterOffPlanStreak",
    category: "behavior",
    actionKey: "resumeNormalMeal",
    sourceLabel: "Self-Compassion & Lapse Recovery Trials",
    sourceYear: "2022",
    include: (ctx) =>
      ctx.drift.missedOrAdjustedDaysThisWeek >= 1 || ctx.drift.lowAdherenceStreak,
    why: () => w("plateauOrDriftCue"),
    score: (ctx) =>
      ctx.drift.missedOrAdjustedDaysThisWeek >= 2 || ctx.drift.lowAdherenceStreak
        ? 86
        : 45,
  },
  {
    id: "missedTrainingDayFuelShift",
    category: "recovery",
    actionKey: "keepProteinOnRest",
    sourceLabel: "ACSM / ISSN Injury & Rest-Day Retention",
    sourceYear: "2020",
    include: (ctx) => ctx.drift.missedWorkoutToday,
    why: () => w("missedWorkout"),
    score: (ctx) => (ctx.drift.missedWorkoutToday ? 84 : 42),
  },
  {
    id: "lowAdherenceDecisionFatigue",
    category: "behavior",
    actionKey: "simplifyThreeMeals",
    sourceLabel: "Wansink · Behavioral Menu Simplification",
    sourceYear: "2018",
    include: (ctx) =>
      ctx.drift.lowAdherenceStreak || ctx.drift.plateauOrDriftRisk,
    why: () => w("plateauOrDriftCue"),
    score: (ctx) => (ctx.drift.lowAdherenceStreak ? 85 : 46),
  },
  {
    id: "weekendWeekdayCalorieBalance",
    category: "behavior",
    actionKey: "weekendAnchor",
    sourceLabel: "Orsama et al., PLOS ONE Weekly Weight Rhythms",
    sourceYear: "2014",
    why: (ctx) =>
      ctx.isWeekend ? w("consistentLogging") : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.isWeekend ? 74 : 48),
  },
  {
    id: "fastCutLeanMassProtection",
    category: "food_science",
    actionKey: "spreadAcrossMeals",
    sourceLabel: "Helms et al., JISSN Evidence-Based Prep",
    sourceYear: "2014",
    include: (ctx) => ctx.isCutting,
    why: () => w("fastCutPace"),
    score: (ctx) => (ctx.fastCutPace ? 86 : ctx.isCutting ? 58 : 36),
  },
  {
    id: "refeedCarbGlycogenRecovery",
    category: "timing",
    actionKey: "preWorkoutCarbs",
    sourceLabel: "Campbell et al., J Functional Morphology (Refeeds)",
    sourceYear: "2020",
    include: (ctx) => ctx.isCutting && ctx.sport.hasTrainingToday,
    why: (ctx) =>
      ctx.sport.hasTrainingToday && ctx.isCutting
        ? w("fastCutPace")
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      ctx.isCutting && ctx.sport.hasTrainingToday && ctx.drift.weeksInDeficit >= 3
        ? 78
        : 42,
  },

  // ── 13. Neglected Habits & Diverse Life Contexts (10) ──────────────────────
  {
    id: "neglectedProduceNextMeal",
    category: "food_science",
    actionKey: "addOneVeggie",
    sourceLabel: "WHO 400 g Produce Guideline",
    sourceYear: "2023",
    include: (ctx) => ctx.foods.totalItems > 0,
    why: () => w("noProduceToday"),
    score: (ctx) =>
      ctx.neglected.noProduceToday && ctx.foods.totalItems > 0 ? 84 : 47,
  },
  {
    id: "neglectedZeroWaterReminder",
    category: "recovery",
    actionKey: "sipSteadily",
    sourceLabel: "Armstrong et al., Hydration & Cognition",
    sourceYear: "2018",
    include: (ctx) =>
      ctx.neglected.noWaterLoggedToday &&
      !ctx.clinical.heartFailure &&
      !ctx.isRamadan,
    why: () => w("zeroWaterToday"),
    score: (ctx) =>
      ctx.neglected.noWaterLoggedToday && !ctx.isPastDay && !ctx.isRamadan
        ? 82
        : 40,
  },
  {
    id: "neglectedSlowFiberRamp",
    category: "food_science",
    actionKey: "addSlowFiber",
    sourceLabel: "AGA Clinical Fiber Titration Guidance",
    sourceYear: "2022",
    params: (_ctx, m) => ({ fiberG: m.fiberVal }),
    why: (ctx, m) =>
      m.isHighFiberGap
        ? w("fiberLowToday", { fiberG: m.fiberVal })
        : defaultWhyForContext(ctx),
    score: (_ctx, m) => (m.isHighFiberGap ? 76 : 45),
  },
  {
    id: "neglectedVitaminEFatSources",
    category: "bioavailability",
    actionKey: "useUnsaltedNuts",
    sourceLabel: "NIH ODS Vitamin E Fact Sheet",
    sourceYear: "2023",
    why: (ctx) =>
      isLowScore(ctx.ai.micronutrients)
        ? w("coachLowMicros", { score: round1(ctx.ai.micronutrients ?? 0) })
        : defaultWhyForContext(ctx),
    score: (ctx) =>
      !ctx.foods.hasNutsOrSeeds && !ctx.hasOliveOilPref ? 66 : 44,
  },
  {
    id: "teenGrowthSafetyNutrition",
    category: "recovery",
    actionKey: "protectGrowthFuel",
    sourceLabel: "AAP Policy · CDC Adolescent Nutrition",
    sourceYear: "2022",
    include: (ctx) => ctx.neglected.isTeen,
    why: () => w("teenGrowthCare"),
    score: (ctx) => (ctx.neglected.isTeen ? (ctx.isCutting ? 93 : 82) : 30),
  },
  {
    id: "lactationExtraFluidCholine",
    category: "recovery",
    actionKey: "boostLactationFluids",
    sourceLabel: "ACOG · National Academies Lactation DRI",
    sourceYear: "2023",
    include: (ctx) => ctx.neglected.isLactating,
    why: () => w("lactationSupport"),
    score: (ctx) => (ctx.neglected.isLactating ? 89 : 30),
  },
  {
    id: "pregnancyIronFolateCholine",
    category: "bioavailability",
    actionKey: "pairWithVitC",
    sourceLabel: "ACOG Prenatal Nutrition Guidelines",
    sourceYear: "2023",
    include: (ctx) => ctx.physiologicalStatus === "pregnant",
    why: () => w("pregnantOrPostpartum"),
    score: (ctx) => (ctx.physiologicalStatus === "pregnant" ? 90 : 30),
  },
  {
    id: "pcosMorningProteinLowGi",
    category: "food_science",
    actionKey: "anchorBreakfast",
    sourceLabel: "Teede et al., Int Evidence-Based PCOS Guideline",
    sourceYear: "2023",
    include: (ctx) => ctx.clinical.pcos,
    why: () => w("pcosCare"),
    score: (ctx) => (ctx.clinical.pcos ? 86 : 36),
  },
  {
    id: "olderAdultLeucineThreshold",
    category: "food_science",
    actionKey: "spreadAcrossMeals",
    sourceLabel: "Bauer et al., PROT-AGE · ESPEN",
    sourceYear: "2018",
    include: (ctx) => ctx.isOlderAdult,
    why: () => w("olderAdult"),
    score: (ctx) => (ctx.isOlderAdult ? 83 : 40),
  },
  {
    id: "postIllnessGentleElectrolytes",
    category: "recovery",
    actionKey: "gentleFoods",
    sourceLabel: "ESPEN Clinical Hydration & Gentle Refeeding",
    sourceYear: "2021",
    why: (ctx) =>
      ctx.giSymptoms || ctx.headache
        ? w("giSymptomDay")
        : defaultWhyForContext(ctx),
    score: (ctx) => (ctx.giSymptoms || ctx.headache ? 80 : 41),
  },
];
