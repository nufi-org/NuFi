import { MealTime, type Food } from "@/src/screens/home/types";
import Storage from "@/src/storage";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  MAX_SINGLE_WATER_ENTRY_ML,
  parseWaterEntries,
} from "@/src/store/nutritionSystemStore/storageParsersAndSignals";
import {
  extractClinicalFlags,
  resolveSportContext,
} from "@/src/utils/aiRecommendations/contextExtractors/clinicalAndSportContext";
import { normalizeInput } from "@/src/utils/aiRecommendations/inputs";
import { runMealAnalysisStage } from "@/src/utils/aiRecommendations/stages/mealAnalysisStage";
import { addWater, fetchWater } from "@/src/utils/services/waterService";
import { resolveActiveDailyTargets } from "../activeTargets";
import { evaluateMedicalRiskContext } from "../bodyComposition";
import {
  summarizeProfileAndScheduleContext,
  summarizeWeeklyScheduleState,
} from "../calibrationEngine";
import { evaluateNutritionCapabilities } from "../capabilities";
import {
  computeIntegratedNutritionPlan,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
} from "../index";
import { distributeAcrossMeals } from "../macroDistribution";
import { analyzeMicronutrients } from "../micronutrientAnalysis/analyzerPipeline";
import { computeMicronutrients } from "../micronutrientsModel";
import {
  MAX_VERBATIM_USER_TEXT_LENGTH,
  parseNutritionText,
  sanitizeVerbatimUserText,
} from "../semanticParser";
import { applyEventDrivenProfileSync } from "../tierSync";

const findMicro = (
  items: { id: string; adjustedTarget: number; baseDri: number; ul: number | null; ulScope?: string }[],
  id: string,
) => {
  const found = items.find((item) => item.id === id);
  if (!found) throw new Error(`Missing micronutrient ${id}`);
  return found;
};

function makeCustomSlotFood(id: string, name: string): Food {
  return {
    id,
    foodName: name,
    energy: 300,
    protein: 20,
    carbohydrate: 30,
    total_fat: 10,
    fiber_total: 4,
    multiplier: 1,
    category_description: "",
    main_food_description: "",
    lowResImage: "",
  } as unknown as Food;
}

function createCustomOrderState() {
  return createDefaultNutritionSystemState(
    { mealsPerDay: 4, mainMealOrder: ["meal_4", "breakfast", "lunch", "dinner"] },
    "2026-12-01",
    "advanced",
  );
}

function buildCustomSlotInput(
  state: ReturnType<typeof createCustomOrderState>,
  plan: ReturnType<typeof computeIntegratedNutritionPlan>,
  microAnalysis: ReturnType<typeof analyzeMicronutrients>,
) {
  return normalizeInput({
    date: "2026-12-10",
    now: new Date("2026-12-10T18:00:00Z"),
    timezone: "UTC",
    timeVerified: true,
    meals: {
      [MealTime.Breakfast]: [makeCustomSlotFood("f-b", "Eggs")],
      [MealTime.Lunch]: [],
      [MealTime.Dinner]: [],
      [MealTime.Meal4]: [makeCustomSlotFood("f-m4", "Oats")],
      [MealTime.Meal5]: [],
      [MealTime.Meal6]: [],
      [MealTime.Snack]: [],
      [MealTime.QuickMeal]: [],
      [MealTime.PreWorkout]: [],
      [MealTime.PostWorkout]: [],
      [MealTime.Drink]: [],
      [MealTime.Supplements]: [],
    },
    waterMl: 1500,
    foodHistory: [],
    nutritionState: state,
    nutritionPlan: plan,
    micronutrientAnalysis: microAnalysis,
  });
}

describe("Integrated Nutrition wiring, dual-channel fallback & advisor regression", () => {
  describe("Free-text dual-channel fallback", () => {
    it("preserves verbatim text, strips control chars, bounds length, and emits explicit unmapped cues", () => {
      const sanitized = sanitizeVerbatimUserText("hello\u0000world\u0007 😊");
      expect(sanitized.text).toBe("helloworld 😊");
      expect(sanitized.truncated).toBe(false);

      const longText = "a".repeat(MAX_VERBATIM_USER_TEXT_LENGTH + 250);
      const bounded = sanitizeVerbatimUserText(longText);
      expect(bounded.truncated).toBe(true);
      expect(bounded.text.length).toBe(MAX_VERBATIM_USER_TEXT_LENGTH);

      const unmappedMedical = parseNutritionText("zxq rare syndrm xyzzy 42", {
        field: "healthConditions",
      });
      expect(unmappedMedical.raw_text).toBe("zxq rare syndrm xyzzy 42");
      expect(unmappedMedical.fallbackUsed).toBe(true);
      expect(unmappedMedical.hasAmbiguousCues).toBe(true);
      expect(unmappedMedical.status).toBe("needs_confirmation");
      expect(unmappedMedical.confidence).toBe(0);
      expect(
        unmappedMedical.signals.some((s) => s.code === "unmapped_medical_context"),
      ).toBe(true);
      expect(unmappedMedical.unmappedTextCues?.length).toBeGreaterThan(0);

      const partialMedical = parseNutritionText(
        "diabetes, completely unseen weird syndrome",
        { field: "healthConditions" },
      );
      expect(partialMedical.activeCodes.diabetesOrInsulinResistance).toBe(true);
      expect(partialMedical.hasAmbiguousCues).toBe(true);
      expect(partialMedical.status).toBe("needs_confirmation");
      expect(
        partialMedical.unmappedTextCues?.some(
          (c) => c.kind === "partial_unmapped",
        ),
      ).toBe(true);

      const unmappedAppearance = parseNutritionText("feels kinda boxy today", {
        field: "visualAssessmentNotes",
      });
      expect(unmappedAppearance.raw_text).toBe("feels kinda boxy today");
      expect(unmappedAppearance.fallbackUsed).toBe(true);
      expect(unmappedAppearance.status).toBe("fallback");
    });

    it("extracts visual and performance cues into calibration review context without mutating calories", () => {
      const state = createDefaultNutritionSystemState(
        {
          weightKg: 78,
          heightCm: 178,
          age: 29,
          sex: "male",
          visualAssessmentNotes: "waist feels leaner and better symmetry",
          performanceNotes: "bench press hit new PR, slight knee soreness",
          healthConditions: "unfamiliar rare issue xyz",
        },
        "2026-12-01",
        "advanced",
      );
      const baselineState = {
        ...state,
        profile: {
          ...state.profile,
          visualAssessmentNotes: "",
          performanceNotes: "",
          healthConditions: "",
        },
      };

      const withNotesPlan = computeIntegratedNutritionPlan(state, "2026-12-10");
      const baselinePlan = computeIntegratedNutritionPlan(
        baselineState,
        "2026-12-10",
      );
      expect(withNotesPlan.macros.weeklyAverageTargetKcal).toBe(
        baselinePlan.macros.weeklyAverageTargetKcal,
      );

      const review = summarizeProfileAndScheduleContext(
        state.profile,
        state.weeklySchedule,
      );
      expect(review.visualAssessmentNotesVerbatim).toBe(
        "waist feels leaner and better symmetry",
      );
      expect(review.performanceNotesVerbatim).toBe(
        "bench press hit new PR, slight knee soreness",
      );
      expect(review.bodyAppearanceCues.length).toBeGreaterThan(0);
      expect(review.performanceCues.length).toBeGreaterThan(0);
      expect(review.hasUnmappedContext).toBe(true);
      expect(review.unmappedTextCues.length).toBeGreaterThan(0);

      const scheduleWithNotes = {
        ...state.weeklySchedule,
        monday: createDefaultDayScheduleEntry("monday", {
          executionLog: {
            ...state.weeklySchedule.monday.executionLog,
            adjustmentNotes: "unmapped slang note zzzq",
            headachesOrSymptoms: "migraine after late coffee",
          },
        }),
      };
      const schedSummary = summarizeWeeklyScheduleState(scheduleWithNotes);
      expect(schedSummary.unmappedNotesCount).toBeGreaterThan(0);
      expect(schedSummary.medicalCueDaysCount).toBeGreaterThan(0);
    });

    it("gates medical consultation and micronutrient review on unmapped medical free-text", () => {
      const state = createDefaultNutritionSystemState(
        {
          sex: "male",
          age: 29,
          heightCm: 178,
          weightKg: 76,
          goal: "maintain",
          physiologicalStatus: "standard",
          healthConditions: "unrecognized rare condition zx9",
        },
        "2026-12-01",
        "advanced",
      );
      const risk = evaluateMedicalRiskContext(state.profile);
      expect(risk.medicalConsultationRequired).toBe(true);
      expect(risk.medicalConsultationReasons).toContain("unmapped_medical_context");

      const microAnalysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        referenceTodayIso: "2026-12-10",
      });
      expect(microAnalysis.requiresMedicalReview).toBe(true);
      expect(microAnalysis.hasUnmappedUserContext).toBe(true);
      expect(microAnalysis.unmappedMedicalCuesCount).toBeGreaterThan(0);
    });

    it("never wipes user-authored text during reverse-sync across Levels 1–3", () => {
      const base = createDefaultNutritionSystemState(
        {
          visualAssessmentNotes: "Keep my exact Arabic ملاحظة",
          performanceNotes: "PR deadlift 180kg",
          healthConditions: "mild unknown buzz",
          medications: "custom med X",
          labResults: "ferritin pending",
        },
        "2026-12-01",
        "advanced",
      );
      const sync = applyEventDrivenProfileSync(base.profile, base.weeklySchedule, {
        standardActivityLevel: "very",
      });
      expect(sync.nextProfile.visualAssessmentNotes).toBe(
        "Keep my exact Arabic ملاحظة",
      );
      expect(sync.nextProfile.performanceNotes).toBe("PR deadlift 180kg");
      expect(sync.nextProfile.healthConditions).toBe("mild unknown buzz");
      expect(sync.nextProfile.medications).toBe("custom med X");
      expect(sync.nextProfile.labResults).toBe("ferritin pending");
    });
  });

  describe("Sport-driven micronutrients, UL boundaries & Level 1–3 sync", () => {
    it("shifts weekly micronutrients based on scheduled sportType, respects sodium CDRR and supplemental-only magnesium UL", () => {
      const baseState = createDefaultNutritionSystemState(
        {
          sex: "male",
          age: 28,
          heightCm: 178,
          weightKg: 75,
          doesExercise: true,
          exerciseType: "mixed",
          exerciseIntensity: "moderate",
        },
        "2026-12-01",
        "advanced",
      );

      const enduranceSchedule = { ...baseState.weeklySchedule };
      const resistanceSchedule = { ...baseState.weeklySchedule };
      const restSchedule = { ...baseState.weeklySchedule };
      for (const day of ["monday", "wednesday", "friday"] as const) {
        enduranceSchedule[day] = createDefaultDayScheduleEntry(day, {
          hasTraining: true,
          exertionTier: "high",
          sportType: "marathon running",
          trainingDurationMinutes: 90,
          workMovement: "heavy_physical",
        });
        resistanceSchedule[day] = createDefaultDayScheduleEntry(day, {
          hasTraining: true,
          exertionTier: "moderate",
          sportType: "strength weightlifting",
          trainingDurationMinutes: 60,
          workMovement: "sedentary",
        });
        restSchedule[day] = createDefaultDayScheduleEntry(day, {
          hasTraining: false,
          exertionTier: "rest",
          workMovement: "sedentary",
        });
      }

      const enduranceMicros = computeMicronutrients(
        baseState.profile,
        enduranceSchedule,
      );
      const resistanceMicros = computeMicronutrients(
        baseState.profile,
        resistanceSchedule,
      );
      const restMicros = computeMicronutrients(baseState.profile, restSchedule);

      const endNa = findMicro(enduranceMicros.primaryExertion, "sodium");
      const resNa = findMicro(resistanceMicros.primaryExertion, "sodium");
      const restNa = findMicro(restMicros.primaryExertion, "sodium");
      expect(endNa.adjustedTarget).toBeGreaterThan(restNa.adjustedTarget);
      expect(endNa.adjustedTarget).toBeLessThanOrEqual(2300);
      expect(endNa.adjustedTarget).toBeGreaterThanOrEqual(resNa.adjustedTarget);

      const endMg = findMicro(enduranceMicros.primaryExertion, "magnesium");
      expect(endMg.ul).toBe(350);
      expect(endMg.ulScope).toBe("supplement_or_fortified");
      // Food-based magnesium target can exceed the supplemental-only 350 mg UL safely
      expect(endMg.adjustedTarget).toBeGreaterThan(350);

      const endFe = findMicro(enduranceMicros.primaryExertion, "iron");
      const restFe = findMicro(restMicros.primaryExertion, "iron");
      expect(endFe.adjustedTarget).toBeGreaterThan(restFe.adjustedTarget);
      expect(endFe.adjustedTarget).toBeLessThanOrEqual(45);
    });

    it("reconciles Tier 1 unlocked precision macros to Tier 1 targetCalories and honors explicit dailyWaterTargetMl", () => {
      const state = createDefaultNutritionSystemState(
        {
          sex: "male",
          age: 30,
          heightCm: 180,
          weightKg: 82,
          goal: "cut",
          goalPace: "moderate",
          standardActivityLevel: "very",
          dailyWaterTargetMl: 3400,
          sunExposure: "minimal",
        },
        "2026-12-01",
        "standard",
      );
      const plan = computeIntegratedNutritionPlan(state, "2026-12-10");
      const evalRes = evaluateNutritionCapabilities(state, plan, "2026-12-10");
      const targets = resolveActiveDailyTargets(state, plan, "2026-12-10", evalRes);

      expect(targets.hydrationTargetMl).toBe(3400);
      const macroKcal =
        targets.proteinGrams * 4 + targets.carbsGrams * 4 + targets.fatGrams * 9;
      expect(Math.abs(macroKcal - targets.targetCalories)).toBeLessThanOrEqual(15);
    });

    it("recomputes plan.micronutrients in store when day sportType changes", () => {
      useNutritionSystemStore.getState().resetAll();
      useNutritionSystemStore.getState().updateDaySchedule("monday", {
        exertionTier: "high",
        hasTraining: true,
        sportType: "cycling",
        trainingDurationMinutes: 90,
      });
      const cyclingSodium = findMicro(
        useNutritionSystemStore.getState().plan.micronutrients.primaryExertion,
        "sodium",
      ).adjustedTarget;

      useNutritionSystemStore.getState().updateDaySchedule("monday", {
        sportType: "yoga",
        trainingDurationMinutes: 30,
      });
      const yogaSodium = findMicro(
        useNutritionSystemStore.getState().plan.micronutrients.primaryExertion,
        "sodium",
      ).adjustedTarget;
      expect(cyclingSodium).toBeGreaterThanOrEqual(yogaSodium);
    });
  });

  describe("Hydration guards", () => {
    it("deduplicates repeated entries and ignores negative or corrupt >5000ml single entries", async () => {
      const dayTotals = new Map<string, number>();
      const parsed = parseWaterEntries(
        [
          {
            id: "dup-1",
            day: "2026-12-10",
            consumedAt: "2026-12-10T09:00:00Z",
            ml: 500,
          },
          {
            id: "dup-1",
            day: "2026-12-10",
            consumedAt: "2026-12-10T09:00:00Z",
            ml: 500,
          },
          {
            day: "2026-12-10",
            consumedAt: "2026-12-10T10:00:00Z",
            ml: 20000,
          },
          {
            day: "2026-12-10",
            consumedAt: "2026-12-10T11:00:00Z",
            ml: -300,
          },
          {
            day: "2026-12-10",
            consumedAt: "2026-12-10T12:00:00Z",
            ml: 750,
          },
        ],
        "2026-12-10",
        (d, ml) => dayTotals.set(d, (dayTotals.get(d) ?? 0) + ml),
      );
      expect(parsed.todayWaterMl).toBe(1250);
      expect(parsed.waterEntriesCount).toBe(2);
      expect(dayTotals.get("2026-12-10")).toBe(1250);

      Storage.setItem("WATER_INTAKES", "[]");
      await expect(
        addWater({ amount: MAX_SINGLE_WATER_ENTRY_ML + 1000 }),
      ).rejects.toThrow();
      const added = await addWater({
        amount: 600,
        consumedAt: "2026-12-10T14:00:00Z",
      });
      expect(added.daily_total).toBe(600);
      expect(added.daily_intakes[0].id).toBeTruthy();
      const fetched = await fetchWater("2026-12-10");
      expect(fetched.daily_total).toBe(600);
    });
  });

  describe("Custom meal slots (6+ and slot before breakfast)", () => {
    it("preserves arbitrary 7-slot custom order in distributeAcrossMeals and mealAnalysisStage", () => {
      const customOrder = [
        "meal_4",
        "breakfast",
        "lunch",
        "meal_5",
        "dinner",
        "meal_6",
        "snack",
      ];
      const slices = distributeAcrossMeals({
        mealsPerDay: 7,
        orderedSlotIds: customOrder,
        proteinGrams: 175,
        fatGrams: 70,
        carbsGrams: 280,
        fiberGrams: 35,
        hasTraining: true,
        workoutTiming: "morning",
      });
      expect(slices).toHaveLength(7);
      expect(slices.map((s) => s.slotId)).toEqual(customOrder);
      expect(slices.reduce((sum, s) => sum + s.proteinGrams, 0)).toBe(175);

      const state = createCustomOrderState();
      const plan = computeIntegratedNutritionPlan(state, "2026-12-10");
      const microAnalysis = analyzeMicronutrients({
        state,
        plan,
        isoDate: "2026-12-10",
        referenceTodayIso: "2026-12-10",
      });
      const input = buildCustomSlotInput(state, plan, microAnalysis);
      const stage = runMealAnalysisStage(input);
      expect(stage.configuredMainSlots[0]).toBe(MealTime.Meal4);
      expect(stage.foodImpacts[0].mealTime).toBe(MealTime.Meal4);
      expect(stage.foodImpacts[1].mealTime).toBe(MealTime.Breakfast);
    });
  });

  describe("Nutrition Advisor alignment & legacy compatibility", () => {
    it("respects semanticEnabled=false in clinical extraction, maps mobility to light, and surfaces unmapped text cues", () => {
      const state = createDefaultNutritionSystemState(
        {
          doesExercise: true,
          exerciseType: "mobility",
          exerciseIntensity: "moderate",
          dailyWorkLevel: "desk",
          healthConditions: "no diabetes, mysterious unseen syndrome",
        },
        "2026-12-01",
        "recommended",
      );
      const sport = resolveSportContext(state, undefined, 25);
      expect(sport.exertionTier).toBe("light");
      expect(sport.steps).toBe(4000);

      // Negated diabetes should be ignored when semantic parsing is enabled
      const semanticOn = extractClinicalFlags(state.profile, true);
      expect(semanticOn.diabetesOrInsulinResistance).toBe(false);
      // Disabled semantic parsing falls back to raw regex
      const semanticOff = extractClinicalFlags(state.profile, false);
      expect(semanticOff.diabetesOrInsulinResistance).toBe(true);

      const plan = computeIntegratedNutritionPlan(state, "2026-12-10");
      const microAnalysis = analyzeMicronutrients({
        state,
        plan,
        isoDate: "2026-12-10",
        referenceTodayIso: "2026-12-10",
      });
      const normalized = normalizeInput({
        date: "2026-12-10",
        now: new Date("2026-12-10T12:00:00Z"),
        timezone: "UTC",
        timeVerified: true,
        meals: {
          [MealTime.Breakfast]: [],
          [MealTime.Lunch]: [],
          [MealTime.Dinner]: [],
          [MealTime.Meal4]: [],
          [MealTime.Meal5]: [],
          [MealTime.Meal6]: [],
          [MealTime.Snack]: [],
          [MealTime.QuickMeal]: [],
          [MealTime.PreWorkout]: [],
          [MealTime.PostWorkout]: [],
          [MealTime.Drink]: [],
          [MealTime.Supplements]: [],
        },
        waterMl: 1000,
        foodHistory: [],
        nutritionState: state,
        nutritionPlan: plan,
        micronutrientAnalysis: microAnalysis,
      });
      expect(normalized.unmappedInputs).toContain("unmapped_text:healthConditions");
      expect(normalized.unmappedInputs).toContain("ambiguous_medical_text");
      expect(
        normalized.unresolvedConflicts.some(
          (c) => c.code === "unmapped_healthConditions" && c.precedence === "P1",
        ),
      ).toBe(true);
    });
  });
});
