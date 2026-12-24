import * as testHarness from "../__fixtures__/testHarness";
import { MealTime } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import { generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations";

describe("AI Recommendation Engine — Clinical, Drug & Life-Stage Alerts", () => {
  const buildGrapefruitMedicationInput = () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeRecommendationFood({
        id: "gf-1",
        name: "عصير جريب فروت",
        name_en: "Grapefruit Juice",
        name_ar: "عصير جريب فروت",
        category_id: 14,
        energy: 110,
        protein: 1,
        carbohydrate: 26,
        total_fat: 0,
        sugars_total: 22,
        fiber_total: 0,
        sodium: 5,
      }),
      testHarness.makeRecommendationFood({
        id: "bread-1",
        name: "خبز قمح",
        name_en: "Wheat Bread",
        name_ar: "خبز قمح",
        category_id: 17,
        energy: 180,
        protein: 6,
        carbohydrate: 34,
        total_fat: 2,
        fiber_total: 3,
        sodium: 280,
      }),
      testHarness.makeRecommendationFood({
        id: "pep-1",
        name: "ببروني",
        name_en: "Pepperoni Slices",
        name_ar: "ببروني",
        category_id: 5,
        energy: 210,
        protein: 10,
        carbohydrate: 1,
        total_fat: 18,
        fatty_acids: 7,
        sodium: 700,
      }),
      testHarness.makeRecommendationFood({
        id: "spin-1",
        name: "سبانخ",
        name_en: "Fresh Spinach",
        name_ar: "سبانخ",
        category_id: 11,
        energy: 25,
        protein: 3,
        carbohydrate: 4,
        total_fat: 0,
        fiber_total: 2,
        sodium: 70,
      }),
      testHarness.makeRecommendationFood({
        id: "soda-fl",
        name: "Sweet Soda",
        name_ar: "مشروب غازي",
        category_id: 14,
        energy: 150,
        protein: 0,
        carbohydrate: 39,
        total_fat: 0,
        sugars_total: 39,
        fiber_total: 0,
      }),
    ];
    return testHarness.buildInput(
      (state) => {
        state.profile.healthConditions =
          "fatty liver MASLD, حصوات الكلى kidney stones, celiac, lactose intolerance, osteoporosis, migraine, gallbladder stones";
        state.profile.medications =
          "atorvastatin, prednisone, omeprazole, metformin, amoxicillin antibiotic";
        state.profile.goal = "cut";
        state.profile.goalPace = "aggressive";
      },
      { meals, now: new Date("2026-12-18T15:00:00"), waterMl: 1200 },
    );
  };

  const grapefruitFoodImpacts = [
    {
      label: "grapefruit interaction",
      foodId: "gf-1",
      expectedKey: "aiRecommendation.foodImpacts.grapefruitDrugCaution",
    },
    {
      label: "celiac interaction",
      foodId: "bread-1",
      expectedKey: "aiRecommendation.foodImpacts.celiacGlutenCaution",
    },
    {
      label: "fatty-liver interaction",
      foodId: "soda-fl",
      expectedKey: "aiRecommendation.foodImpacts.fattyLiverFructoseCaution",
    },
    {
      label: "migraine interaction",
      foodId: "pep-1",
      expectedKey: "aiRecommendation.foodImpacts.migraineNitrateCaution",
    },
    {
      label: "kidney-stone interaction",
      foodId: "spin-1",
      expectedKey: "aiRecommendation.foodImpacts.kidneyStonesOxalateTip",
    },
  ];
  const medicationRecommendations = [
    { label: "celiac guidance", id: "celiac_gluten_alert" },
    { label: "fatty-liver guidance", id: "fatty_liver_care" },
    { label: "kidney-stone guidance", id: "kidney_stones_prevention" },
    { label: "lactose guidance", id: "lactose_calcium_care" },
    { label: "osteoporosis guidance", id: "osteoporosis_bone_care" },
    { label: "migraine guidance", id: "migraine_trigger_care" },
    { label: "gallbladder guidance", id: "gallbladder_care" },
    { label: "corticosteroid guidance", id: "corticosteroids_care" },
    { label: "PPI and metformin guidance", id: "ppi_metformin_b12_care" },
    { label: "antibiotic-spacing guidance", id: "antibiotics_spacing" },
  ];

  let grapefruitRecommendations: ReturnType<
    typeof generateStructuredAIRecommendation
  >[] = [];

  beforeAll(() => {
    testHarness.assertCleanInBothLanguages(
      buildGrapefruitMedicationInput(),
      (recommendation) => grapefruitRecommendations.push(recommendation),
    );
  });

  it("enforces pregnancy safety guardrails and renal bounds", () => {
    const rec = generateStructuredAIRecommendation(
      testHarness.buildInput((s) => {
        s.profile.sex = "female";
        s.profile.physiologicalStatus = "pregnant";
        s.profile.goal = "cut";
        s.profile.healthConditions = "CKD stage 2 kidney monitor";
      }),
      "en",
    );
    expect(rec.targetsSnapshot.caffeineLimitMg).toBe(200);
    expect(rec.targetsSnapshot.waterTargetMl).toBeGreaterThanOrEqual(2700);
    expect(rec.recommendations.some((r) => r.id === "pregnancy_support")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(true);
  });

  it("covers thyroid, GLP-1, warfarin, anemia, gout (non-CKD), GI/IBS Arabic names, PCOS, and dyslipidemia", () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeRecommendationFood({
        id: "fries-ar",
        name: "بطاطس مقلية",
        name_en: "Side Dish",
        name_ar: "بطاطس مقلية",
        category_id: 11,
        energy: 360,
        protein: 4,
        carbohydrate: 48,
        total_fat: 18,
        fatty_acids: 4,
        sodium: 340,
      }),
      testHarness.makeRecommendationFood({
        id: "liver-1",
        name: "Beef Liver",
        name_ar: "كبدة بقري",
        category_id: 5,
        energy: 220,
        protein: 28,
        carbohydrate: 5,
        total_fat: 6,
        sodium: 110,
      }),
    ];

    const input = testHarness.buildInput(
      (s) => {
        s.profile.healthConditions =
          "gout, anemia, IBS acid reflux, PCOS, high LDL cholesterol, hypothyroid";
        s.profile.medications = "levothyroxine, ozempic semaglutide, warfarin";
      },
      { meals, now: new Date("2026-12-18T14:30:00"), waterMl: 1800 },
    );

    testHarness.assertCleanInBothLanguages(input, (rec) => {
      expect(rec.clinicalFlags.gout).toBe(true);
      expect(rec.clinicalFlags.kidneyCaution).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(false);
      for (const id of [
        "gout_prevention",
        "thyroid_medication_timing",
        "glp1_nutrition_care",
        "warfarin_vitamin_k_consistency",
        "anemia_iron_absorption",
        "gi_reflux_ibs_timing",
        "pcos_metabolic_balance",
        "dyslipidemia_heart_habits",
      ]) {
        expect(rec.recommendations.some((r) => r.id === id)).toBe(true);
      }
      expect(rec.foodImpacts.find((f) => f.id === "liver-1")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.goutTriggerCaution",
      );
      expect(rec.foodImpacts.find((f) => f.id === "fries-ar")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.giIrritationCaution",
      );
    });
  });

  it("keeps kidney-stone bounds separate from CKD safety", () => {
    for (const recommendation of grapefruitRecommendations) {
      expect(recommendation.clinicalFlags.kidneyStones).toBe(true);
      expect(recommendation.clinicalFlags.kidneyCaution).toBe(false);
      expect(recommendation.targetsSnapshot.waterTargetMl).toBeGreaterThanOrEqual(2500);
      expect(
        recommendation.recommendations.some(
          (item) => item.id === "clinical_kidney_guard",
        ),
      ).toBe(false);
    }
  });

  it("prioritizes grapefruit medication guidance and keeps rapid-cut gallbladder copy", () => {
    for (const recommendation of grapefruitRecommendations) {
      expect(recommendation.recommendations[0].id).toBe("grapefruit_drug_alert");
      expect(
        recommendation.recommendations.find(
          (item) => item.id === "gallbladder_care",
        )?.body.key,
      ).toBe("aiRecommendation.recs.gallbladderRapidCutBody");
    }
  });

  it.each(medicationRecommendations)(
    "includes $label",
    ({ id }) => {
      for (const recommendation of grapefruitRecommendations) {
        expect(recommendation.recommendations.some((item) => item.id === id)).toBe(
          true,
        );
      }
    },
  );

  it.each(grapefruitFoodImpacts)(
    "maps $label to its clinical food impact",
    ({ foodId, expectedKey }) => {
      for (const recommendation of grapefruitRecommendations) {
        expect(
          recommendation.foodImpacts.find((food) => food.id === foodId)
            ?.personalImpact.key,
        ).toBe(expectedKey);
      }
    },
  );

  const lifeStageScenarios: {
    label: string;
    mutateState: (state: NutritionSystemState) => void;
    assert: (
      recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
    ) => void;
  }[] = [
    {
      label: "teen growth",
      mutateState: (state) => {
        state.profile.age = 16;
        state.profile.goal = "cut";
      },
      assert: (recommendation) => {
        expect(recommendation.targetsSnapshot.caffeineLimitMg).toBe(100);
        expect(recommendation.recommendations[0].id).toBe("teen_growth_safety");
      },
    },
    {
      label: "older adult with low energy",
      mutateState: (state) => {
        state.profile.age = 70;
        state.weeklySchedule.friday.executionLog.energyLevel = 2;
      },
      assert: (recommendation) => {
        expect(
          recommendation.recommendations.some(
            (item) => item.id === "older_adult_aging_care",
          ),
        ).toBe(true);
        expect(
          recommendation.recommendations.some(
            (item) => item.id === "low_energy_care",
          ),
        ).toBe(true);
      },
    },
    {
      label: "postpartum support",
      mutateState: (state) => {
        state.profile.sex = "female";
        state.profile.physiologicalStatus = "postpartum";
        state.profile.goal = "cut";
      },
      assert: (recommendation) => {
        expect(
          recommendation.recommendations.some(
            (item) => item.id === "postpartum_support",
          ),
        ).toBe(true);
      },
    },
  ];

  it.each(lifeStageScenarios)("applies $label safety rules", (scenario) => {
    const recommendation = generateStructuredAIRecommendation(
      testHarness.buildInput(scenario.mutateState),
      "en",
    );
    scenario.assert(recommendation);
  });

  const createWineMeals = () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Dinner] = [
      testHarness.makeRecommendationFood({
        id: "wine-1",
        name: "Red Wine",
        category_id: 14,
        energy: 125,
        protein: 0,
        carbohydrate: 4,
        total_fat: 0,
        alcohol: 14,
      }),
    ];
    return meals;
  };

  it("alerts against alcohol during pregnancy and preserves diabetes under-eating copy", () => {
    const recommendation = generateStructuredAIRecommendation(
      testHarness.buildInput(
        (state) => {
          state.profile.sex = "female";
          state.profile.physiologicalStatus = "pregnant";
          state.profile.healthConditions = "type 2 diabetes";
        },
        {
          meals: createWineMeals(),
          now: new Date("2026-12-18T20:00:00"),
          waterMl: 2000,
        },
      ),
      "ar",
    );
    expect(
      recommendation.recommendations.some(
        (item) => item.id === "alcohol_pregnant_alert",
      ),
    ).toBe(true);
    expect(
      recommendation.recommendations.some(
        (item) => item.id === "severe_undereating",
      ),
    ).toBe(true);
    expect(
      recommendation.recommendations.find(
        (item) => item.id === "severe_undereating",
      )?.body.key,
    ).toBe("aiRecommendation.recs.severeUndereatingDiabetesBody");
    expect(["alcohol_pregnant_alert", "severe_undereating"]).toContain(
      recommendation.recommendations[0].id,
    );
  });

  it("uses the recovery alcohol alert outside pregnancy", () => {
    const recommendation = generateStructuredAIRecommendation(
      testHarness.buildInput(undefined, {
        meals: createWineMeals(),
        now: new Date("2026-12-18T20:00:00"),
        waterMl: 2000,
      }),
      "en",
    );
    expect(
      recommendation.recommendations.some(
        (item) => item.id === "alcohol_recovery",
      ),
    ).toBe(true);
  });

  it("respects heart failure fluid cap, Ramadan fasting rhythm, and night-shift pacing", () => {
    const hfRec = generateStructuredAIRecommendation(
      testHarness.buildInput(
        (s) => {
          s.profile.healthConditions = "heart failure قصور القلب";
        },
        { now: new Date("2026-12-18T17:00:00"), waterMl: 800 },
      ),
      "en",
    );
    expect(hfRec.targetsSnapshot.waterTargetMl).toBeLessThanOrEqual(2000);
    expect(hfRec.recommendations[0].id).toBe("heart_failure_care");
    expect(hfRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);

    const ramadanRec = generateStructuredAIRecommendation(
      testHarness.buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.mealTimingNotes = "صيام رمضان - إفطار وسحور";
        },
        { now: new Date("2026-12-18T14:00:00"), waterMl: 0 },
      ),
      "ar",
    );
    expect(ramadanRec.recommendations.some((r) => r.id === "ramadan_fasting_guide")).toBe(true);
    expect(ramadanRec.recommendations.some((r) => r.id === "midday_missed_meals")).toBe(false);
    expect(ramadanRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);

    const shiftMeals = testHarness.createEmptyTestMeals();
    shiftMeals[MealTime.Dinner] = [
      testHarness.makeRecommendationFood({
        id: "shift-meal",
        name: "Chicken Rice Plate",
        category_id: 5,
        energy: 820,
        protein: 45,
        carbohydrate: 95,
        total_fat: 24,
        sodium: 650,
      }),
    ];
    const shiftRec = generateStructuredAIRecommendation(
      testHarness.buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.mealTimingNotes = "working night shift";
        },
        { meals: shiftMeals, now: new Date("2026-12-18T22:00:00"), waterMl: 2000 },
      ),
      "en",
    );
    expect(shiftRec.recommendations.some((r) => r.id === "night_shift_nutrition")).toBe(true);
    expect(shiftRec.recommendations.some((r) => r.id === "skipped_breakfast_pattern")).toBe(false);
    expect(shiftRec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
  });
});
