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

export const detectFoodSignals = (input: FoodSignalInput): DailyTipFoodEval => {
  const {
    meals,
    firstMainSlot = "breakfast",
    lastMainSlot = "dinner",
    waterMl = 0,
    targetWaterMl = 2200,
    targetProteinG = 100,
  } = input;

  const flags = createEmptyFlags();
  let totalItems = 0;
  let hasFatInCurrentMeals = false;
  let hasHeavyCarbMeal = false;
  let hasLoggedDinner = false;
  let dinnerCalories = 0;
  let breakfastProtein = 0;
  let totalProtein = 0;
  let totalCalories = 0;
  let caffeineItems = 0;
  let fiberG = 0;
  let sodiumMg = 0;
  let sugarsG = 0;
  let satFatG = 0;
  let transFatG = 0;
  let caffeineMg = 0;
  let alcoholG = 0;
  let omega3G = 0;

  for (const [bucket, items] of Object.entries(meals ?? {})) {
    if (!Array.isArray(items)) continue;
    for (const food of items) {
      totalItems += 1;
      const mult = resolveMultiplier(food);
      const calories = (Number(food.energy ?? 0) || 0) * mult;
      const protein = (Number(food.protein ?? 0) || 0) * mult;
      const carbs = (Number(food.carbohydrate ?? 0) || 0) * mult;
      const fat =
        (Number(food.total_fat ?? (food as { fat?: number }).fat ?? 0) || 0) *
        mult;

      totalCalories += calories;
      totalProtein += protein;
      fiberG += (Number(food.fiber_total ?? 0) || 0) * mult;
      sodiumMg += (Number(food.sodium ?? 0) || 0) * mult;
      sugarsG += (Number(food.sugars_total ?? 0) || 0) * mult;
      satFatG += (Number(food.fatty_acids ?? 0) || 0) * mult;
      transFatG += getOptionalNumber(food, "trans_fat") * mult;
      caffeineMg += (Number(food.caffeine ?? 0) || 0) * mult;
      alcoholG += (Number(food.alcohol ?? 0) || 0) * mult;
      omega3G += getOptionalNumber(food, "omega_3") * mult;

      if (bucket === "breakfast" || bucket === firstMainSlot) {
        breakfastProtein += protein;
      }
      if (bucket === "dinner" || bucket === lastMainSlot) {
        hasLoggedDinner = true;
        dinnerCalories += calories;
      }
      if (fat >= 8) hasFatInCurrentMeals = true;
      if (carbs >= 35) hasHeavyCarbMeal = true;
      caffeineItems += applyTextMatchers(getFoodText(food), flags);
    }
  }

  const safeWaterTarget = Math.max(0, Number(targetWaterMl) || 0);
  const safeWaterMl = Math.max(0, Number(waterMl) || 0);

  return {
    totalItems,
    ...flags,
    hasFatInCurrentMeals,
    hasHeavyCarbMeal,
    hasLoggedDinner,
    dinnerCalories,
    breakfastProtein,
    totalProtein,
    totalCalories,
    caffeineItems,
    fiberG,
    sodiumMg,
    sugarPct: totalCalories > 0 ? ((sugarsG * 4) / totalCalories) * 100 : 0,
    satFatPct: totalCalories > 0 ? ((satFatG * 9) / totalCalories) * 100 : 0,
    transFatG,
    caffeineMg,
    alcoholG,
    omega3G,
    proteinGapG: Math.max(0, targetProteinG - totalProtein),
    waterMl: safeWaterMl,
    waterTargetMl: safeWaterTarget,
    waterGapMl: Math.max(0, safeWaterTarget - safeWaterMl),
    waterPct: safeWaterTarget > 0 ? (safeWaterMl / safeWaterTarget) * 100 : 0,
  };
};

const takeHigher = (coachValue: number | undefined, current: number): number =>
  typeof coachValue === "number" && coachValue > current ? coachValue : current;

export const mergeCoachFoodMetrics = (
  foodsRaw: DailyTipFoodEval,
  aiRecommendation: DailyTipsCoachSnapshot | null,
): DailyTipFoodEval => {
  const fq = aiRecommendation?.foodQualitySummary;
  return {
    ...foodsRaw,
    sodiumMg: takeHigher(fq?.sodiumMg, foodsRaw.sodiumMg),
    sugarPct: takeHigher(fq?.freeSugarPctOfEnergy, foodsRaw.sugarPct),
    satFatPct: takeHigher(fq?.satFatPctOfEnergy, foodsRaw.satFatPct),
    transFatG: takeHigher(fq?.transFatGrams, foodsRaw.transFatG),
    caffeineMg: takeHigher(fq?.caffeineMg, foodsRaw.caffeineMg),
    alcoholG: takeHigher(fq?.alcoholG, foodsRaw.alcoholG),
    omega3G: takeHigher(fq?.omega3G, foodsRaw.omega3G),
    fiberG: takeHigher(
      aiRecommendation?.targetsSnapshot?.fiberConsumed,
      foodsRaw.fiberG,
    ),
  };
};
