import { MealTime } from "@/src/screens/home/types";
import type { AIRecommendation } from "@/src/utils/aiRecommendations";

const mockFetchMeals = jest.fn();
const mockFetchWater = jest.fn();
const mockReadMeals = jest.fn(() => []);
const mockGenerateStructured = jest.fn();
const mockLocalizeRecommendation = jest.fn();
const mockBuildFallback = jest.fn();
const mockAnalyzeMicronutrients = jest.fn((..._args: unknown[]) => ({}));
const mockReadAppUsageSignals = jest.fn(() => ({ dailyLogs: {} }));
const mockGetEffectiveHistory = jest.fn((..._args: unknown[]) => []);

let mockStoreState: {
  state: {
    profile: {
      mealsPerDay: number;
      mainMealOrder: string[];
      showWorkoutMeals: boolean;
      showDrinkShortcut: boolean;
    };
  };
  plan: { standard: { targetCalories: number } };
} = {
  state: {
    profile: {
      mealsPerDay: 3,
      mainMealOrder: ["breakfast", "lunch", "dinner"],
      showWorkoutMeals: false,
      showDrinkShortcut: true,
    },
  },
  plan: { standard: { targetCalories: 2000 } },
};

jest.mock("./mealsService", () => ({
  fetchMeals: (...args: unknown[]) => mockFetchMeals(...args),
  readMeals: () => mockReadMeals(),
}));

jest.mock("./waterService", () => ({
  fetchWater: (...args: unknown[]) => mockFetchWater(...args),
}));

jest.mock("@/src/utils/foodSearchHistory", () => ({
  getEffectiveFoodLogHistory: (...args: unknown[]) =>
    mockGetEffectiveHistory(...args),
}));

jest.mock("@/src/utils/nutritionSystem", () => ({
  analyzeMicronutrients: (...args: unknown[]) =>
    mockAnalyzeMicronutrients(...args),
  formatLocalDateKey: (date: Date) => date.toISOString().slice(0, 10),
  resolveActiveDailyTargets: () => ({
    targetCalories: 2000,
    hydrationTargetMl: 2500,
  }),
  resolveConfiguredMainMealSlots: () => ["breakfast", "lunch", "dinner"],
  normalizeLiveSlots: (slots: string[]) => slots,
  buildLiveMealSnapshot: (input: unknown) => input,
  buildAdvisorContextFromSnapshot: (snapshot: unknown) => snapshot,
}));

jest.mock("@/src/screens/addMeal/mealRoutingStore", () => ({
  loadAddMealRoutingPreferences: () => ({}),
  getPostSaveMovesCount: () => 0,
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => mockStoreState,
  },
  readAppUsageSignalsFromStorage: () => mockReadAppUsageSignals(),
}));

jest.mock("@/src/i18n", () => ({
  __esModule: true,
  default: {
    language: "en",
    t: (key: string) => key,
    getFixedT: () => (key: string) => key,
  },
}));

jest.mock("@/src/utils/aiRecommendations", () => ({
  generateStructuredAIRecommendation: (...args: unknown[]) =>
    mockGenerateStructured(...args),
  localizeAIRecommendation: (...args: unknown[]) =>
    mockLocalizeRecommendation(...args),
  buildDeterministicAdvisorFallback: (...args: unknown[]) =>
    mockBuildFallback(...args),
}));

import { fetchAiRecommendation } from "./aiRecommendationService";

const emptyMeals = (): Record<MealTime, unknown[]> => ({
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
});

const completeStructuredPayload = {
  date: "2026-04-10",
  commentsRef: { key: "advisor.comments" },
  sequenceFactRef: { key: "advisor.sequence" },
  suggestionsRef: { key: "advisor.suggestions" },
  extraCommentRefs: [],
  activeScenarios: [],
  foodImpacts: [],
  diagnostics: {},
  historyInsights: {},
  sportContext: {},
};

const localizedSuccessResult = {
  date: "2026-04-10",
  comments: "Balanced day so far.",
  suggestions: "Add a serving of vegetables.",
  "healthiness-point": 82,
} as unknown as AIRecommendation;

const fallbackResult = {
  date: "2026-04-10",
  comments: "Fallback guidance",
  suggestions: "Retry later.",
  "healthiness-point": 50,
} as unknown as AIRecommendation;

describe("aiRecommendationService", () => {
  const fixedNow = new Date("2026-04-10T10:00:00.000Z");

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchMeals.mockResolvedValue(emptyMeals());
    mockFetchWater.mockResolvedValue({
      date: "2026-04-10",
      daily_intakes: [],
      daily_total: 500,
    });
    mockGenerateStructured.mockReturnValue(completeStructuredPayload);
    mockLocalizeRecommendation.mockReturnValue(localizedSuccessResult);
    mockBuildFallback.mockReturnValue(fallbackResult);
    mockStoreState = {
      state: {
        profile: {
          mealsPerDay: 3,
          mainMealOrder: ["breakfast", "lunch", "dinner"],
          showWorkoutMeals: false,
          showDrinkShortcut: true,
        },
      },
      plan: { standard: { targetCalories: 2000 } },
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns localized recommendation on a valid complete response", async () => {
    const result = await fetchAiRecommendation("2026-04-10", {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });

    expect(result).toBe(localizedSuccessResult);
    expect(mockGenerateStructured).toHaveBeenCalledTimes(1);
    expect(mockLocalizeRecommendation).toHaveBeenCalledTimes(1);
    expect(mockBuildFallback).not.toHaveBeenCalled();
  });

  it("returns cached recommendation for identical inputs and invalidates on input change or TTL expiration", async () => {
    const date = "2026-04-11";
    const nowSpy = jest.spyOn(Date, "now");
    const baseMs = Date.parse("2026-04-11T10:00:00.000Z");
    nowSpy.mockReturnValue(baseMs);

    const first = await fetchAiRecommendation(date, {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });
    const second = await fetchAiRecommendation(date, {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });

    expect(second).toBe(first);
    expect(mockGenerateStructured).toHaveBeenCalledTimes(1);

    // Expire TTL (> 5 minutes)
    nowSpy.mockReturnValue(baseMs + 5 * 60 * 1000 + 1);
    await fetchAiRecommendation(date, {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });
    expect(mockGenerateStructured).toHaveBeenCalledTimes(2);

    // Change input (water total)
    mockFetchWater.mockResolvedValue({
      date,
      daily_intakes: [{ ml: 250 }],
      daily_total: 750,
    });
    await fetchAiRecommendation(date, {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });
    expect(mockGenerateStructured).toHaveBeenCalledTimes(3);
  });

  it("returns deterministic fallback when request generation or fetch fails", async () => {
    const mealsWithOneItem = emptyMeals();
    mealsWithOneItem[MealTime.Breakfast] = [
      { id: "local-apple", multiplier: 1, consumedAt: "2026-04-12T08:00:00Z" },
    ];
    mockFetchMeals.mockResolvedValue(mealsWithOneItem);
    mockGenerateStructured.mockImplementation(() => {
      throw new Error("Network unavailable");
    });

    const result = await fetchAiRecommendation("2026-04-12", {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });

    expect(result).toBe(fallbackResult);
    expect(mockBuildFallback).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-04-12",
        loggedMealsCount: 1,
        language: "en",
        failureReason: "transient_generation_error",
      }),
    );
  });

  it("falls back safely on an incomplete response and does not cache it", async () => {
    mockGenerateStructured.mockReturnValueOnce({
      date: "2026-04-13",
      commentsRef: { key: "advisor.comments" },
    });

    const first = await fetchAiRecommendation("2026-04-13", {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });

    expect(first).toBe(fallbackResult);
    expect(mockLocalizeRecommendation).not.toHaveBeenCalled();
    expect(mockBuildFallback).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-04-13",
        failureReason: "transient_generation_error",
      }),
    );

    // Subsequent identical call must retry instead of serving a cached fallback
    mockGenerateStructured.mockReturnValueOnce(completeStructuredPayload);
    const second = await fetchAiRecommendation("2026-04-13", {
      now: fixedNow,
      timezone: "UTC",
      language: "en",
    });
    expect(second).toBe(localizedSuccessResult);
    expect(mockGenerateStructured).toHaveBeenCalledTimes(2);
  });
});
