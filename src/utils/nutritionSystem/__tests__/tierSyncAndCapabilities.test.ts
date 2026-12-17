import {
  applyEventDrivenProfileSync,
  computeIntegratedNutritionPlan,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  DAYS_OF_WEEK,
  deriveProfileActivityFromSchedule,
  deriveStandardActivityFromTier2,
  deriveTier2FromStandardActivity,
  evaluateNutritionCapabilities,
  filterChangedProfilePatch,
} from "../index";
import type {
  CalibrationCheckIn,
  StandardActivityLevel,
} from "@/src/types/nutritionSystem";

describe("Event-Driven Bidirectional Sync & Value-Change Guards", () => {
  it("returns null from filterChangedProfilePatch when nextValue === currentValue", () => {
    const state = createDefaultNutritionSystemState();
    expect(
      filterChangedProfilePatch(state.profile, {
        weightKg: state.profile.weightKg,
        standardActivityLevel: state.profile.standardActivityLevel,
        foodSources: { ...state.profile.foodSources },
        circumferences: { ...state.profile.circumferences },
      }),
    ).toBeNull();

    const partial = filterChangedProfilePatch(state.profile, {
      weightKg: state.profile.weightKg,
      age: state.profile.age + 1,
    });
    expect(partial).toEqual({ age: state.profile.age + 1 });
  });

  it("maintains exact round-trip fixed points across all 5 Tier 1 activity levels without fabricating granular specifics", () => {
    const base = createDefaultNutritionSystemState({
      standardActivityLevel: "moderate",
    });

    const levels: StandardActivityLevel[] = [
      "sedentary",
      "light",
      "moderate",
      "very",
      "extra",
    ];

    for (const level of levels) {
      const tier2 = deriveTier2FromStandardActivity(level);
      expect(
        deriveStandardActivityFromTier2({
          ...tier2,
          exerciseType: "mixed",
        }),
      ).toBe(level);

      const synced = applyEventDrivenProfileSync(
        base.profile,
        base.weeklySchedule,
        { standardActivityLevel: level },
      );

      expect(synced.nextProfile.doesExercise).toBe(tier2.doesExercise);
      expect(synced.nextProfile.dailyWorkLevel).toBe(tier2.dailyWorkLevel);
      expect(synced.nextProfile.exerciseIntensity).toBe(tier2.exerciseIntensity);

      // Must NOT fabricate granular unentered circumferences, steps, sets, or duration
      expect(synced.nextProfile.circumferences).toEqual(base.profile.circumferences);
      for (const day of DAYS_OF_WEEK) {
        expect(synced.nextSchedule[day].nonExerciseSteps).toBeNull();
        expect(synced.nextSchedule[day].setsCount).toBeNull();
        expect(synced.nextSchedule[day].trainingDurationMinutes).toBeNull();
        expect(synced.nextSchedule[day].sportType).toBe("");
      }
    }
  });

  it("syncs Tier 2 exercise/work/diet to Tier 1 and Tier 3 atomically", () => {
    const base = createDefaultNutritionSystemState({
      standardActivityLevel: "moderate",
    });

    const syncedHeavy = applyEventDrivenProfileSync(
      base.profile,
      base.weeklySchedule,
      {
        doesExercise: true,
        dailyWorkLevel: "heavy_physical",
        exerciseIntensity: "very_heavy",
        currentEatingHabit: "vegan_plant",
      },
    );

    expect(syncedHeavy.nextProfile.standardActivityLevel).toBe("extra");
    expect(syncedHeavy.nextProfile.foodSources.dietaryPattern).toBe("vegan");
    expect(syncedHeavy.nextSchedule.saturday.workMovement).toBe("heavy_physical");
    expect(syncedHeavy.nextSchedule.saturday.exertionTier).toBe("high");

    const syncedSedentary = applyEventDrivenProfileSync(
      syncedHeavy.nextProfile,
      syncedHeavy.nextSchedule,
      {
        doesExercise: false,
        dailyWorkLevel: "desk",
        currentEatingHabit: "healthy_balanced",
      },
    );

    expect(syncedSedentary.nextProfile.standardActivityLevel).toBe("sedentary");
    expect(syncedSedentary.nextProfile.foodSources.dietaryPattern).toBe(
      "omnivore",
    );
    expect(syncedSedentary.nextSchedule.saturday.exertionTier).toBe("rest");
    expect(syncedSedentary.nextSchedule.saturday.workMovement).toBe("sedentary");
  });

  it("syncs Tier 3 weekly schedule changes back to Tier 2 and Tier 1", () => {
    const base = createDefaultNutritionSystemState({
      standardActivityLevel: "very",
      doesExercise: true,
      dailyWorkLevel: "moderate_active",
      exerciseIntensity: "heavy",
    });
    const restSchedule = { ...base.weeklySchedule };
    for (const day of DAYS_OF_WEEK) {
      restSchedule[day] = createDefaultDayScheduleEntry(day, {
        exertionTier: "rest",
        hasTraining: false,
        workMovement: "sedentary",
      });
    }

    const backPatch = deriveProfileActivityFromSchedule(
      base.profile,
      restSchedule,
    );
    expect(backPatch).toEqual({
      doesExercise: false,
      dailyWorkLevel: "desk",
      exerciseIntensity: "light",
      standardActivityLevel: "sedentary",
    });
  });
});

describe("Data-Driven Capability Unlocking & Progression Nudges", () => {
  it("keeps higher-tier precision locked when data is missing and unlocks immediately on Tier 1 when sufficient data exists", () => {
    const minimalState = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 30,
        heightCm: 178,
        weightKg: 78,
      },
      "2026-12-15",
      "standard",
    );
    const minimalPlan = computeIntegratedNutritionPlan(
      minimalState,
      "2026-12-15",
    );
    const minimalEval = evaluateNutritionCapabilities(
      minimalState,
      minimalPlan,
      "2026-12-15",
    );

    expect(minimalEval.unlockedCount).toBe(0);
    expect(minimalEval.progressionNudge).toBeNull();
    expect(
      minimalEval.lockedCapabilities.find(
        (c) => c.id === "body_composition_precision",
      )?.missingDataKeys,
    ).toEqual(["nutritionSystem.capabilities.missing.navyCircumferencesMale"]);

    // Entering direct body fat + waist + minimal sun immediately unlocks capabilities while still on Tier 1
    const enrichedState = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 30,
        heightCm: 178,
        weightKg: 78,
        bodyFatMethod: "direct",
        directBodyFatPct: 16,
        sunExposure: "minimal",
        circumferences: {
          neck: [null, null],
          waist: [82, null],
          hip: [null, null],
          chest: null,
          thigh: null,
        },
      },
      "2026-12-15",
      "standard",
    );
    const enrichedPlan = computeIntegratedNutritionPlan(
      enrichedState,
      "2026-12-15",
    );
    const enrichedEval = evaluateNutritionCapabilities(
      enrichedState,
      enrichedPlan,
      "2026-12-15",
    );

    const unlockedIds = enrichedEval.unlockedCapabilities.map((c) => c.id);
    expect(unlockedIds).toContain("body_composition_precision");
    expect(unlockedIds).toContain("central_adiposity_risk");
    expect(unlockedIds).toContain("precision_macros_and_fiber");
    expect(unlockedIds).toContain("hydration_and_bioavailability");
  });

  it("enforces Tier 1 -> Tier 2 progression criteria (required fields, >=6 days, >=3 adherent days) and handles sparse/tracked water & micros", () => {
    const startDate = "2026-12-01";
    const evalDate = "2026-12-08"; // 7 days active (>= 6)

    // 1. Missing required Tier 1 confirmation (healthStatusConfirmed: false) -> blocked even with adherent logs
    const incompleteTier1 = createDefaultNutritionSystemState(
      { healthStatusConfirmed: false },
      startDate,
      "standard",
    );
    const incompletePlan = computeIntegratedNutritionPlan(
      incompleteTier1,
      evalDate,
    );
    const buildAdherentLogs = (count: number, includeWater = false, waterMl = 2800) =>
      Array.from({ length: count }, (_, idx) => ({
        date: new Date(Date.parse(startDate) + idx * 86400000)
          .toISOString()
          .slice(0, 10),
        mealsCount: 3,
        calories: incompletePlan.standard.targetCalories,
        proteinGrams: incompletePlan.standard.proteinGrams,
        carbsGrams: incompletePlan.standard.carbsGrams,
        fatGrams: incompletePlan.standard.fatGrams,
        waterMl: includeWater ? waterMl : 0,
        hasMicronutrientData: false,
        micronutrientTotals: {},
      }));

    expect(
      evaluateNutritionCapabilities(incompleteTier1, incompletePlan, evalDate, {
        dailyLogs: buildAdherentLogs(3),
      }).progressionNudge,
    ).toBeNull();

    // 2. Complete Tier 1 fields, 5 days active (< 6) -> blocked
    const completeTier1TooSoon = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true },
      "2026-12-03",
      "standard",
    );
    const planSoon = computeIntegratedNutritionPlan(
      completeTier1TooSoon,
      evalDate,
    );
    expect(
      evaluateNutritionCapabilities(completeTier1TooSoon, planSoon, evalDate, {
        dailyLogs: buildAdherentLogs(3),
      }).progressionNudge,
    ).toBeNull();

    // 3. Complete Tier 1 fields, >= 6 days active, only 2 adherent days (< 3) -> blocked
    const completeTier1 = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true },
      startDate,
      "standard",
    );
    const planComplete = computeIntegratedNutritionPlan(completeTier1, evalDate);
    expect(
      evaluateNutritionCapabilities(completeTier1, planComplete, evalDate, {
        dailyLogs: buildAdherentLogs(2),
      }).progressionNudge,
    ).toBeNull();

    // 4. Complete Tier 1 fields, >= 6 days active, 3 adherent days (with absent water/micros fallback) -> triggers Tier 2 nudge
    const eligibleEval = evaluateNutritionCapabilities(
      completeTier1,
      planComplete,
      evalDate,
      { dailyLogs: buildAdherentLogs(3, false) },
    );
    expect(eligibleEval.adherence.tier1FieldsComplete).toBe(true);
    expect(eligibleEval.adherence.usageDaysCount).toBe(7);
    expect(eligibleEval.adherence.adherentDaysCount).toBe(3);
    expect(eligibleEval.progressionNudge?.targetTier).toBe("recommended");
    expect(eligibleEval.progressionNudge?.benefitsKeys).toHaveLength(3);
    expect(eligibleEval.progressionNudge?.prefillNoteKey).toBe(
      "nutritionSystem.capabilities.nudges.prefilledHint",
    );

    // 5. When water IS tracked and consistently below 80% target, adherence fails -> blocked
    const lowWaterEval = evaluateNutritionCapabilities(
      completeTier1,
      planComplete,
      evalDate,
      { dailyLogs: buildAdherentLogs(3, true, 900) },
    );
    expect(lowWaterEval.adherence.adherentDaysCount).toBe(0);
    expect(lowWaterEval.progressionNudge).toBeNull();

    // 6. When micronutrients ARE tracked and consistently low, adherence fails on Tier 2 / micro-unlocked profile
    const microLogsLow = buildAdherentLogs(3, true, 2800).map((log) => ({
      ...log,
      hasMicronutrientData: true,
      micronutrientTotals: {
        sodium: 100,
        potassium: 150,
        magnesium: 20,
        iron: 0.5,
        zinc: 0.5,
      },
    }));
    const microProfile = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true, sunExposure: "minimal" },
      startDate,
      "standard",
    );
    const microPlan = computeIntegratedNutritionPlan(microProfile, evalDate);
    expect(
      evaluateNutritionCapabilities(microProfile, microPlan, evalDate, {
        dailyLogs: microLogsLow,
      }).progressionNudge,
    ).toBeNull();
  });

  it("enforces Tier 2 -> Tier 3 criteria (Tier 2 fields, >=10 days, >=4 adherent days) and excludes direct-entry / early-switch users", () => {
    const startDate = "2026-11-25";
    const evalDate = "2026-12-08"; // 13 days active

    // 1. Tier 2 user who started in Tier 1 (eligible progression) but lacks real body fat % -> blocked
    const tier2MissingBf = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true },
      startDate,
      "recommended",
    );
    tier2MissingBf.progressionMeta = {
      initialTier: "standard",
      earlySwitchTier: null,
      dismissedNudges: {},
    };
    const planNoBf = computeIntegratedNutritionPlan(tier2MissingBf, evalDate);
    const tier2CheckIns: CalibrationCheckIn[] = Array.from(
      { length: 4 },
      (_, i) => ({
        id: `ci-${i}`,
        date: new Date(Date.parse(startDate) + i * 86400000)
          .toISOString()
          .slice(0, 10),
        morningWeightKg: 75,
        waistCm: null,
        caloriesLogged: planNoBf.recommended.targetCalories,
        adherencePct: 92,
        fastedMorningWeighIn: true,
        hydrationConsistent: true,
        sleepHours: 7.5,
        hasSymptomsOrDisruption: false,
      }),
    );
    tier2MissingBf.checkIns = tier2CheckIns;
    expect(
      evaluateNutritionCapabilities(tier2MissingBf, planNoBf, evalDate)
        .progressionNudge,
    ).toBeNull();

    // 2. With real body fat %, <10 days -> blocked; >=10 days + 3 adherent days -> blocked; >=10 days + 4 adherent days -> triggers Tier 3 nudge
    const tier2Complete = createDefaultNutritionSystemState(
      {
        healthStatusConfirmed: true,
        bodyFatMethod: "direct",
        directBodyFatPct: 15,
      },
      startDate,
      "recommended",
    );
    tier2Complete.progressionMeta = {
      initialTier: "standard",
      earlySwitchTier: null,
      dismissedNudges: {},
    };
    const planWithBf = computeIntegratedNutritionPlan(tier2Complete, evalDate);
    tier2Complete.checkIns = tier2CheckIns.map((c) => ({
      ...c,
      caloriesLogged: planWithBf.recommended.targetCalories,
    }));

    expect(
      evaluateNutritionCapabilities(tier2Complete, planWithBf, "2026-12-03")
        .progressionNudge,
    ).toBeNull();

    const threeAdherent = {
      ...tier2Complete,
      checkIns: tier2Complete.checkIns.slice(0, 3),
    };
    expect(
      evaluateNutritionCapabilities(threeAdherent, planWithBf, evalDate)
        .progressionNudge,
    ).toBeNull();

    const eligibleTier2Eval = evaluateNutritionCapabilities(
      tier2Complete,
      planWithBf,
      evalDate,
    );
    expect(eligibleTier2Eval.adherence.tier2FieldsComplete).toBe(true);
    expect(eligibleTier2Eval.adherence.usageDaysCount).toBe(13);
    expect(eligibleTier2Eval.adherence.adherentDaysCount).toBe(4);
    expect(eligibleTier2Eval.progressionNudge?.targetTier).toBe("advanced");

    // 3. Direct-entry Tier 2 or Tier 3 user -> NEVER shown upgrade nudges even with all fields & high adherence
    const directTier2 = {
      ...tier2Complete,
      progressionMeta: {
        initialTier: "recommended" as const,
        earlySwitchTier: null,
        dismissedNudges: {},
      },
    };
    expect(
      evaluateNutritionCapabilities(directTier2, planWithBf, evalDate)
        .progressionNudge,
    ).toBeNull();

    // 4. Early-switch user -> NEVER shown Tier 1->2 or Tier 2->3 prompts
    const earlySwitcher = {
      ...tier2Complete,
      progressionMeta: {
        initialTier: "standard" as const,
        earlySwitchTier: "recommended" as const,
        dismissedNudges: {},
      },
    };
    expect(
      evaluateNutritionCapabilities(earlySwitcher, planWithBf, evalDate)
        .progressionNudge,
    ).toBeNull();

    // 5. Tier 3 user -> NEVER shown upgrade prompt
    const tier3User = {
      ...tier2Complete,
      systemTier: "advanced" as const,
    };
    expect(
      evaluateNutritionCapabilities(tier3User, planWithBf, evalDate)
        .progressionNudge,
    ).toBeNull();

    // 6. Unlocks True TDEE capability directly on Tier 1 when 14+ days of check-ins exist
    const tier1WithCal = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true },
      "2026-11-20",
      "standard",
    );
    const startMs = Date.parse("2026-11-20");
    for (let day = 0; day <= 15; day++) {
      tier1WithCal.checkIns.push({
        id: `cal-${day}`,
        date: new Date(startMs + day * 86400000).toISOString().slice(0, 10),
        morningWeightKg: 78 - day * 0.05,
        waistCm: day === 0 || day === 15 ? 84 : null,
        caloriesLogged: 2200,
        adherencePct: 92,
        fastedMorningWeighIn: true,
        hydrationConsistent: true,
        sleepHours: 7.5,
        hasSymptomsOrDisruption: false,
      });
    }
    const planWithCal = computeIntegratedNutritionPlan(
      tier1WithCal,
      "2026-12-10",
    );
    const evalWithCal = evaluateNutritionCapabilities(
      tier1WithCal,
      planWithCal,
      "2026-12-10",
    );
    expect(
      evalWithCal.unlockedCapabilities.some(
        (c) => c.id === "true_tdee_calibration",
      ),
    ).toBe(true);
  });

  it("isolates supplement-only days from calorie adherence and Tier 1 -> Tier 2 progression thresholds", () => {
    const startDate = "2026-12-01";
    const evalDate = "2026-12-10"; // 9 days active
    const state = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true },
      startDate,
      "standard",
    );
    const plan = computeIntegratedNutritionPlan(state, evalDate);

    // 7 consecutive supplement-only days (zero regular food meals/calories)
    const supplementOnlyLogs = Array.from({ length: 7 }, (_, idx) => ({
      date: new Date(Date.parse(startDate) + idx * 86400000)
        .toISOString()
        .slice(0, 10),
      mealsCount: 0,
      foodMealsCount: 0,
      supplementEntriesCount: 2,
      hasSupplementData: true,
      hasFoodMicronutrientData: false,
      calories: 0,
      proteinGrams: 0,
      carbsGrams: 0,
      fatGrams: 0,
      waterMl: 0,
      hasMicronutrientData: true,
      micronutrientTotals: { vitamin_d: 50, magnesium: 200 },
      foodMicronutrientTotals: {},
      supplementMicronutrientTotals: { vitamin_d: 50, magnesium: 200 },
      supplementedNutrientIds: ["vitamin_d", "magnesium"],
    }));

    const evaluation = evaluateNutritionCapabilities(state, plan, evalDate, {
      dailyLogs: supplementOnlyLogs,
    });

    expect(evaluation.adherence.trackedDaysCount).toBe(0);
    expect(evaluation.adherence.adherentDaysCount).toBe(0);
    expect(evaluation.progressionNudge).toBeNull();
  });
});
