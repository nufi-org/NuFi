import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import {
  analyzeFoodLogHistory,
  classifyFoodQuality,
  evaluateFoodImpactForUser,
  extractFoodNutrients,
  summarizeFoodQuality,
  type FoodUserContext,
} from "../foodQualityAnalyzer";
import type {
  AnalyzedFoodImpact,
  ClinicalConditionFlags,
  ExtractedFoodNutrients,
  FoodReferenceLookupProvider,
  ResolvedSportContext,
} from "../types";

const makeFood = (overrides: Record<string, unknown> = {}): Food =>
  ({
    id: "food-1",
    name: "Sample food",
    name_en: "Sample food",
    name_ar: "طعام تجريبي",
    energy: 200,
    protein: 10,
    carbohydrate: 20,
    total_fat: 8,
    multiplier: 1,
    category_id: 1,
    wweia_category_number: 0,
    ...overrides,
  }) as unknown as Food;

const makeNutrients = (
  overrides: Partial<ExtractedFoodNutrients> = {},
): ExtractedFoodNutrients => ({
  calories: 200,
  protein: 10,
  carbs: 20,
  fat: 8,
  fiber: 2,
  sugars: 3,
  saturatedFat: 2,
  transFat: 0,
  sodiumMg: 120,
  potassiumMg: 200,
  ironMg: 1,
  calciumMg: 40,
  vitaminCMg: 5,
  vitaminDMcg: 0,
  caffeineMg: 0,
  alcoholG: 0,
  omega3G: 0,
  ...overrides,
});

const EMPTY_CLINICAL: ClinicalConditionFlags = {
  diabetesOrInsulinResistance: false,
  hypertension: false,
  dyslipidemia: false,
  anemiaOrLowIron: false,
  kidneyCaution: false,
  kidneyStones: false,
  gout: false,
  thyroid: false,
  giRefluxOrIbs: false,
  celiac: false,
  lactoseIntolerance: false,
  fattyLiver: false,
  osteoporosis: false,
  migraine: false,
  heartFailure: false,
  gallbladderCare: false,
  pcos: false,
  vitaminDLow: false,
  glp1Medication: false,
  warfarinOrAnticoagulant: false,
  corticosteroids: false,
  ppiOrMetforminB12: false,
  grapefruitSensitiveMed: false,
  antibiotics: false,
  hasAnyClinicalNote: false,
};

const EMPTY_SPORT: ResolvedSportContext = {
  hasTrainingToday: false,
  discipline: "none",
  sportLabel: null,
  targetMuscles: null,
  exertionTier: "rest",
  workoutTiming: "none",
  durationMinutes: 0,
  setsCount: 0,
  steps: 0,
  walkingMinutes: 0,
  adherenceStatus: "as_planned",
  dailySweatMinutes: 0,
};

const makeUserContext = (
  overrides: Partial<FoodUserContext> & {
    profileOverrides?: Record<string, unknown>;
  } = {},
): FoodUserContext => {
  const { profileOverrides, ...rest } = overrides;
  return {
    state: {
      profile: {
        goal: "maintain",
        physiologicalStatus: "none",
        sunExposure: "moderate",
        ...(profileOverrides ?? {}),
      },
    } as unknown as NutritionSystemState,
    clinical: EMPTY_CLINICAL,
    sport: EMPTY_SPORT,
    menstrualPhase: "not_applicable",
    poorSleep: false,
    lateCaffeine: false,
    ...rest,
  };
};

describe("foodQualityAnalyzer characterization tests", () => {
  describe("extractFoodNutrients", () => {
    test("extracts normal foods, missing/null/negative values, multiplier scaling, and USDA fallbacks", () => {
      const results = {
        normal: extractFoodNutrients(
          makeFood({
            multiplier: 1.5,
            fiber_total: 4,
            sugars_total: 6,
            fatty_acids: 5,
            sodium: 300,
            potassium: 450,
            iron: 2.5,
            calcium: 120,
            vitamin_c: 30,
            vitamin_d: 3,
            caffeine: 45,
            alcohol: 0,
          }),
        ),
        missingAndInvalid: extractFoodNutrients(
          makeFood({
            energy: undefined,
            protein: null,
            carbohydrate: -10,
            total_fat: Number.NaN,
            multiplier: 0,
            fiber_total: undefined,
            sugars_total: null,
            fatty_acids: undefined,
            sodium: "bad",
            additionalNutrients: [null, { id: "x", amount: 99 }, { id: 1093, amount: -5 }],
          }),
        ),
        fatAliasAndExtraFallbacks: extractFoodNutrients(
          makeFood({
            total_fat: undefined,
            fat: 12,
            multiplier: 2,
            additionalNutrients: [
              { id: 1079, amount: 3 },
              { id: 2033, amount: 9 },
              { id: 2000, value: 4 },
              { id: 1063, value: 8 },
              { id: 1258, amount: 2.5 },
              { id: 1257, amount: 0.4 },
              { id: 1093, amount: 150 },
              { id: 1093, value: 50 },
              { id: 1092, amount: 280 },
              { id: 1089, amount: 1.8 },
              { id: 1087, amount: 90 },
              { id: 1162, amount: 15 },
              { id: 1110, amount: 200 },
              { id: 1057, amount: 80 },
              { id: 1018, amount: 5 },
              { id: 1278, amount: 0.3 },
              { id: 1272, amount: 0.2 },
              { id: 1404, amount: 0.5 },
            ],
          }),
        ),
        vitD1111And1112: extractFoodNutrients(
          makeFood({
            vitamin_d: 0,
            additionalNutrients: [
              { id: 1111, amount: 1.2 },
              { id: 1112, amount: 0.8 },
              { id: 1110, amount: 400 },
            ],
          }),
        ),
        vitD1114Precedence: extractFoodNutrients(
          makeFood({
            vitamin_d: 0,
            additionalNutrients: [
              { id: 1114, amount: 4.5 },
              { id: 1111, amount: 10 },
            ],
          }),
        ),
        satFatCappedByTotalFat: extractFoodNutrients(
          makeFood({
            total_fat: 3,
            fatty_acids: 9,
          }),
        ),
        fiberAndSugarSecondaryIds: extractFoodNutrients(
          makeFood({
            additionalNutrients: [
              { id: 2033, amount: 5 },
              { id: 1063, amount: 7 },
            ],
          }),
        ),
      };
      expect(results).toMatchSnapshot();
    });
  });

  describe("classifyFoodQuality", () => {
    test("classifies supplements, external lookup, whole foods, UPF, context-dependent, unverified, and nutrient highlights", () => {
      const externalProvider: FoodReferenceLookupProvider = ({ name }) =>
        name.includes("ExternalUPF")
          ? {
              lookupStatus: "verified",
              novaGroup: 4,
              sourceName: "External Mock DB",
              sourceNoteKey: "aiRecommendation.foodReasons.ultraProcessedMatrix",
              isContextDependent: false,
            }
          : null;

      const cases = {
        supplement: classifyFoodQuality("Vitamin D3", 1, makeNutrients(), true),
        externalUpf: classifyFoodQuality(
          "ExternalUPF snack bar",
          25,
          makeNutrients({
            calories: 250,
            protein: 15,
            saturatedFat: 6,
            transFat: 0.8,
            sodiumMg: 650,
            sugars: 20,
          }),
          false,
          { referenceLookup: externalProvider },
        ),
        wholeApple: classifyFoodQuality(
          "Apples, raw",
          9,
          makeNutrients({
            calories: 95,
            protein: 0.5,
            fat: 0.3,
            fiber: 4.4,
            sugars: 19,
            saturatedFat: 0,
            sodiumMg: 2,
            potassiumMg: 195,
          }),
          false,
          { dataType: "foundation", fdcId: 171688 },
        ),
        wholeSalmon: classifyFoodQuality(
          "Salmon, cooked",
          15,
          makeNutrients({
            calories: 206,
            protein: 22,
            fat: 12,
            saturatedFat: 2.5,
            sodiumMg: 60,
            potassiumMg: 380,
            omega3G: 1.8,
            calciumMg: 90,
            ironMg: 2.4,
          }),
          false,
          { dataType: "foundation" },
        ),
        homemadeFriedPotato: classifyFoodQuality(
          "Homemade french fries",
          11,
          makeNutrients({
            calories: 280,
            protein: 3,
            fat: 14,
            saturatedFat: 2,
            sodiumMg: 180,
            potassiumMg: 420,
          }),
          false,
        ),
        sugaryDrink: classifyFoodQuality(
          "Orange juice drink",
          14,
          makeNutrients({
            calories: 140,
            protein: 0.5,
            fat: 0,
            fiber: 0.2,
            sugars: 26,
            saturatedFat: 0,
            sodiumMg: 10,
          }),
          false,
        ),
        highSodiumLowCal: classifyFoodQuality(
          "Instant broth",
          6,
          makeNutrients({
            calories: 120,
            protein: 3,
            sodiumMg: 420,
            alcoholG: 1,
          }),
          false,
        ),
        leanProteinLowGram: classifyFoodQuality(
          "Egg white",
          1,
          makeNutrients({
            calories: 52,
            protein: 8,
            fat: 0.2,
            saturatedFat: 0.1,
            sodiumMg: 160,
          }),
          false,
        ),
        moderateWholeGrain: classifyFoodQuality(
          "Whole grain oats",
          20,
          makeNutrients({
            calories: 150,
            protein: 5,
            fiber: 4,
            sodiumMg: 5,
          }),
          false,
        ),
        highSatFatWholeDairy: classifyFoodQuality(
          "Cheddar cheese",
          1,
          makeNutrients({
            calories: 200,
            protein: 12,
            fat: 16,
            saturatedFat: 9,
            sodiumMg: 310,
            calciumMg: 350,
          }),
          false,
        ),
        homemadeCreamy: classifyFoodQuality(
          "Creamy butter pasta",
          20,
          makeNutrients({
            calories: 400,
            protein: 10,
            fat: 20,
            saturatedFat: 8,
            sodiumMg: 300,
            potassiumMg: 250,
          }),
          false,
        ),
        unverifiedItem: classifyFoodQuality(
          "Mystery dish xyz123",
          undefined,
          makeNutrients({ calories: 250 }),
          false,
        ),
      };
      expect(cases).toMatchSnapshot();
    });
  });

  describe("evaluateFoodImpactForUser", () => {
    test("preserves clinical, physiological, sleep, sport, localization, and grounding parity", () => {
      const cases: Record<
        string,
        { food: Food; mealTime?: MealTime; ctx: FoodUserContext; language?: string }
      > = {
        supplement: {
          food: makeFood({ id: "sup-1", name: "Omega 3", name_en: "Omega 3", name_ar: "أوميجا 3", isSupplement: true, category_id: 25 }),
          ctx: makeUserContext(),
          language: "ar",
        },
        grapefruitMed: {
          food: makeFood({ id: "100", name_en: "Grapefruit, raw", name_ar: "جريب فروت" }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, grapefruitSensitiveMed: true } }),
        },
        celiacWheat: {
          food: makeFood({ id: "101", name_en: "Whole wheat bread", name_ar: "خبز قمح" }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, celiac: true } }),
        },
        celiacGlutenFree: {
          food: makeFood({ id: "102", name_en: "Gluten-free bread", name_ar: "خبز خالي من الجلوتين" }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, celiac: true } }),
        },
        pregnantCaffeine: {
          food: makeFood({ name_en: "Strong coffee", caffeine: 200 }),
          ctx: makeUserContext({ profileOverrides: { physiologicalStatus: "pregnant" } }),
        },
        kidneyLoad: {
          food: makeFood({ name_en: "Grilled steak", protein: 40, sodium: 200, potassium: 400 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, kidneyCaution: true } }),
        },
        hypertensionSodium: {
          food: makeFood({ name_en: "Salty soup", sodium: 520, food_source: "sr_legacy" }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, hypertension: true } }),
        },
        fattyLiverJuice: {
          food: makeFood({ name_en: "Sweet mango juice", sugars_total: 18, fiber_total: 0.2 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, fattyLiver: true } }),
        },
        diabetesSugar: {
          food: makeFood({ name_en: "White pastry", sugars_total: 16, fiber_total: 0.5 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, diabetesOrInsulinResistance: true } }),
        },
        migraineCured: {
          food: makeFood({ name_en: "Beef pepperoni", name_ar: "ببروني" }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, migraine: true } }),
        },
        dyslipidemiaSatFat: {
          food: makeFood({ name_en: "Butter croissant", total_fat: 15, fatty_acids: 7 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, dyslipidemia: true } }),
        },
        alcoholItem: {
          food: makeFood({ name_en: "Cooking sauce", alcohol: 3 }),
          ctx: makeUserContext(),
        },
        goutTrigger: {
          food: makeFood({ name_en: "Grilled beef liver", name_ar: "كبدة مشوية" }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, gout: true } }),
        },
        kidneyStonesOxalate: {
          food: makeFood({ name_en: "Fresh spinach", name_ar: "سبانخ", category_id: 11 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, kidneyStones: true } }),
        },
        giRefluxCaffeine: {
          food: makeFood({ name_en: "Espresso", caffeine: 95 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, giRefluxOrIbs: true } }),
        },
        dinnerCaffeine: {
          food: makeFood({ name_en: "Black tea", caffeine: 50 }),
          mealTime: MealTime.Dinner,
          ctx: makeUserContext(),
        },
        poorSleepUpfSugar: {
          food: makeFood({ name_en: "Coca Cola soda", sugars_total: 35, brandOwner: "Coca-Cola" }),
          ctx: makeUserContext({ poorSleep: true }),
        },
        cutLowSatiety: {
          food: makeFood({ name_en: "Creamy cake slice", energy: 420, protein: 4, fiber_total: 1 }),
          ctx: makeUserContext({ profileOverrides: { goal: "cut" } }),
        },
        workoutFuelEndurance: {
          food: makeFood({ name_en: "Energy gummy snack", carbohydrate: 32, total_fat: 1, fatty_acids: 0.2 }),
          ctx: makeUserContext({
            sport: { ...EMPTY_SPORT, hasTrainingToday: true, discipline: "endurance" },
          }),
        },
        anemiaIron: {
          food: makeFood({ name_en: "Lentils, cooked", category_id: 16, iron: 3.3, protein: 9 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, anemiaOrLowIron: true } }),
        },
        minimalSunVitD: {
          food: makeFood({ name_en: "Egg, whole, raw", category_id: 1, vitamin_d: 2.5 }),
          ctx: makeUserContext({ profileOverrides: { sunExposure: "minimal" } }),
        },
        trainingProteinRecovery: {
          food: makeFood({ name_en: "Chicken breast, raw", category_id: 5, protein: 24, total_fat: 3, fatty_acids: 1 }),
          ctx: makeUserContext({
            sport: { ...EMPTY_SPORT, hasTrainingToday: true, discipline: "resistance" },
          }),
        },
        diabetesFiberPositive: {
          food: makeFood({ name_en: "Black beans, cooked", category_id: 16, fiber_total: 7, protein: 8 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, diabetesOrInsulinResistance: true } }),
        },
        hypertensionPotassium: {
          food: makeFood({ name_en: "Avocado, raw", category_id: 9, potassium: 485, sodium: 7 }),
          ctx: makeUserContext({ clinical: { ...EMPTY_CLINICAL, hypertension: true } }),
        },
        cottageCheeseHighProtein: {
          food: makeFood({ name_en: "Cottage cheese", name_ar: "جبن قريش", category_id: 1, protein: 14, fdc_id: 173417 }),
          ctx: makeUserContext(),
        },
        cottageCheeseLowProtein: {
          food: makeFood({ name_en: "Cottage cheese", name_ar: "جبن قريش", category_id: 1, protein: 6, fdcId: 173417 }),
          ctx: makeUserContext(),
        },
        wholeApplePositive: {
          food: makeFood({ name_en: "Apples, raw", name_ar: "تفاح", category_id: 9, protein: 0.3, sodium: 1, potassium: 107, brand_owner: "Local" }),
          ctx: makeUserContext(),
          language: "ar",
        },
      };

      const outputs = Object.fromEntries(
        Object.entries(cases).map(([key, c]) => [
          key,
          evaluateFoodImpactForUser(c.food, c.mealTime ?? MealTime.Lunch, c.ctx, c.language),
        ]),
      );
      expect(outputs).toMatchSnapshot();
    });
  });

  describe("summarizeFoodQuality", () => {
    const makeAnalyzed = (
      overrides: Omit<Partial<AnalyzedFoodImpact>, "nutrients"> & {
        nutrients?: Partial<ExtractedFoodNutrients>;
      },
    ): AnalyzedFoodImpact => {
      const { nutrients, ...rest } = overrides;
      return {
        id: "a",
        name: "Item",
        mealTime: MealTime.Lunch,
        qualityTier: "balanced_moderate",
        impactTone: "neutral",
        lookupStatus: "verified",
        groundingStatus: "verified",
        novaGroup: 2,
        lookupSource: null,
        lookupNoteRef: { key: "k" },
        nutrients: makeNutrients(nutrients),
        qualityReasons: [],
        personalImpact: { key: "p" },
        ...rest,
      } as AnalyzedFoodImpact;
    };

    test("aggregates empty, supplements-only, mixed tiers, intrinsic sugar exclusion, and largest-remainder rounding", () => {
      expect({
        empty: summarizeFoodQuality([]),
        supplementsOnly: summarizeFoodQuality([
          makeAnalyzed({ id: "s1", qualityTier: "supplement" }),
        ]),
        allUnverified: summarizeFoodQuality([
          makeAnalyzed({ id: "u1", qualityTier: "unverified", groundingStatus: "unverified", nutrients: { calories: 333 } }),
        ]),
        ambiguousOnly: summarizeFoodQuality([
          makeAnalyzed({ id: "c1", qualityTier: "context_dependent", groundingStatus: "ambiguous", nutrients: { calories: 250 } }),
        ]),
        mixedLargestRemainder: summarizeFoodQuality([
          makeAnalyzed({ id: "w1", qualityTier: "whole_nutrient_dense", categoryId: 9, nutrients: { calories: 100, sugars: 15, fiber: 3, potassiumMg: 300, omega3G: 0.4 } }),
          makeAnalyzed({ id: "w2", qualityTier: "whole_nutrient_dense", categoryId: 11, nutrients: { calories: 100, sugars: 5, fiber: 4, sodiumMg: 20 } }),
          makeAnalyzed({ id: "m1", qualityTier: "balanced_moderate", categoryId: 20, nutrients: { calories: 100, sugars: 10, saturatedFat: 2, sodiumMg: 150 } }),
          makeAnalyzed({ id: "cd1", qualityTier: "context_dependent", categoryId: 1, nutrients: { calories: 100, sugars: 3, saturatedFat: 3 } }),
          makeAnalyzed({ id: "pc1", qualityTier: "processed_caution", categoryId: 18, nutrients: { calories: 100, sugars: 8, transFat: 0.3, sodiumMg: 250 } }),
          makeAnalyzed({ id: "up1", qualityTier: "ultra_processed_limit", categoryId: 25, nutrients: { calories: 100, sugars: 12, saturatedFat: 4, transFat: 0.5, sodiumMg: 400, caffeineMg: 50, alcoholG: 2.3 } }),
          makeAnalyzed({ id: "uv1", qualityTier: "unverified", groundingStatus: "low_confidence", categoryId: 22, nutrients: { calories: 100 } }),
          makeAnalyzed({ id: "sup1", qualityTier: "supplement", nutrients: { calories: 50, omega3G: 1 } }),
        ]),
        zeroCalories: summarizeFoodQuality([
          makeAnalyzed({ id: "z1", qualityTier: "whole_nutrient_dense", nutrients: { calories: 0, caffeineMg: 80 } }),
        ]),
      }).toMatchSnapshot();
    });
  });

  describe("analyzeFoodLogHistory", () => {
    const makeEntry = (overrides: Partial<FoodLogHistoryEntry>): FoodLogHistoryEntry =>
      ({
        foodId: "f-1",
        name: "Apple",
        name_en: "Apple",
        name_ar: "تفاح",
        categoryId: 9,
        day: "2026-12-20",
        timestamp: "2026-12-20T10:00:00.000Z",
        ...overrides,
      }) as unknown as FoodLogHistoryEntry;

    test("covers empty, out-of-window, balanced, low-produce, high-processed, Arabic labels, and fish detection", () => {
      expect({
        empty: analyzeFoodLogHistory([], "2026-12-23"),
        outsideWindow: analyzeFoodLogHistory(
          [makeEntry({ day: "2026-12-01", timestamp: "2026-12-01T10:00:00.000Z" })],
          "2026-12-23",
        ),
        balancedWithFishAndRepeatedAr: analyzeFoodLogHistory(
          [
            makeEntry({ foodId: "f-apple", name_en: "Apple", name_ar: "تفاح", categoryId: 9, day: "2026-12-20" }),
            makeEntry({ foodId: "f-apple", name_en: "Apple", name_ar: "تفاح", categoryId: 9, day: "2026-12-21" }),
            makeEntry({ foodId: "f-apple", name_en: "Apple", name_ar: "تفاح", categoryId: 9, day: "2026-12-22" }),
            makeEntry({ foodId: "f-salmon", name_en: "Salmon, cooked", name_ar: "سلمون", categoryId: 15, day: undefined, timestamp: "2026-12-23T12:00:00.000Z" }),
            makeEntry({ foodId: "f-oats", name_en: "Oats", name_ar: "شوفان", categoryId: 20, day: "2026-12-23" }),
            makeEntry({ foodId: "f-old", name_en: "Old", name_ar: "قديم", categoryId: 20, day: "2026-12-08" }),
          ],
          "2026-12-23T18:00:00.000Z",
          "ar",
        ),
        lowProduce: analyzeFoodLogHistory(
          [
            makeEntry({ foodId: "f-rice", name_en: "White rice", name_ar: "أرز أبيض", categoryId: 20, day: "2026-12-20" }),
            makeEntry({ foodId: "f-chicken", name_en: "Chicken breast", name_ar: "صدر دجاج", categoryId: 5, day: "2026-12-21" }),
            makeEntry({ foodId: "f-egg", name_en: "Egg", name_ar: "بيض", categoryId: 1, day: "2026-12-22" }),
          ],
          "2026-12-23",
          "en",
        ),
        highProcessed: analyzeFoodLogHistory(
          [
            makeEntry({ foodId: "u-1", name_en: "Coca-Cola soda", name_ar: "كوكا كولا", categoryId: 14, day: "2026-12-20" }),
            makeEntry({ foodId: "u-2", name_en: "Potato chips", name_ar: "شيبس", categoryId: 25, day: "2026-12-21" }),
            makeEntry({ foodId: "f-1", name_en: "Apple", name_ar: "تفاح", categoryId: 9, day: "2026-12-22" }),
          ],
          "2026-12-23",
          "en",
        ),
      }).toMatchSnapshot();
    });
  });
});
