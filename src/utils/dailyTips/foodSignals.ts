import type { Food } from "@/src/screens/home/types";
import type { DailyTipFoodEval } from "./catalogTypes";
import { getFoodText, getOptionalNumber } from "./primitivesAndSeeds";
import type { DailyTipsCoachSnapshot, DailyTipsEngineInput } from "./types";

export interface FoodSignalInput {
  meals: DailyTipsEngineInput["meals"];
  firstMainSlot?: string;
  lastMainSlot?: string;
  waterMl?: number;
  targetWaterMl?: number;
  targetProteinG?: number;
}

type FoodFlagKey =
  | "hasTeaOrCoffee"
  | "hasRiceOrPotato"
  | "hasCruciferous"
  | "hasTomato"
  | "hasLegumesOrWholeGrains"
  | "hasDairyOrHighCalcium"
  | "hasFermentedFood"
  | "hasIronFoodOrSupplement"
  | "hasVitaminDSupplement"
  | "hasFishOrSeafood"
  | "hasLeafyGreens"
  | "hasGarlicOrOnion"
  | "hasBerriesOrFruit"
  | "hasOatsOrBarley"
  | "hasJuiceOrSugaryDrink"
  | "hasNutsOrSeeds"
  | "hasEggs"
  | "hasCannedOrSaltyFood";

interface SignalMatcher {
  readonly flag: FoodFlagKey;
  readonly pattern: RegExp;
  readonly incrementsCaffeineCount?: boolean;
}

const SIGNAL_MATCHERS: readonly SignalMatcher[] = [
  {
    flag: "hasTeaOrCoffee",
    incrementsCaffeineCount: true,
    pattern:
      /(coffee|espresso|latte|cappuccino|americano|tea\b|black tea|green tea|matcha|yerba|mate|caffeine|قهوة|اسبريسو|نسكافيه|لاتيه|كابتشينو|شاي|ماتشا|متة|كافيين)/,
  },
  {
    flag: "hasRiceOrPotato",
    pattern:
      /(rice|potato|pasta|noodle|spaghetti|macaroni|couscous|أرز|ارز|رز|بطاطا|بطاطس|مكرونة|معكرونة|باستا|كسكس)/,
  },
  {
    flag: "hasCruciferous",
    pattern:
      /(broccoli|cauliflower|cabbage|kale|brussels|bok choy|بروكلي|قرنبيط|ملفوف|كرنب|كيل)/,
  },
  {
    flag: "hasTomato",
    pattern: /(tomato|marinara|salsa|shakshuka|طماطم|بندورة|صلصة طماطم|شكشوكة)/,
  },
  {
    flag: "hasLegumesOrWholeGrains",
    pattern:
      /(lentil|chickpea|bean|fava|hummus|oat|barley|quinoa|whole wheat|عدس|حمص|فول|فاصوليا|لوبيا|شوفان|شعير|كينوا)/,
  },
  {
    flag: "hasDairyOrHighCalcium",
    pattern:
      /(milk|yogurt|yoghurt|kefir|cheese|labneh|cottage|whey|calcium|حليب|لبن|زبادي|روب|لبنة|جبن|جبنة|قريش|كالسيوم)/,
  },
  {
    flag: "hasFermentedFood",
    pattern:
      /(yogurt|yoghurt|kefir|kimchi|sauerkraut|kombucha|miso|pickle|laban rayeb|زبادي|روب|كفير|لبن رايب|كيمتشي|مخلل|مخمر|كمبوتشا|ميسو)/,
  },
  {
    flag: "hasIronFoodOrSupplement",
    pattern:
      /(iron|ferrous|spinach|lentil|liver|red meat|beef|sardine|حديد|سبانخ|كبدة|كبده|عدس|لحم|لحوم حمراء)/,
  },
  {
    flag: "hasVitaminDSupplement",
    pattern: /(vitamin d|vit d|cholecalciferol|d3|فيتامين د|فيتامين d|د3)/,
  },
  {
    flag: "hasFishOrSeafood",
    pattern:
      /(salmon|sardine|mackerel|tuna|trout|fish|shrimp|seafood|سمك|سلمون|سردين|تونة|تونه|ماكريل|جمبري|مأكولات بحرية)/,
  },
  {
    flag: "hasLeafyGreens",
    pattern:
      /(spinach|arugula|lettuce|kale|parsley|chard|collard|greens|سبانخ|جرجير|خس|بقدونس|ملوخية|سلق|ورقيات)/,
  },
  {
    flag: "hasGarlicOrOnion",
    pattern: /(garlic|onion|leek|shallot|ثوم|بصل|كراث)/,
  },
  {
    flag: "hasBerriesOrFruit",
    pattern:
      /(berry|berries|blueberry|strawberry|raspberry|blackberry|apple|orange|banana|kiwi|pomegranate|توت|فراولة|تفاح|برتقال|موز|كيوي|رمان)/,
  },
  {
    flag: "hasOatsOrBarley",
    pattern: /(oat|oatmeal|porridge|barley|شوفان|شعير)/,
  },
  {
    flag: "hasJuiceOrSugaryDrink",
    pattern:
      /(soda|cola|soft drink|energy drink|juice|sweetened tea|syrup|frappuccino|مشروب غازي|كولا|بيبسي|عصير|مشروب طاقة|شراب محلى)/,
  },
  {
    flag: "hasNutsOrSeeds",
    pattern:
      /(almond|walnut|pistachio|cashew|nut|chia|flax|pumpkin seed|sesame|tahini|لوز|جوز|فستق|كاجو|مكسرات|شيا|كتان|بذور|سمسم|طحينة)/,
  },
  {
    flag: "hasEggs",
    pattern: /(egg|omelet|omelette|بيض|أومليت|اومليت)/,
  },
  {
    flag: "hasCannedOrSaltyFood",
    pattern:
      /(canned|soup|noodle|instant|chips|pickle|salami|sausage|bacon|cured|fast food|burger|pizza|fries|معلب|شوربة جاهزة|اندومي|نودلز|شيبس|مخلل|سجق|مرتديلا|لانشون|برجر|بيتزا|مقلي)/,
  },
];

const resolveMultiplier = (food: Food): number =>
  typeof food.multiplier === "number" &&
  Number.isFinite(food.multiplier) &&
  food.multiplier > 0
    ? food.multiplier
    : 1;

const createEmptyFlags = (): Record<FoodFlagKey, boolean> => ({
  hasTeaOrCoffee: false,
  hasRiceOrPotato: false,
  hasCruciferous: false,
  hasTomato: false,
  hasLegumesOrWholeGrains: false,
  hasDairyOrHighCalcium: false,
  hasFermentedFood: false,
  hasIronFoodOrSupplement: false,
  hasVitaminDSupplement: false,
  hasFishOrSeafood: false,
  hasLeafyGreens: false,
  hasGarlicOrOnion: false,
  hasBerriesOrFruit: false,
  hasOatsOrBarley: false,
  hasJuiceOrSugaryDrink: false,
  hasNutsOrSeeds: false,
  hasEggs: false,
  hasCannedOrSaltyFood: false,
});

const applyTextMatchers = (
  text: string,
  flags: Record<FoodFlagKey, boolean>,
): number => {
  let caffeineCountDelta = 0;
  for (const matcher of SIGNAL_MATCHERS) {
    if (!matcher.pattern.test(text)) continue;
    flags[matcher.flag] = true;
    if (matcher.incrementsCaffeineCount) caffeineCountDelta += 1;
  }
  return caffeineCountDelta;
};

interface FoodSignalAccumulator {
  flags: Record<FoodFlagKey, boolean>;
  totalItems: number;
  hasFatInCurrentMeals: boolean;
  hasHeavyCarbMeal: boolean;
  hasLoggedDinner: boolean;
  dinnerCalories: number;
  breakfastProtein: number;
  totalProtein: number;
  totalCalories: number;
  caffeineItems: number;
  fiberG: number;
  sodiumMg: number;
  sugarsG: number;
  satFatG: number;
  transFatG: number;
  caffeineMg: number;
  alcoholG: number;
  omega3G: number;
}

const createFoodSignalAccumulator = (): FoodSignalAccumulator => ({
  flags: createEmptyFlags(),
  totalItems: 0,
  hasFatInCurrentMeals: false,
  hasHeavyCarbMeal: false,
  hasLoggedDinner: false,
  dinnerCalories: 0,
  breakfastProtein: 0,
  totalProtein: 0,
  totalCalories: 0,
  caffeineItems: 0,
  fiberG: 0,
  sodiumMg: 0,
  sugarsG: 0,
  satFatG: 0,
  transFatG: 0,
  caffeineMg: 0,
  alcoholG: 0,
  omega3G: 0,
});

const scaledNumericField = ({
  value,
  mult,
}: {
  value: unknown;
  mult: number;
}): number => {
  const numeric = Number(value ?? 0);
  return (numeric || 0) * mult;
};

const resolveFoodFatField = ({ food }: { food: Food }): unknown =>
  food.total_fat ?? (food as { fat?: number }).fat;

const updateBreakfastAndDinnerMetrics = ({
  bucket,
  firstMainSlot,
  lastMainSlot,
  calories,
  protein,
  state,
}: {
  bucket: string;
  firstMainSlot: string;
  lastMainSlot: string;
  calories: number;
  protein: number;
  state: FoodSignalAccumulator;
}): void => {
  if (bucket === "breakfast" || bucket === firstMainSlot) {
    state.breakfastProtein += protein;
  }
  if (bucket === "dinner" || bucket === lastMainSlot) {
    state.hasLoggedDinner = true;
    state.dinnerCalories += calories;
  }
};

const applyFoodItemTextAndQualitySignals = ({
  food,
  fat,
  carbs,
  state,
}: {
  food: Food;
  fat: number;
  carbs: number;
  state: FoodSignalAccumulator;
}): void => {
  if (fat >= 8) state.hasFatInCurrentMeals = true;
  if (carbs >= 35) state.hasHeavyCarbMeal = true;
  state.caffeineItems += applyTextMatchers(getFoodText(food), state.flags);
};

const SUGAR_DRINK_PATTERN =
  /(juice|nectar|soda|cola|soft drink|sweetened|syrup|عصير|نكتار|شراب|مشروب|غازي|محلى)/;

const countsTowardFreeSugarEstimate = (food: Food): boolean => {
  if (food.category_id === 9) return false;
  if (food.category_id !== 11) return true;
  return SUGAR_DRINK_PATTERN.test(getFoodText(food));
};

const accumulateFoodItem = ({
  food,
  bucket,
  state,
  firstMainSlot,
  lastMainSlot,
}: {
  food: Food;
  bucket: string;
  state: FoodSignalAccumulator;
  firstMainSlot: string;
  lastMainSlot: string;
}): void => {
  state.totalItems += 1;
  const mult = resolveMultiplier(food);
  const calories = scaledNumericField({ value: food.energy, mult });
  const protein = scaledNumericField({ value: food.protein, mult });
  const carbs = scaledNumericField({ value: food.carbohydrate, mult });
  const fat = scaledNumericField({ value: resolveFoodFatField({ food }), mult });

  state.totalCalories += calories;
  state.totalProtein += protein;
  state.fiberG += scaledNumericField({ value: food.fiber_total, mult });
  state.sodiumMg += scaledNumericField({ value: food.sodium, mult });
  if (countsTowardFreeSugarEstimate(food)) {
    state.sugarsG += scaledNumericField({ value: food.sugars_total, mult });
  }
  state.satFatG += scaledNumericField({ value: food.fatty_acids, mult });
  state.transFatG += getOptionalNumber(food, "trans_fat") * mult;
  state.caffeineMg += scaledNumericField({ value: food.caffeine, mult });
  state.alcoholG += scaledNumericField({ value: food.alcohol, mult });
  state.omega3G += getOptionalNumber(food, "omega_3") * mult;

  updateBreakfastAndDinnerMetrics({
    bucket,
    firstMainSlot,
    lastMainSlot,
    calories,
    protein,
    state,
  });
  applyFoodItemTextAndQualitySignals({ food, fat, carbs, state });
};

const accumulateFoodBucket = ({
  bucket,
  items,
  state,
  firstMainSlot,
  lastMainSlot,
}: {
  bucket: string;
  items: Food[];
  state: FoodSignalAccumulator;
  firstMainSlot: string;
  lastMainSlot: string;
}): void => {
  for (const food of items) {
    accumulateFoodItem({
      food,
      bucket,
      state,
      firstMainSlot,
      lastMainSlot,
    });
  }
};

const buildFoodSignalEval = ({
  state,
  waterMl,
  targetWaterMl,
  targetProteinG,
}: {
  state: FoodSignalAccumulator;
  waterMl: number;
  targetWaterMl: number;
  targetProteinG: number;
}): DailyTipFoodEval => {
  const safeWaterTarget = Math.max(0, Number(targetWaterMl) || 0);
  const safeWaterMl = Math.max(0, Number(waterMl) || 0);
  return {
    totalItems: state.totalItems,
    ...state.flags,
    hasFatInCurrentMeals: state.hasFatInCurrentMeals,
    hasHeavyCarbMeal: state.hasHeavyCarbMeal,
    hasLoggedDinner: state.hasLoggedDinner,
    dinnerCalories: state.dinnerCalories,
    breakfastProtein: state.breakfastProtein,
    totalProtein: state.totalProtein,
    totalCalories: state.totalCalories,
    caffeineItems: state.caffeineItems,
    fiberG: state.fiberG,
    sodiumMg: state.sodiumMg,
    sugarPct:
      state.totalCalories > 0
        ? ((state.sugarsG * 4) / state.totalCalories) * 100
        : 0,
    satFatPct:
      state.totalCalories > 0
        ? ((state.satFatG * 9) / state.totalCalories) * 100
        : 0,
    transFatG: state.transFatG,
    caffeineMg: state.caffeineMg,
    alcoholG: state.alcoholG,
    omega3G: state.omega3G,
    proteinGapG: Math.max(0, targetProteinG - state.totalProtein),
    waterMl: safeWaterMl,
    waterTargetMl: safeWaterTarget,
    waterGapMl: Math.max(0, safeWaterTarget - safeWaterMl),
    waterPct: safeWaterTarget > 0 ? (safeWaterMl / safeWaterTarget) * 100 : 0,
  };
};

export const detectFoodSignals = (input: FoodSignalInput): DailyTipFoodEval => {
  const {
    meals,
    firstMainSlot = "breakfast",
    lastMainSlot = "dinner",
    waterMl = 0,
    targetWaterMl = 2200,
    targetProteinG = 100,
  } = input;
  const state = createFoodSignalAccumulator();
  for (const [bucket, items] of Object.entries(meals ?? {})) {
    if (!Array.isArray(items)) continue;
    accumulateFoodBucket({
      bucket,
      items,
      state,
      firstMainSlot,
      lastMainSlot,
    });
  }
  return buildFoodSignalEval({
    state,
    waterMl,
    targetWaterMl,
    targetProteinG,
  });
};

const takeHigher = (coachValue: number | undefined, current: number): number =>
  typeof coachValue === "number" && coachValue > current ? coachValue : current;

type CoachFoodQuality = NonNullable<
  DailyTipsCoachSnapshot["foodQualitySummary"]
>;

const resolveCoachHigherMetric = ({
  current,
  coachFoodQuality,
  metricKey,
}: {
  current: number;
  coachFoodQuality?: CoachFoodQuality;
  metricKey: keyof CoachFoodQuality;
}): number => {
  const coachValue = coachFoodQuality?.[metricKey];
  return takeHigher(
    typeof coachValue === "number" ? coachValue : undefined,
    current,
  );
};

const resolveCoachFiberConsumed = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): number | undefined => aiRecommendation?.targetsSnapshot?.fiberConsumed;

export const mergeCoachFoodMetrics = (
  foodsRaw: DailyTipFoodEval,
  aiRecommendation: DailyTipsCoachSnapshot | null,
): DailyTipFoodEval => {
  const fq = aiRecommendation?.foodQualitySummary;
  return {
    ...foodsRaw,
    sodiumMg: resolveCoachHigherMetric({
      current: foodsRaw.sodiumMg,
      coachFoodQuality: fq,
      metricKey: "sodiumMg",
    }),
    sugarPct: resolveCoachHigherMetric({
      current: foodsRaw.sugarPct,
      coachFoodQuality: fq,
      metricKey: "freeSugarPctOfEnergy",
    }),
    satFatPct: resolveCoachHigherMetric({
      current: foodsRaw.satFatPct,
      coachFoodQuality: fq,
      metricKey: "satFatPctOfEnergy",
    }),
    transFatG: resolveCoachHigherMetric({
      current: foodsRaw.transFatG,
      coachFoodQuality: fq,
      metricKey: "transFatGrams",
    }),
    caffeineMg: resolveCoachHigherMetric({
      current: foodsRaw.caffeineMg,
      coachFoodQuality: fq,
      metricKey: "caffeineMg",
    }),
    alcoholG: resolveCoachHigherMetric({
      current: foodsRaw.alcoholG,
      coachFoodQuality: fq,
      metricKey: "alcoholG",
    }),
    omega3G: resolveCoachHigherMetric({
      current: foodsRaw.omega3G,
      coachFoodQuality: fq,
      metricKey: "omega3G",
    }),
    fiberG: takeHigher(resolveCoachFiberConsumed({ aiRecommendation }), foodsRaw.fiberG),
  };
};
