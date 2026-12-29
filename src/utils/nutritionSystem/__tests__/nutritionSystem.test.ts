import {
  averageSiteReadings,
  calculateCunninghamBmr,
  calculateKatchMcArdleBmr,
  calculateMifflinBmr,
  computeBodyComposition,
  computeCalibration,
  computeEnergyExpenditure,
  computeIntegratedNutritionPlan,
  computeMacrosAndFiber,
  computeMicronutrients,
  computeRecommendedTierSummary,
  computeStandardTierSummary,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  DAYS_OF_WEEK,
  summarizeWeeklyScheduleState,
} from "../index";
import type { CalibrationCheckIn } from "@/src/types/nutritionSystem";

const buildWeeklyScheduleScenarioState = () => {
  const state = createDefaultNutritionSystemState({
    sex: "male",
    age: 30,
    heightCm: 180,
    weightKg: 80,
    goal: "cut",
    goalPace: "moderate",
    directBodyFatPct: 18,
    bodyFatMethod: "direct",
  });
  state.weeklySchedule.saturday = createDefaultDayScheduleEntry("saturday", {
    exertionTier: "high",
    hasTraining: true,
  });
  state.weeklySchedule.sunday = createDefaultDayScheduleEntry("sunday", {
    exertionTier: "rest",
    hasTraining: false,
  });
  state.weeklySchedule.monday = createDefaultDayScheduleEntry("monday", {
    exertionTier: "moderate",
    hasTraining: true,
    executionLog: {
      ...createDefaultDayScheduleEntry("monday").executionLog,
      adherenceStatus: "adjusted",
    },
  });
  state.weeklySchedule.tuesday = createDefaultDayScheduleEntry("tuesday", {
    exertionTier: "moderate",
    hasTraining: true,
    executionLog: {
      ...createDefaultDayScheduleEntry("tuesday").executionLog,
      adherenceStatus: "missed",
      stateTags: ["poor_sleep", "low_energy"],
    },
  });
  return state;
};

const createRecommendedBaseState = () =>
  createDefaultNutritionSystemState({
    sex: "male",
    age: 28,
    heightCm: 178,
    weightKg: 80,
    goal: "cut",
    goalPace: "moderate",
    directBodyFatPct: 15,
    bodyFatMethod: "direct",
    dailyWorkLevel: "desk",
    doesExercise: true,
    exerciseType: "resistance",
    exerciseIntensity: "moderate",
    currentEatingHabit: "typical_mixed",
  });

const computeRecommendedPair = (state: ReturnType<typeof createRecommendedBaseState>) => {
  const bodyComp = computeBodyComposition(state.profile);
  return {
    bodyComp,
    summary: computeRecommendedTierSummary(state.profile, bodyComp),
  };
};

describe("Integrated Nutrition System Calculation Engine", () => {
  it("supports single reading + optional 2nd verification reading, and excludes chest/thigh from BF% calculation", () => {
    expect(averageSiteReadings([38.0, null])).toBe(38.0);
    expect(averageSiteReadings([38.0, 38.4])).toBe(38.2);
    expect(averageSiteReadings([null, null])).toBeNull();

    const maleBase = createDefaultNutritionSystemState({
      sex: "male",
      age: 30,
      heightCm: 180,
      weightKg: 82,
      bodyFatMethod: "circumference",
      circumferences: {
        neck: [38.1, null],
        waist: [84.2, 84.4],
        hip: [null, null],
        chest: null,
        thigh: null,
      },
    });
    const maleCompBase = computeBodyComposition(maleBase.profile);
    expect(maleCompBase.bodyFatSource).toBe("navy_circumference");
    expect(maleCompBase.navyBodyFatPct).toBeGreaterThan(10);
    expect(maleCompBase.navyBodyFatPct).toBeLessThan(25);
    expect(maleCompBase.lbmKg + maleCompBase.fmKg).toBeCloseTo(82, 0);

    // Changing optional chest & thigh shape fields must NOT change BF%, LBM, or FM
    const maleWithOptionalShape = createDefaultNutritionSystemState({
      ...maleBase.profile,
      circumferences: {
        ...maleBase.profile.circumferences,
        chest: 108,
        thigh: 60,
      },
    });
    const maleCompWithShape = computeBodyComposition(
      maleWithOptionalShape.profile,
    );
    expect(maleCompWithShape.navyBodyFatPct).toBe(maleCompBase.navyBodyFatPct);
    expect(maleCompWithShape.lbmKg).toBe(maleCompBase.lbmKg);
    expect(maleCompWithShape.fmKg).toBe(maleCompBase.fmKg);
    expect(maleCompWithShape.circumferenceAverages.chestCm).toBe(108);
    expect(maleCompWithShape.circumferenceAverages.thighCm).toBe(60);

    // Female requires neck + waist + hip
    const femaleState = createDefaultNutritionSystemState({
      sex: "female",
      age: 27,
      heightCm: 165,
      weightKg: 62,
      bodyFatMethod: "circumference",
      circumferences: {
        neck: [32, null],
        waist: [70, 70.4],
        hip: [96.1, null],
        chest: null,
        thigh: 54,
      },
    });
    const femaleComp = computeBodyComposition(femaleState.profile);
    expect(femaleComp.bodyFatSource).toBe("navy_circumference");
    expect(femaleComp.navyBodyFatPct).toBeGreaterThan(18);
    expect(femaleComp.navyBodyFatPct).toBeLessThan(35);
  });

  it("uses Cunningham equation for high muscle mass athletes and Katch-McArdle otherwise, averaged with Mifflin-St Jeor", () => {
    const standardState = createDefaultNutritionSystemState({
      sex: "male",
      age: 29,
      heightCm: 178,
      weightKg: 76,
      directBodyFatPct: 16,
      bodyFatMethod: "direct",
      highMuscleMassAthlete: false,
    });
    const standardPlan = computeIntegratedNutritionPlan(standardState);
    expect(standardPlan.energy.lbmEquationUsed).toBe("katch_mcardle");
    const expectedMifflin = Math.round(calculateMifflinBmr("male", 76, 178, 29));
    const expectedKatch = Math.round(
      calculateKatchMcArdleBmr(standardPlan.bodyComposition.lbmKg),
    );
    expect(standardPlan.energy.combinedBmrKcal).toBe(
      Math.round((expectedMifflin + expectedKatch) / 2),
    );

    const athleteState = createDefaultNutritionSystemState({
      sex: "male",
      age: 29,
      heightCm: 178,
      weightKg: 90,
      directBodyFatPct: 10,
      bodyFatMethod: "direct",
      highMuscleMassAthlete: true,
    });
    const athleteComp = computeBodyComposition(athleteState.profile);
    const athleteEnergy = computeEnergyExpenditure(
      athleteState.profile,
      athleteComp,
      athleteState.weeklySchedule,
    );
    expect(athleteEnergy.lbmEquationUsed).toBe("cunningham");
    expect(athleteEnergy.lbmBmrKcal).toBe(
      Math.round(calculateCunninghamBmr(athleteComp.lbmKg)),
    );
  });

  it("weights 7-day TDEE by exertionTier and plan adherence while omitting granular fat subtypes", () => {
    const state = buildWeeklyScheduleScenarioState();
    const plan = computeIntegratedNutritionPlan(state);
    expect(plan.energy.days.saturday.totalDayTdeeKcal).toBeGreaterThan(
      plan.energy.days.monday.totalDayTdeeKcal,
    );
    expect(plan.energy.days.monday.totalDayTdeeKcal).toBeGreaterThan(
      plan.energy.days.tuesday.totalDayTdeeKcal,
    );
    expect(plan.energy.days.tuesday.trainingKcal).toBe(0);
    expect(plan.energy.days.tuesday.adherenceMultiplier).toBe(0);
    expect(plan.energy.days.saturday.totalDayTdeeKcal).toBeGreaterThan(
      plan.energy.days.sunday.totalDayTdeeKcal,
    );
    expect(plan.macros.days.saturday.carbsGrams).toBeGreaterThan(
      plan.macros.days.sunday.carbsGrams,
    );
  });

  it("matches rebalanced weekly carbs and simplifies fat, fiber, and weekly summary outputs", () => {
    const state = buildWeeklyScheduleScenarioState();
    const plan = computeIntegratedNutritionPlan(state);
    const rebalancedPlan = computeIntegratedNutritionPlan({
      ...state,
      scheduleBaselineMode: "rebalanced",
    });
    const avgCarbs =
      DAYS_OF_WEEK.reduce(
        (sum, day) => sum + rebalancedPlan.macros.days[day].carbsGrams,
        0,
      ) / 7;
    expect(Math.round(avgCarbs)).toBe(
      rebalancedPlan.macros.weeklyAverageCarbsGrams,
    );
    expect(plan.macros.fatBreakdown.saturatedCapGrams * 9).toBeLessThan(
      plan.macros.weeklyAverageTargetKcal * 0.1,
    );
    expect(plan.macros.fatBreakdown.transFatCapGrams).toBe(0);
    expect(plan.macros.fatBreakdown.unsaturatedFocusNoteKey).toBe(
      "nutritionSystem.macros.unsaturatedFocus",
    );
    expect(plan.macros.fiberTargetGrams).toBeGreaterThanOrEqual(25);
    expect(plan.macros.fiberTargetGrams).toBeLessThanOrEqual(38);

    const weeklySummary = summarizeWeeklyScheduleState(state.weeklySchedule);
    expect(weeklySummary.adherenceCounts.missed).toBe(1);
    expect(weeklySummary.adherenceCounts.adjusted).toBe(1);
    expect(weeklySummary.tagCounts.poor_sleep).toBe(1);
  });

  it("adjusts protein reference mass when body fat is high and enforces safety calorie floors", () => {
    const highBfState = createDefaultNutritionSystemState({
      sex: "female",
      age: 34,
      heightCm: 162,
      weightKg: 95,
      goal: "cut",
      goalPace: "aggressive",
      directBodyFatPct: 42,
      bodyFatMethod: "direct",
      physiologicalStatus: "standard",
    });
    const plan = computeIntegratedNutritionPlan(highBfState);
    expect(plan.bodyComposition.highBodyFatDetected).toBe(true);
    expect(plan.macros.proteinBasis).toBe("adjusted_target_mass");
    expect(plan.macros.weeklyAverageTargetKcal).toBeGreaterThanOrEqual(1200);
  });

  it("separates primary exertion micronutrients from secondary reference nutrients and flags pregnancy/plant-iron/sun notices", () => {
    const state = createDefaultNutritionSystemState({
      sex: "female",
      age: 29,
      physiologicalStatus: "pregnant",
      sunExposure: "minimal",
      foodSources: {
        dietaryPattern: "vegan",
        proteinSources: ["lentils", "tofu"],
        fatSources: ["olive_oil", "walnuts"],
        fiberSources: ["oats", "vegetables"],
        notes: "",
      },
    });
    const micros = computeMicronutrients(state.profile, state.weeklySchedule);
    const iron = micros.primaryExertion.find((m) => m.id === "iron");
    const folate = micros.secondaryReference.find((m) => m.id === "folate");
    const vitD = micros.secondaryReference.find((m) => m.id === "vitamin_d");

    expect(iron?.baseDri).toBe(27);
    expect(iron?.adjustedTarget).toBeGreaterThan(27);
    expect(folate?.adjustedTarget).toBe(600);
    expect(micros.sunExposureLowNotice).toBe(true);
    expect(vitD?.nonExertionalNoticeKey).toBe(
      "nutritionSystem.micros.notes.vitDSunLow",
    );
    expect(micros.primaryExertion.some((m) => m.id === "sodium")).toBe(true);
    expect(micros.primaryExertion.some((m) => m.id === "magnesium")).toBe(true);
  });

  it("extracts True TDEE after 14-21 days while excluding initial 5-7 day fluid shift even when optional sleepHours is omitted", () => {
    const state = createDefaultNutritionSystemState({
      sex: "male",
      age: 30,
      heightCm: 178,
      weightKg: 80,
      goal: "cut",
      goalPace: "moderate",
      directBodyFatPct: 18,
      bodyFatMethod: "direct",
    });

    const checkIns: CalibrationCheckIn[] = [];
    const startMs = Date.parse("2026-11-01");
    for (let day = 0; day <= 20; day++) {
      const dateIso = new Date(startMs + day * 86400000)
        .toISOString()
        .slice(0, 10);
      const weight =
        day < 6
          ? 80 - day * 0.3
          : 78.5 - ((day - 6) * 0.5) / 7;
      checkIns.push({
        id: `ci-${day}`,
        date: dateIso,
        morningWeightKg: Math.round(weight * 100) / 100,
        waistCm: day === 0 ? 88 : day === 20 ? 86.5 : null,
        caloriesLogged: 2100,
        adherencePct: 95,
        fastedMorningWeighIn: true,
        hydrationConsistent: true,
        sleepHours: null,
        hasSymptomsOrDisruption: false,
      });
    }

    state.checkIns = checkIns;
    state.calibration.programStartDate = "2026-11-01";
    state.calibration.lastComprehensiveReviewDate = "2026-10-01";
    state.calibration.weeksInDeficit = 9;

    const bodyComp = computeBodyComposition(state.profile);
    const energy = computeEnergyExpenditure(
      state.profile,
      bodyComp,
      state.weeklySchedule,
    );
    const macros = computeMacrosAndFiber(
      state.profile,
      bodyComp,
      energy,
      state.weeklySchedule,
      state.calibration,
    );
    const cal = computeCalibration(
      state.profile,
      energy,
      macros,
      checkIns,
      state.calibration,
      "2026-11-21",
    );

    expect(cal.excludedShiftDays).toBe(6);
    expect(cal.stability.isStable).toBe(true);
    expect(cal.trueTdeeReady).toBe(true);
    expect(cal.trueTdeeKcal).toBeGreaterThan(2550);
    expect(cal.trueTdeeKcal).toBeLessThan(2750);
    expect(cal.weightTrendKgPerWeek).toBeCloseTo(-0.5, 1);
    expect(cal.recommendedAdjustmentKcal).toBe(0);
    expect(cal.comprehensiveReviewDue).toBe(true);
    expect(cal.dietBreakRecommended).toBe(true);
  });

  it("gates medical consultation alerts to relevant calorie-deficit or medication/supplement contexts", () => {
    // Under-18 users ALWAYS trigger P1 medical consultation alert regardless of goal
    const bulkUnder18 = createDefaultNutritionSystemState({
      age: 16,
      goal: "bulk",
      medications: "",
    });
    const bulkComp = computeBodyComposition(bulkUnder18.profile);
    expect(bulkComp.medicalConsultationRequired).toBe(true);
    expect(bulkComp.medicalConsultationReasons).toContain("under_18");

    // Bulk WITH medications triggers warning specifically with medications reason
    const bulkWithMeds = createDefaultNutritionSystemState({
      age: 28,
      goal: "bulk",
      medications: "Levothyroxine",
    });
    const bulkMedsComp = computeBodyComposition(bulkWithMeds.profile);
    expect(bulkMedsComp.medicalConsultationRequired).toBe(true);
    expect(bulkMedsComp.medicalConsultationReasons).toContain("medications");

    // Healthy adult on focused/aggressive cut triggers aggressive_cut alert
    const focusedCut = createDefaultNutritionSystemState({
      age: 28,
      goal: "cut",
      goalPace: "aggressive",
      medications: "",
    });
    const focusedCutComp = computeBodyComposition(focusedCut.profile);
    expect(focusedCutComp.medicalConsultationRequired).toBe(true);
    expect(focusedCutComp.medicalConsultationReasons).toContain(
      "aggressive_cut",
    );

    // Healthy adult on moderate cut without meds or risk factors does NOT alert
    const moderateCut = createDefaultNutritionSystemState({
      age: 28,
      goal: "cut",
      goalPace: "moderate",
      medications: "",
    });
    expect(
      computeBodyComposition(moderateCut.profile).medicalConsultationRequired,
    ).toBe(false);

    // Selecting medical_condition triggers directly even on bulk without medications
    const medicalConditionBulk = createDefaultNutritionSystemState({
      age: 28,
      goal: "bulk",
      physiologicalStatus: "medical_condition",
      medications: "",
    });
    const medCondComp = computeBodyComposition(medicalConditionBulk.profile);
    expect(medCondComp.medicalConsultationRequired).toBe(true);
    expect(medCondComp.medicalConsultationReasons).toContain(
      "physiological_status",
    );
  });

  it("computes Tier 1 Standard BMR, activity TDEE, macro targets, and health risk checks", () => {
    const sedentaryState = createDefaultNutritionSystemState({
      sex: "male",
      age: 30,
      heightCm: 180,
      weightKg: 80,
      goal: "maintain",
      standardActivityLevel: "sedentary",
    });
    const extraState = createDefaultNutritionSystemState({
      ...sedentaryState.profile,
      standardActivityLevel: "extra",
    });

    const sedentarySummary = computeStandardTierSummary(sedentaryState.profile);
    const extraSummary = computeStandardTierSummary(extraState.profile);

    expect(sedentarySummary.bmrKcal).toBe(
      Math.round(calculateMifflinBmr("male", 80, 180, 30)),
    );
    expect(sedentarySummary.activityFactor).toBe(1.2);
    expect(sedentarySummary.tdeeKcal).toBe(
      Math.round(sedentarySummary.bmrKcal * 1.2),
    );
    expect(extraSummary.tdeeKcal).toBeGreaterThan(sedentarySummary.tdeeKcal);
    expect(sedentarySummary.targetCalories).toBe(sedentarySummary.tdeeKcal);
    expect(sedentarySummary.proteinGrams).toBeGreaterThan(0);
    expect(sedentarySummary.fatGrams).toBeGreaterThan(0);
    expect(sedentarySummary.carbsGrams).toBeGreaterThan(0);

    // Aggressive cut flags medical consultation in Tier 1 too
    const aggressiveCut = createDefaultNutritionSystemState({
      ...sedentaryState.profile,
      goal: "cut",
      goalPace: "aggressive",
    });
    expect(
      computeStandardTierSummary(aggressiveCut.profile)
        .medicalConsultationRequired,
    ).toBe(true);
  });

  it("computes Tier 2 Recommended BMR combination, work NEAT, exercise expenditure, and deficit", () => {
    const baseState = createRecommendedBaseState();
    const { bodyComp, summary: recSummary } = computeRecommendedPair(baseState);
    const expectedMifflin = Math.round(
      calculateMifflinBmr("male", 80, 178, 28),
    );
    const expectedKatch = Math.round(calculateKatchMcArdleBmr(bodyComp.lbmKg));
    const expectedCombinedBmr = Math.round(
      (expectedMifflin + expectedKatch) / 2,
    );
    expect(recSummary.combinedBmrKcal).toBe(expectedCombinedBmr);
    expect(recSummary.workNeatKcal).toBe(Math.round(expectedCombinedBmr * 0.2));
    expect(recSummary.exerciseDailyKcal).toBe(
      Math.round(210 * 1.0 * (80 / 70)),
    );
    expect(recSummary.tdeeKcal).toBe(
      expectedCombinedBmr +
        recSummary.workNeatKcal +
        recSummary.exerciseDailyKcal,
    );
    expect(recSummary.targetCalories).toBe(recSummary.tdeeKcal - 450);
    expect(recSummary.goalDeltaKcal).toBe(-450);
  });

  it("computes Tier 2 Recommended macros and derived body composition metrics", () => {
    const { bodyComp, summary: recSummary } = computeRecommendedPair(
      createRecommendedBaseState(),
    );
    expect(recSummary.proteinGrams).toBeGreaterThan(120);
    expect(recSummary.fatGrams).toBeGreaterThan(40);
    expect(recSummary.carbsGrams).toBeGreaterThan(80);
    expect(recSummary.fiberGrams).toBeGreaterThanOrEqual(25);
    expect(recSummary.saturatedCapGrams * 9).toBeLessThanOrEqual(
      recSummary.targetCalories * 0.1 + 1,
    );
    expect(recSummary.bmi).toBeCloseTo(80 / (1.78 * 1.78), 1);
    expect(recSummary.bmiCategoryKey).toBe("overweight");
    expect(recSummary.ffmi).toBeCloseTo(bodyComp.lbmKg / (1.78 * 1.78), 1);
    expect(recSummary.estimatedWeeklyWeightChangeKg).toBeCloseTo(
      (-450 * 7) / 7700,
      2,
    );
  });

  it("computes Tier 2 core micronutrients and handles exercise and eating habit variants", () => {
    const baseState = createRecommendedBaseState();
    const { summary: recSummary } = computeRecommendedPair(baseState);
    expect(recSummary.coreMicronutrients.length).toBeGreaterThanOrEqual(8);
    for (const id of ["iron", "zinc", "vitamin_d", "calcium"]) {
      expect(recSummary.coreMicronutrients.some((item) => item.id === id)).toBe(
        true,
      );
    }
    expect(recSummary.dietInsightKey).toContain("typical_mixed");

    const { summary: noExerciseSummary } = computeRecommendedPair({
      ...baseState,
      profile: { ...baseState.profile, doesExercise: false },
    });
    expect(noExerciseSummary.exerciseDailyKcal).toBe(0);
    expect(noExerciseSummary.tdeeKcal).toBeLessThan(recSummary.tdeeKcal);

    const { summary: veganSummary } = computeRecommendedPair({
      ...baseState,
      profile: { ...baseState.profile, currentEatingHabit: "vegan_plant" },
    });
    const veganIron = veganSummary.coreMicronutrients.find(
      (m) => m.id === "iron",
    );
    const regularIron = recSummary.coreMicronutrients.find(
      (m) => m.id === "iron",
    );
    expect(veganIron?.adjustedTarget).toBeGreaterThan(
      regularIron?.adjustedTarget ?? 0,
    );
  });

  it("scales Tier 2 work level and enforces safety calorie floors", () => {
    const baseState = createRecommendedBaseState();
    const { bodyComp, summary: recSummary } = computeRecommendedPair(baseState);
    const expectedCombinedBmr = Math.round(
      (Math.round(calculateMifflinBmr("male", 80, 178, 28)) +
        Math.round(calculateKatchMcArdleBmr(bodyComp.lbmKg))) /
        2,
    );
    const { summary: heavyWorkSummary } = computeRecommendedPair({
      ...baseState,
      profile: { ...baseState.profile, dailyWorkLevel: "heavy_physical" },
    });
    expect(heavyWorkSummary.workNeatKcal).toBe(
      Math.round(expectedCombinedBmr * 0.6),
    );
    expect(heavyWorkSummary.tdeeKcal).toBeGreaterThan(recSummary.tdeeKcal);

    const severeProfile = {
      ...baseState.profile,
      weightKg: 50,
      heightCm: 160,
      age: 60,
      directBodyFatPct: 15,
      dailyWorkLevel: "desk" as const,
      doesExercise: false,
      goal: "cut" as const,
      goalPace: "aggressive" as const,
    };
    const severeDeficitSummary = computeRecommendedTierSummary(
      severeProfile,
      computeBodyComposition(severeProfile),
    );
    expect(severeDeficitSummary.targetCalories).toBeGreaterThanOrEqual(1500);
  });

});
