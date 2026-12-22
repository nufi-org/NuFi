import {
  clearSemanticParserCache,
  computeBodyComposition,
  computeIntegratedNutritionPlan,
  computeMacrosAndFiber,
  computeMicronutrients,
  computeMicronutrientsForLoad,
  computeRecommendedTierSummary,
  computeStandardTierSummary,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  DAYS_OF_WEEK,
  DRIS_VERSION,
  formatLocalIsoDate,
  getSemanticParserCacheStats,
  MAX_PARSER_CACHE_SIZE,
  parseNutritionText,
  SEMANTIC_PARSER_VERSION,
  classifySportTypeSemantic,
} from "../index";
import {
  detectLateCaffeineFromInputs,
  extractClinicalFlags,
} from "@/src/utils/aiRecommendations/contextExtractors";
import { resolveCircadianSchedule } from "@/src/utils/aiRecommendations/circadianProfile";
import { existsSync } from "fs";
import { resolve } from "path";

describe("Audit Wiring & Semantic Pipeline (T1-T8)", () => {
  beforeEach(() => {
    clearSemanticParserCache();
  });

  // T1: 7-day isolation by default + optional rebalance + no maxCarbIdx dump
  it("T1: isolates single-day missed/fasting overrides without distorting the other 6 days", () => {
    const baselineState = createDefaultNutritionSystemState({
      sex: "male",
      age: 28,
      heightCm: 178,
      weightKg: 78,
      goal: "maintain",
    });
    const baselinePlan = computeIntegratedNutritionPlan(baselineState);

    const overriddenState = createDefaultNutritionSystemState({
      sex: "male",
      age: 28,
      heightCm: 178,
      weightKg: 78,
      goal: "maintain",
    });
    overriddenState.weeklySchedule.monday = {
      ...createDefaultDayScheduleEntry("monday"),
      dayContextFlags: ["fasting"],
      executionLog: {
        ...createDefaultDayScheduleEntry("monday").executionLog,
        adherenceStatus: "missed",
      },
    };

    const isolatedPlan = computeIntegratedNutritionPlan(overriddenState);
    expect(isolatedPlan.macros.rebalanceMode).toBe("isolated");
    expect(isolatedPlan.macros.days.monday.isIsolatedOverride).toBe(true);

    // Other 6 days must match planned baseline exactly
    for (const day of DAYS_OF_WEEK) {
      if (day === "monday") continue;
      expect(isolatedPlan.macros.days[day].carbsGrams).toBe(
        baselinePlan.macros.days[day].carbsGrams,
      );
      expect(isolatedPlan.macros.days[day].targetKcal).toBe(
        baselinePlan.macros.days[day].targetKcal,
      );
      expect(isolatedPlan.macros.days[day].isIsolatedOverride).toBe(false);
    }

    // Explicit rebalance redistributes weekly carbs across the 7 days evenly
    const rebalancedState = {
      ...overriddenState,
      scheduleBaselineMode: "rebalanced" as const,
    };
    const rebalancedPlan = computeIntegratedNutritionPlan(rebalancedState);
    expect(rebalancedPlan.macros.rebalanceMode).toBe("rebalanced");
    const avgCarbs =
      DAYS_OF_WEEK.reduce(
        (sum, d) => sum + rebalancedPlan.macros.days[d].carbsGrams,
        0,
      ) / 7;
    expect(Math.round(avgCarbs)).toBe(
      rebalancedPlan.macros.weeklyAverageCarbsGrams,
    );
  });

  // T2: Double negation, typos, abbreviations, dialects (EN/AR/mixed)
  it("T2: handles double negations, typos, abbreviations, and EN/AR dialects while preserving raw_text & parser_version", () => {
    const rawSample = "T2D, no bp issues, مش بدون جلوتين، ramdan suh, dehydrted";
    const parsed = parseNutritionText(rawSample, {
      field: "adjustmentNotes",
    });

    expect(parsed.raw_text).toBe(rawSample);
    expect(parsed.parser_version).toBe(SEMANTIC_PARSER_VERSION);
    expect(parsed.activeCodes.diabetesOrInsulinResistance).toBe(true);
    expect(parsed.negatedCodes.hypertension).toBe(true);
    expect(parsed.activeCodes.hypertension).toBeUndefined();
    expect(parsed.activeCodes.ramadanFasting).toBe(true);
    expect(parsed.activeCodes.dehydrationSymptom).toBe(true);

    // Double negation flips back to affirmed
    const doubleNeg = parseNutritionText("not without reflux and ما أنكر دوخة");
    expect(doubleNeg.activeCodes.giRefluxOrIbs).toBe(true);
    expect(doubleNeg.activeCodes.dizzinessSymptom).toBe(true);

    // Allergy negation vs dairy-free exclusion
    const negAllergy = parseNutritionText("not allergic to peanuts");
    expect(negAllergy.negatedCodes.allergy_peanuts).toBe(true);
    expect(negAllergy.activeCodes.allergy_peanuts).toBeUndefined();

    const df = parseNutritionText("DF, خالي من الجلوتين");
    expect(df.activeCodes.allergy_dairy).toBe(true);
    expect(df.activeCodes.allergy_gluten).toBe(true);

    // Sport dialect/Arabic/typo classification
    expect(classifySportTypeSemantic("جري ماراثون")).toBe("endurance");
    expect(classifySportTypeSemantic("حديد")).toBe("resistance");
    expect(classifySportTypeSemantic("يوجا")).toBe("mobility");

    // Negation guard on caffeine & circadian notes
    const lateSchedule = resolveCircadianSchedule({
      scheduleNotesText: "I am not a night owl / ما أسهر",
    });
    expect(lateSchedule.tier).toBe("standard");
    expect(
      detectLateCaffeineFromInputs(
        {
          ...createDefaultDayScheduleEntry("monday"),
          executionLog: {
            ...createDefaultDayScheduleEntry("monday").executionLog,
            caffeineTiming: "no coffee at night / ما اشرب قهوة بليل",
          },
        },
        {
          breakfast: [],
          lunch: [],
          dinner: [],
          snack: [],
          quickMeal: [],
          preWorkout: [],
          postWorkout: [],
          drink: [],
          supplements: [],
          meal4: [],
          meal5: [],
          meal6: [],
        },
        null,
        "2026-12-22",
        false,
      ),
    ).toBe(false);
  });

  // T3: Plant iron 1.8x / zinc 1.5x with UL caps & drisVersion
  it("T3: applies IOM 1.8x iron and 1.5x zinc plant multipliers capped strictly at ULs", () => {
    const pregnantVegan = createDefaultNutritionSystemState({
      sex: "female",
      age: 29,
      physiologicalStatus: "pregnant",
      foodSources: {
        dietaryPattern: "vegan",
        proteinSources: ["legumes", "tofu"],
        fatSources: ["olive_oil", "nuts"],
        fiberSources: ["oats", "lentils"],
        notes: "",
      },
    });
    const adultMicros = computeMicronutrientsForLoad(pregnantVegan.profile, 75, {
      veganOverride: true,
    });
    expect(adultMicros.plantIronMultiplier).toBe(1.8);
    expect(adultMicros.plantZincMultiplier).toBe(1.5);
    expect(adultMicros.drisVersion).toBe(DRIS_VERSION);
    const iron = adultMicros.primaryExertion.find((m) => m.id === "iron")!;
    const zinc = adultMicros.primaryExertion.find((m) => m.id === "zinc")!;
    // 27 * 1.8 = 48.6 -> must cap at UL 45 mg
    expect(iron.adjustedTarget).toBe(45);
    expect(adultMicros.ironUlCapped).toBe(true);
    expect(zinc.adjustedTarget).toBeLessThanOrEqual(40);

    // Teen UL cap for zinc is 34 mg
    const teenVegan = createDefaultNutritionSystemState({
      sex: "male",
      age: 16,
      foodSources: {
        dietaryPattern: "vegan",
        proteinSources: ["legumes"],
        fatSources: ["nuts"],
        fiberSources: ["oats"],
        notes: "",
      },
    });
    const teenMicros = computeMicronutrients(
      teenVegan.profile,
      teenVegan.weeklySchedule,
    );
    const teenZinc = teenMicros.primaryExertion.find((m) => m.id === "zinc")!;
    expect(teenZinc.ul).toBe(34);
    expect(teenZinc.adjustedTarget).toBeLessThanOrEqual(34);
  });

  // T4: P1 guards override negative manualCalorieAdjustmentKcal in Tier 1, 2, 3
  it("T4: enforces P1 guards above manualCalorieAdjustmentKcal=-300 for pregnant, lactating, and minor users", () => {
    for (const patch of [
      { sex: "female" as const, age: 27, physiologicalStatus: "pregnant" as const, goal: "cut" as const },
      { sex: "female" as const, age: 29, physiologicalStatus: "lactating" as const, goal: "cut" as const },
      { sex: "male" as const, age: 16, physiologicalStatus: "standard" as const, goal: "cut" as const },
    ]) {
      const state = createDefaultNutritionSystemState(patch);
      state.calibration.manualCalorieAdjustmentKcal = -300;
      const bodyComp = computeBodyComposition(state.profile);
      expect(bodyComp.medicalConsultationRequired).toBe(true);

      const t1 = computeStandardTierSummary(state.profile, -300);
      expect(t1.safetyGuardOverrodeManualAdjustment).toBe(true);
      expect(t1.manualCalorieAdjustmentAppliedKcal).toBe(0);
      expect(t1.targetCalories).toBeGreaterThanOrEqual(t1.tdeeKcal);

      const t2 = computeRecommendedTierSummary(state.profile, bodyComp, -300);
      expect(t2.safetyGuardOverrodeManualAdjustment).toBe(true);
      expect(t2.manualCalorieAdjustmentAppliedKcal).toBe(0);
      expect(t2.targetCalories).toBeGreaterThanOrEqual(t2.tdeeKcal);

      const plan = computeIntegratedNutritionPlan(state);
      const t3 = computeMacrosAndFiber(
        state.profile,
        bodyComp,
        plan.energy,
        state.weeklySchedule,
        state.calibration,
      );
      expect(t3.safetyGuardOverrodeManualAdjustment).toBe(true);
      expect(t3.goalDeltaKcal).toBeGreaterThanOrEqual(0);
    }
  });

  // T5: Dead/orphaned input wiring + MicronutrientsSection.tsx intact
  it("T5: wires clinical/foodSources notes through parser and preserves MicronutrientsSection.tsx untouched", () => {
    const flags = extractClinicalFlags({
      healthConditions: "IBS and no diabetes",
      medications: "omeprazole",
      labResults: "low ferritin",
      physiologicalStatus: "standard",
      allergies: ["dairy"],
    });
    expect(flags.giRefluxOrIbs).toBe(true);
    expect(flags.diabetesOrInsulinResistance).toBe(false);
    expect(flags.ppiOrMetforminB12).toBe(true);
    expect(flags.anemiaOrLowIron).toBe(true);
    expect(flags.lactoseIntolerance).toBe(true);

    // Journal/shape notes do not alter calorie targets
    const base = createDefaultNutritionSystemState({ goal: "maintain" });
    const withJournal = createDefaultNutritionSystemState({
      goal: "maintain",
      visualAssessmentNotes: "Feeling leaner this week",
      performanceNotes: "Bench PR 100kg",
    });
    expect(computeIntegratedNutritionPlan(withJournal).macros.weeklyAverageTargetKcal).toBe(
      computeIntegratedNutritionPlan(base).macros.weeklyAverageTargetKcal,
    );

    const legacySectionPath = resolve(
      process.cwd(),
      "src/screens/nutritionSystem/components/MicronutrientsSection.tsx",
    );
    expect(existsSync(legacySectionPath)).toBe(true);
  });

  // T6: Bounded cache hit, version isolation, and disabled fallback
  it("T6: hits bounded cache on repeat query, isolates versions, and respects disabled flag", () => {
    const q = "lactose intolerance and mild fatigue";
    const first = parseNutritionText(q, { field: "healthConditions" });
    expect(first.cacheHit).toBe(false);

    const second = parseNutritionText(q, { field: "healthConditions" });
    expect(second.cacheHit).toBe(true);

    const bumped = parseNutritionText(q, {
      field: "healthConditions",
      parserVersion: "2099-01.v9",
    });
    expect(bumped.cacheHit).toBe(false);

    const disabled = parseNutritionText(q, {
      field: "healthConditions",
      enabled: false,
    });
    expect(disabled.source).toBe("disabled_fallback");
    expect(disabled.fallbackUsed).toBe(true);
    expect(disabled.signals).toHaveLength(0);

    // Cache stays bounded by MAX_PARSER_CACHE_SIZE
    for (let i = 0; i < MAX_PARSER_CACHE_SIZE + 25; i++) {
      parseNutritionText(`unique note entry number ${i} with bp`, {
        field: "general",
      });
    }
    const stats = getSemanticParserCacheStats();
    expect(stats.size).toBeLessThanOrEqual(MAX_PARSER_CACHE_SIZE);
  });

  // T7: Conflict precedence (P1 allergy / P2 halal vs swap/add request)
  it("T7: blocks silent overrides and emits needs_confirmation on P1/P2 conflicts", () => {
    const dairyConflict = parseNutritionText("swap for milk and add cheese", {
      field: "adjustmentNotes",
      activeAllergies: ["dairy"],
    });
    expect(dairyConflict.conflicts.length).toBeGreaterThan(0);
    expect(dairyConflict.conflicts[0].status).toBe("needs_confirmation");
    expect(dairyConflict.conflicts[0].precedence).toBe("P1");

    const halalConflict = parseNutritionText("add pork bacon to breakfast", {
      field: "mealTimingNotes",
      activeReligiousRules: ["halal"],
    });
    expect(halalConflict.conflicts.length).toBeGreaterThan(0);
    expect(halalConflict.conflicts[0].status).toBe("needs_confirmation");
    expect(halalConflict.conflicts[0].precedence).toBe("P2");
  });

  // T8: Default versioning, showDrinkShortcut persistence flag, and local ISO date format
  it("T8: preserves showDrinkShortcut=false, stamps versions, and formats local ISO dates cleanly", () => {
    const state = createDefaultNutritionSystemState({
      showDrinkShortcut: false,
    });
    expect(state.profile.showDrinkShortcut).toBe(false);
    expect(state.parserVersion).toBe(SEMANTIC_PARSER_VERSION);
    expect(state.drisVersion).toBe(DRIS_VERSION);
    expect(state.scheduleBaselineMode).toBe("isolated");

    const localIso = formatLocalIsoDate(new Date(2026, 11, 22, 0, 15, 0));
    expect(localIso).toBe("2026-12-22");
  });
});
