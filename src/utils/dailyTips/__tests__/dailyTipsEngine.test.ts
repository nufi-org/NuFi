import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import { createDefaultNutritionSystemState } from "@/src/utils/nutritionSystem";
import { generatePersonalizedDailyTips } from "../dailyTipsEngine";

const makeFood = (
  overrides: Partial<Food> & { name: string; fat?: number },
): Food => ({
  id: overrides.id ?? overrides.name,
  multiplier: 1,
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  carbohydrate: overrides.carbohydrate ?? 20,
  category_description: "",
  cholesterol: 0,
  energy: overrides.energy ?? 150,
  fatty_acids: 0,
  fiber_total: 0,
  foodName: overrides.foodName ?? overrides.name,
  name: overrides.name,
  name_en: overrides.name_en ?? overrides.name,
  name_ar: overrides.name_ar ?? "",
  food_code: overrides.food_code ?? "1",
  highResImage: "",
  imageName: "",
  iron: overrides.iron ?? 0,
  lowResImage: "",
  magnesium: 0,
  main_food_description: overrides.main_food_description ?? overrides.name,
  main_food_description_ar: overrides.main_food_description_ar ?? "",
  phosphorus: 0,
  potassium: 0,
  protein: overrides.protein ?? 5,
  selenium: 0,
  sodium: 0,
  sugars_total: 0,
  total_fat: overrides.total_fat ?? 4,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 0,
  wweia_category_number: 0,
  zinc: 0,
  ...(overrides.fat !== undefined ? { fat: overrides.fat } : {}),
});

const baseState = (): NutritionSystemState => {
  const s = createDefaultNutritionSystemState();
  return {
    ...s,
    profile: {
      ...s.profile,
      age: 30,
      goal: "maintain",
      mealsPerDay: 3,
      takesSupplements: false,
      healthConditions: "",
      medications: "",
      labResults: "",
      foodSources: {
        ...s.profile.foodSources,
        dietaryPattern: "omnivore",
      },
    },
  };
};

describe("generatePersonalizedDailyTips", () => {
  it("prioritizes iron-tea separation when user logs coffee and iron-rich meal", () => {
    const state = baseState();
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: state,
      meals: {
        breakfast: [
          makeFood({
            name: "Black Coffee",
            energy: 5,
            carbohydrate: 0,
            total_fat: 0,
            protein: 0,
          }),
        ],
        lunch: [
          makeFood({
            name: "Lentil Soup",
            name_ar: "شوربة عدس",
            energy: 230,
            protein: 14,
            carbohydrate: 38,
            total_fat: 3,
          }),
        ],
      },
      maxTips: 5,
    });

    expect(tips[0]?.id).toBe("iron_vitamin_c_tea_gap");
    expect(tips[0]?.whyRef.key).toBe("dailyTips.why.teaWithIronLogged");
  });

  it("hides supplement-specific tips when takesSupplements is false", () => {
    const state = baseState();
    state.profile.takesSupplements = false;
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T09:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 10,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("alternate_day_iron");
    expect(ids).not.toContain("vitamin_d_with_fat");
  });

  it("shows alternate-day iron and vitamin D fat pairing when takesSupplements is true with anemia/low vit D", () => {
    const state = baseState();
    state.profile.takesSupplements = true;
    state.profile.healthConditions = "iron deficiency anemia";
    state.profile.labResults = "vitamin D low";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T08:30:00"),
      nutritionState: state,
      meals: {},
      maxTips: 6,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("alternate_day_iron");
    expect(ids).toContain("vitamin_d_with_fat");
  });

  it("detects Arabic food names for cooked rice, broccoli, and tomato synergies", () => {
    const state = baseState();
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T14:00:00"),
      nutritionState: state,
      meals: {
        lunch: [
          makeFood({
            name: "أرز أبيض",
            name_en: "",
            name_ar: "أرز أبيض",
            carbohydrate: 45,
          }),
          makeFood({
            name: "بروكلي مسلوق",
            name_en: "",
            name_ar: "بروكلي مسلوق",
            carbohydrate: 6,
          }),
          makeFood({
            name: "طماطم",
            name_en: "",
            name_ar: "طماطم",
            carbohydrate: 4,
          }),
        ],
      },
      maxTips: 6,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("broccoli_mustard_myrosinase");
    expect(ids).toContain("resistant_starch_cooling");
    expect(ids).toContain("tomato_olive_oil_lycopene");
  });

  it("reacts to vegan foodSources pattern and recommends soaking/iron/broccoli", () => {
    const state = baseState();
    state.profile.foodSources.dietaryPattern = "vegan";
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T13:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 10,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("iron_vitamin_c_tea_gap");
    expect(ids).toContain("soak_legumes_phytate");
    expect(ids).toContain("broccoli_mustard_myrosinase");
  });

  it("blocks pre-meal 500ml water loading for heart failure patients", () => {
    const state = baseState();
    state.profile.goal = "cut";
    state.profile.healthConditions = "heart failure";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 20,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("pre_meal_water_loading");
  });

  it("blocks pre-sleep protein for users with GERD/reflux", () => {
    const state = baseState();
    state.profile.goal = "bulk";
    state.profile.healthConditions = "GERD acid reflux";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T21:30:00"),
      nutritionState: state,
      meals: {},
      maxTips: 20,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("pre_sleep_slow_protein");
    expect(ids).toContain("dinner_bedtime_gap");
  });

  it("omits real-time time-sensitive prompts on past days", () => {
    const state = baseState();
    state.profile.goal = "cut";
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now: new Date("2026-12-19T17:00:00"),
      nutritionState: state,
      meals: {
        breakfast: [makeFood({ name: "Coffee" })],
      },
      maxTips: 20,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("post_meal_light_walk");
    expect(ids).not.toContain("caffeine_sleep_cutoff");
    expect(ids).not.toContain("pre_meal_water_loading");
  });

  it("passes user mealsPerDay into protein pacing tip", () => {
    const state = baseState();
    state.profile.mealsPerDay = 4;
    state.profile.goal = "bulk";
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T08:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 10,
    });

    const pacing = tips.find((t) => t.id === "even_protein_pacing");
    expect(pacing).toBeDefined();
    expect(pacing?.titleRef.params?.meals).toBe(4);
    expect(pacing?.bodyRef.params?.meals).toBe(4);
  });

  it("recognizes fat fallback and reordered first main meal protein for protein pacing", () => {
    const state = baseState();
    state.profile.mealsPerDay = 4;
    state.profile.mainMealOrder = [
      MealTime.Meal4,
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
    ];
    state.profile.takesSupplements = true;
    state.profile.labResults = "vitamin D low";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T09:00:00"),
      nutritionState: state,
      meals: {
        meal_4: [
          makeFood({
            name: "Eggs & Avocado",
            protein: 28,
            total_fat: 0,
            fat: 14,
            energy: 280,
          }),
        ],
        lunch: [
          makeFood({
            name: "Chicken Rice",
            protein: 35,
            total_fat: 6,
            energy: 420,
          }),
        ],
      },
      maxTips: 10,
    });

    const vitD = tips.find((t) => t.id === "vitamin_d_with_fat");
    expect(vitD).toBeDefined();
    expect(vitD?.whyRef.key).toBe("dailyTips.why.vitDLowProfile");

    const pacing = tips.find((t) => t.id === "even_protein_pacing");
    expect(pacing).toBeDefined();
    expect(pacing?.whyRef.key).not.toBe("dailyTips.why.lowBreakfastProtein");

    const sixMealState = baseState();
    sixMealState.profile.mealsPerDay = 6;
    const eveningTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T20:00:00"),
      nutritionState: sixMealState,
      meals: {
        meal_6: [
          makeFood({
            name: "Grilled Salmon",
            protein: 32,
            total_fat: 0,
            fat: 14,
            energy: 310,
          }),
        ],
      },
      maxTips: 10,
    });
    const walkTip = eveningTips.find((t) => t.id === "post_meal_light_walk");
    expect(walkTip?.whyRef.key).toBe("dailyTips.why.dinnerLogged");
  });
});
