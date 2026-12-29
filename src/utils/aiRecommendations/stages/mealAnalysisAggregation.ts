import { MealTime, type Food } from "@/src/screens/home/types";
import { isHourInPersonalDinnerBuffer } from "../circadianProfile";
import {
  getClockPartsInTimezone,
  type RawTimelineSlotInput,
} from "../contextExtractors";
import { evaluateFoodImpactForUser } from "../foodQualityAnalyzer";
import {
  isLegacySupplementFood,
  resolveEffectiveFoodTimestamp,
} from "../adapters/legacyAdapter";
import type { NormalizedRecommendationInput } from "../inputs";
import type { AnalyzedFoodImpact } from "../types";

const MEAL_TIME_ORDER: readonly MealTime[] = [
  MealTime.Breakfast,
  MealTime.Lunch,
  MealTime.Dinner,
  MealTime.Meal4,
  MealTime.Meal5,
  MealTime.Meal6,
  MealTime.Snack,
  MealTime.QuickMeal,
  MealTime.PreWorkout,
  MealTime.PostWorkout,
  MealTime.Drink,
  MealTime.Supplements,
];

export interface MealAggregationResult {
  foodImpacts: AnalyzedFoodImpact[];
  caloriesConsumed: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  fiberConsumed: number;
  breakfastCalories: number;
  lunchCalories: number;
  dinnerCalories: number;
  lateWindowCalories: number;
  lateWindowFat: number;
  anyFoodHasExplicitLoggedAt: boolean;
  mealCaloriesBySlot: Map<MealTime, number>;
  slotAggregates: Map<MealTime, RawTimelineSlotInput>;
  loggedMealSlots: Set<MealTime>;
}

const isEarlierSlotEntry = (
  existing: RawTimelineSlotInput,
  itemTsMs: number | null,
  itemId: string,
): boolean => {
  if (itemTsMs === null) return false;
  if (existing.timestampMs === null) return true;
  if (itemTsMs < existing.timestampMs) return true;
  return (
    itemTsMs === existing.timestampMs &&
    Boolean(itemId) &&
    (!existing.mealId || itemId.localeCompare(existing.mealId) < 0)
  );
};

interface SlotMergeInput {
  existing: RawTimelineSlotInput | undefined;
  mealTime: MealTime;
  analyzed: AnalyzedFoodImpact;
  food: Food;
  slotTsRaw: string | undefined;
}

const buildNewSlotAggregate = ({
  mealTime,
  itemId,
  ts,
  analyzed,
}: {
  mealTime: MealTime;
  itemId: string;
  ts: ReturnType<typeof resolveEffectiveFoodTimestamp>;
  analyzed: AnalyzedFoodImpact;
}): RawTimelineSlotInput => ({
  mealTime,
  mealId: itemId || null,
  loggedAt: ts.effectiveFoodTs ?? null,
  rawTimestamps: ts.rawTsList,
  calories: analyzed.nutrients.calories,
  protein: analyzed.nutrients.protein,
  carbs: analyzed.nutrients.carbs,
  fat: analyzed.nutrients.fat,
  timestampIso: ts.itemTsIso,
  timestampMs: ts.itemTsMs,
});

const pickMergedMealId = ({
  existing,
  itemId,
  shouldReplaceTime,
  shouldReplaceId,
}: {
  existing: RawTimelineSlotInput;
  itemId: string;
  shouldReplaceTime: boolean;
  shouldReplaceId: boolean;
}) => {
  if (shouldReplaceTime && itemId) return itemId;
  if (shouldReplaceId) return itemId;
  return existing.mealId;
};

const buildReplacementTimeFields = ({
  existing,
  ts,
  shouldReplaceTime,
}: {
  existing: RawTimelineSlotInput;
  ts: ReturnType<typeof resolveEffectiveFoodTimestamp>;
  shouldReplaceTime: boolean;
}) => {
  if (!shouldReplaceTime) {
    return {
      timestampMs: existing.timestampMs,
      timestampIso: existing.timestampIso,
      loggedAt: existing.loggedAt,
    };
  }
  return {
    timestampMs: ts.itemTsMs,
    timestampIso: ts.itemTsIso,
    loggedAt: ts.effectiveFoodTs ?? existing.loggedAt ?? null,
  };
};

const mergeExistingSlotAggregate = ({
  existing,
  itemId,
  analyzed,
  ts,
  shouldReplaceTime,
  shouldReplaceId,
}: {
  existing: RawTimelineSlotInput;
  itemId: string;
  analyzed: AnalyzedFoodImpact;
  ts: ReturnType<typeof resolveEffectiveFoodTimestamp>;
  shouldReplaceTime: boolean;
  shouldReplaceId: boolean;
}): RawTimelineSlotInput => ({
  ...existing,
  calories: existing.calories + analyzed.nutrients.calories,
  protein: existing.protein + analyzed.nutrients.protein,
  carbs: existing.carbs + analyzed.nutrients.carbs,
  fat: existing.fat + analyzed.nutrients.fat,
  rawTimestamps: [...(existing.rawTimestamps ?? []), ...ts.rawTsList],
  ...buildReplacementTimeFields({ existing, ts, shouldReplaceTime }),
  mealId: pickMergedMealId({
    existing,
    itemId,
    shouldReplaceTime,
    shouldReplaceId,
  }),
});

const mergeSlotAggregate = ({
  existing,
  mealTime,
  analyzed,
  food,
  slotTsRaw,
}: SlotMergeInput): RawTimelineSlotInput => {
  const ts = resolveEffectiveFoodTimestamp(food, slotTsRaw);
  const itemId = String(food.id ?? food.name ?? "");
  if (!existing) {
    return buildNewSlotAggregate({ mealTime, itemId, ts, analyzed });
  }

  const shouldReplaceTime = isEarlierSlotEntry(existing, ts.itemTsMs, itemId);
  const shouldReplaceId =
    Boolean(itemId) &&
    (!existing.mealId || itemId.localeCompare(existing.mealId) < 0);
  return mergeExistingSlotAggregate({
    existing,
    itemId,
    analyzed,
    ts,
    shouldReplaceTime,
    shouldReplaceId,
  });
};

const isFoodInLateWindow = (
  mealTime: MealTime,
  hasValidLoggedAt: boolean,
  parsedLoggedAt: number,
  input: NormalizedRecommendationInput,
): boolean => {
  if (mealTime === MealTime.Dinner) return true;
  if (input.lifestyleFlags.nightShift || !hasValidLoggedAt) return false;
  const loggedClock = getClockPartsInTimezone(
    new Date(parsedLoggedAt),
    input.resolvedTimezone,
  );
  return (
    loggedClock !== null &&
    isHourInPersonalDinnerBuffer(
      loggedClock.hour + loggedClock.minute / 60,
      input.circadianSchedule,
    )
  );
};

const accumulateSlotCalories = ({
  agg,
  mealTime,
  calories,
}: {
  agg: MealAggregationResult;
  mealTime: MealTime;
  calories: number;
}): void => {
  agg.mealCaloriesBySlot.set(
    mealTime,
    (agg.mealCaloriesBySlot.get(mealTime) ?? 0) + calories,
  );
  if (mealTime === MealTime.Breakfast) {
    agg.breakfastCalories += calories;
  } else if (mealTime === MealTime.Lunch) {
    agg.lunchCalories += calories;
  } else if (mealTime === MealTime.Dinner) {
    agg.dinnerCalories += calories;
  }
};

const recordNonSupplementFood = ({
  agg,
  input,
  mealTime,
  food,
  analyzed,
}: {
  agg: MealAggregationResult;
  input: NormalizedRecommendationInput;
  mealTime: MealTime;
  food: Food;
  analyzed: AnalyzedFoodImpact;
}): void => {
  const slotTsRaw = input.mealTimestamps?.[mealTime];
  const ts = resolveEffectiveFoodTimestamp(food, slotTsRaw);
  if (ts.hasValidLoggedAt) agg.anyFoodHasExplicitLoggedAt = true;

  agg.loggedMealSlots.add(mealTime);
  agg.caloriesConsumed += analyzed.nutrients.calories;
  agg.proteinConsumed += analyzed.nutrients.protein;
  agg.carbsConsumed += analyzed.nutrients.carbs;
  agg.fatConsumed += analyzed.nutrients.fat;
  agg.fiberConsumed += analyzed.nutrients.fiber;

  accumulateSlotCalories({
    agg,
    mealTime,
    calories: analyzed.nutrients.calories,
  });
  agg.slotAggregates.set(
    mealTime,
    mergeSlotAggregate({
      existing: agg.slotAggregates.get(mealTime),
      mealTime,
      analyzed,
      food,
      slotTsRaw,
    }),
  );

  if (
    isFoodInLateWindow(
      mealTime,
      ts.hasValidLoggedAt,
      ts.parsedLoggedAt,
      input,
    )
  ) {
    agg.lateWindowCalories += analyzed.nutrients.calories;
    agg.lateWindowFat += analyzed.nutrients.fat;
  }
};

export const aggregateMealsAndImpacts = (
  input: NormalizedRecommendationInput,
  configuredMainSlots: readonly MealTime[],
): MealAggregationResult => {
  const foodContext = {
    state: input.nutritionState,
    clinical: input.clinicalFlags,
    sport: input.sportContext,
    menstrualPhase: input.menstrualPhase,
    poorSleep: input.lifestyleFlags.poorSleep,
    lateCaffeine: input.lateCaffeine,
    referenceLookup: input.referenceLookup,
  };
  const agg: MealAggregationResult = {
    foodImpacts: [],
    caloriesConsumed: 0,
    proteinConsumed: 0,
    carbsConsumed: 0,
    fatConsumed: 0,
    fiberConsumed: 0,
    breakfastCalories: 0,
    lunchCalories: 0,
    dinnerCalories: 0,
    lateWindowCalories: 0,
    lateWindowFat: 0,
    anyFoodHasExplicitLoggedAt: false,
    mealCaloriesBySlot: new Map<MealTime, number>(),
    slotAggregates: new Map<MealTime, RawTimelineSlotInput>(),
    loggedMealSlots: new Set<MealTime>(),
  };

  const configuredSet = new Set<MealTime>(configuredMainSlots);
  const iterationOrder: MealTime[] = [
    ...configuredMainSlots,
    ...MEAL_TIME_ORDER.filter((slot) => !configuredSet.has(slot)),
  ];

  for (const mt of iterationOrder) {
    for (const food of input.meals[mt] ?? []) {
      const analyzed = evaluateFoodImpactForUser(
        food,
        mt,
        foodContext,
        input.language,
      );
      agg.foodImpacts.push(analyzed);
      if (!isLegacySupplementFood(food, mt)) {
        recordNonSupplementFood({ agg, input, mealTime: mt, food, analyzed });
      }
    }
  }
  return agg;
};
