import {
  CATALOG_HAND_MAPPING_VERSION,
  type CatalogHandEligibilityInput,
  type CatalogHandEligibilityResult,
  type CatalogPromotionBlockReason,
  type DisclaimerTier,
  type HandCalibrationSession,
  type HandExclusionReason,
  type HandMetricKey,
} from "@/src/types/handCalibration";
import {
  BUCKET_SHIFT_GATE_MAX_RATIO,
  SHADOW_MODE_PROMOTION_CONFIG,
} from "./constants";
import { buildServingMappingInput } from "./metrics";
import {
  classifyDimensionBucket,
  evaluateBucketShiftGate,
  type AbstractSizeBucket,
  type BucketShiftGateResult,
} from "./shadowMode";

/**
 * USDA category IDs matching `src/assets/data/usda_metadata.json`.
 * Pure numeric constants so this module stays zero-I/O and works on
 * Android, iOS, Web Live Preview, and Node/Jest tests.
 */
export const USDA_CATEGORY_IDS = {
  dairyAndEggs: 1,
  spicesAndHerbs: 2,
  babyFoods: 3,
  fatsAndOils: 4,
  poultry: 5,
  soupsSaucesGravies: 6,
  curedProcessedMeats: 7,
  breakfastCereals: 8,
  fruitsAndJuices: 9,
  pork: 10,
  vegetables: 11,
  nutsAndSeeds: 12,
  beef: 13,
  beverages: 14,
  finfishShellfish: 15,
  legumes: 16,
  lambVealGame: 17,
  bakedProducts: 18,
  sweets: 19,
  cerealGrainsPasta: 20,
  fastFoods: 21,
  mealsEntreesSides: 22,
  snacks: 23,
  nativeFoods: 24,
  restaurantFoods: 25,
  branded: 26,
  qualityControl: 27,
} as const;

export const HAND_ELIGIBILITY_EXCLUSION_ORDER: readonly HandExclusionReason[] = [
  "missing_classification",
  "packaged_fixed_value",
  "powder_or_supplement",
  "spice_or_micro_sweetener",
  "liquid_beverage",
  "heterogeneous_composite",
] as const;

const KNOWN_BRAND_PREFIX_REGEX =
  /^(MCDONALD'?S|WENDY'?S|BURGER KING|TACO BELL|KFC|SUBWAY|APPLEBEE'?S|DENNY'?S|T\.G\.I\.\s*FRIDAY'?S|PIZZA HUT|DOMINO'?S|CHICK-FIL-A|PANERA|STARBUCKS|DUNKIN'?|POPEYES|ARBY'?S|CRACKER BARREL|OLIVE GARDEN|CHILI'?S|GERBER|EVIAN|POWERADE|KELLOGG'?S|GENERAL MILLS|QUAKER|KRAFT|HEINZ|CAMPBELL'?S|NESTL[EÉ]|COCA[\s-]?COLA|PEPSI|GATORADE|RED BULL|MONSTER|OREO|DORITOS|CHEETOS|LAY'?S|PRINGLES|SNICKERS|M&M'?S|HERSHEYS?|REESE'?S)\b/i;

const PACKAGED_FIXED_REGEX =
  /\b(pre[\s-]?packaged|prepackaged|packaged|bottled|canned|single[\s-]?serve|ready[\s-]?to[\s-]?drink|ready[\s-]?to[\s-]?eat|rtd|tetra\s*pak|energy\s+bar|protein\s+bar|granola\s+bar|candy\s+bar|cereal\s+bar|snack\s+pack|cup\s+noodles|tv\s+dinner|frozen\s+dinner|boxed\s+meal|pouch|jarred|commercially\s+prepared|nutrition\s+bar)\b|(معبأ|معبأة|معلب|معلبة|عبوة|مغلف|زجاجة جاهزة|بروتين بار|لوح طاقة|جاهز للشرب|جاهز للأكل|مسبق التغليف)/i;

const POWDER_OR_SUPPLEMENT_REGEX =
  /\b(supplement|whey|casein|protein\s+powder|collagen|creatine|bcaa|eaa|pre[\s-]?workout|post[\s-]?workout|electrolyte\s+powder|multivitamin|vitamin\s+[a-ek]\b|mineral\s+blend|probiotic|fish\s+oil\s+capsule|omega[\s-]?3\s+capsule|softgel|capsule|tablet|gummy\s+vitamin|powder(?:ed)?|drink\s+mix|instant\s+mix|baking\s+powder|baking\s+soda|gelatin\s+powder|cocoa\s+powder|matcha\s+powder|milk\s+powder|infant\s+formula|meal\s+replacement\s+shake|flour|cornstarch|starch\b|dry\s+mix|yeast,\s*baker'?s|dry\s+yeast|whey\s+protein)\b|(مكمل|مكملات|بودرة|مسحوق|واي بروتين|كولاجين|كرياتين|فيتامين|كبسولة|كبسولات|قرص|أقراص|مطحون|دقيق|نشا|خميرة|بيكنج بودر|حليب بودرة|حليب أطفال|بديل وجبة)/i;

const SPICE_OR_SWEETENER_REGEX =
  /\b(spices?|herbs?|seasoning|condiment\s+packet|table\s+salt|sea\s+salt|kosher\s+salt|black\s+pepper|white\s+pepper|cayenne|paprika|turmeric|cumin|coriander|cinnamon|nutmeg|cardamom|clove|saffron|oregano|thyme|rosemary|basil,\s*dried|parsley,\s*dried|garlic\s+powder|onion\s+powder|curry\s+powder|chili\s+powder|ginger,\s*ground|vanilla\s+extract|almond\s+extract|stevia|sucralose|aspartame|saccharin|acesulfame|monk\s+fruit|erythritol|xylitol|sweetener|sugar\s+substitute|splenda|equal|sweet'?n\s*low|granulated\s+sugar|brown\s+sugar|powdered\s+sugar|confectioners'?\s+sugar|table\s+sugar|raw\s+sugar|honey\s+packet|mustard\s+seed|baking\s+spice)\b|(توابل|بهارات|أعشاب جافة|ملح|فلفل أسود|كمون|كركم|قرفة|هيل|قرنفل|زعفران|بابريكا|أوريغانو|زعتر جاف|فانيليا|محلي|محليات|ستيفيا|أسبارتام|سكرالوز|سكر مائدة|بديل السكر|ظرف سكر)/i;

const LIQUID_BEVERAGE_REGEX =
  /\b(beverage|drink|juice|nectar|soda|cola|pop|soft\s+drink|sparkling\s+water|mineral\s+water|tap\s+water|bottled\s+water|drinking\s+water|\bwater\b|coffee|espresso|latte|cappuccino|mocha|macchiato|americano|\btea\b|matcha\s+tea|chai|smoothie|milkshake|shake|milk\b|buttermilk|kefir|ayran|lassi|soy\s+drink|almond\s+drink|oat\s+drink|broth|bouillon|stock|consomm[eé]|soup|bisque|chowder|gazpacho|oil,\s|olive\s+oil|canola\s+oil|sunflower\s+oil|corn\s+oil|vegetable\s+oil|coconut\s+oil|avocado\s+oil|sesame\s+oil|soybean\s+oil|vinegar|syrup|sauce|gravy|dressing|ketchup|mayonnaise|marinade|glaze|brine|beer|wine|liquor|vodka|whiskey|rum|gin|tequila|cocktail|cider|energy\s+drink|sports\s+drink|lemonade|limeade|iced\s+tea|horchata|kombucha|liquid|fluid)\b|(مشروب|مشروبات|عصير|نكتار|صودا|كولا|مياه|ماء|قهوة|إسبريسو|لاتيه|كابتشينو|شاي|سموذي|ميلك شيك|مخفوق|حليب|لبن|كفير|عيران|مرق|مرقة|شوربة|حساء|زيت|خل|شراب|صلصة|صوص|تتبيلة|كاتشب|مايونيز|عصير ليمون|مشروب طاقة|مشروب رياضي|سائل|سوائل)/i;

const SOLID_MILK_EXCEPTION_REGEX =
  /\b(cheese|yogurt|curd|kefir\s+cheese|paneer|ricotta|cottage\s+cheese|butter|ghee|milk\s+chocolate)\b|(جبن|جبنة|زبادي|قريش|زبدة|سمن)/i;

const HETEROGENEOUS_COMPOSITE_REGEX =
  /\b(pizza|burger|hamburger|cheeseburger|sandwich|sub\b|hoagie|wrap|burrito|taco|quesadilla|enchilada|nachos|lasagna|casserole|stew|gumbo|jambalaya|paella|risotto|fried\s+rice|biryani|stir[\s-]?fry|curry\s+with|pot\s+pie|quiche|omelet(?:te)?\s+with|frittata|salad\s+with|cobb\s+salad|caesar\s+salad|chef\s+salad|taco\s+salad|pasta\s+with|spaghetti\s+with|macaroni\s+and\s+cheese|mac\s+&\s+cheese|chow\s+mein|lo\s+mein|pad\s+thai|ramen|pho|bibimbap|sushi\s+roll|dumpling|egg\s+roll|spring\s+roll|samosa|empanada|tamale|calzone|stromboli|flatbread\s+with|combo\s+meal|entree|mixed\s+dish|composite|platter|plate\s+with|chili\s+con\s+carne|meatloaf|shepherd'?s\s+pie|beef\s+stroganoff|chicken\s+alfredo|chicken\s+parmesan|fish\s+and\s+chips|corn\s+dog|hot\s+dog\s+with|sloppy\s+joe|stuffed\s+pepper|moussaka|kabsa|maqluba|mansaf|shawarma\s+sandwich|falafel\s+sandwich|kebab\s+plate|bento|thali|tv\s+dinner|frozen\s+meal|mixed\s+vegetables\s+with\s+sauce|grain\s+bowl|power\s+bowl|poke\s+bowl)\b|(بيتزا|برجر|همبرغر|شطيرة|ساندويتش|سندويتش|لفافة|راب|بوريتو|تاكو|كاساديا|لازانيا|طاجن|يخنة|بايلا|برياني|أرز مقلي|فطيرة|كيش|أومليت ب|سلطة مشكلة|سلطة سيزر|معكرونة بال|سباغيتي بال|رامين|سوشي|سمبوسة|كبسة|مقلوبة|منسف|شاورما|مسقعة|وجبة مركبة|طبق مشكل|طبق رئيسي|وجبة جاهزة|كشري|محشي|ملفوف محشي)/i;

const UNIT_PALM_REGEX =
  /\b(chicken|turkey|duck|goose|beef|steak|roast|veal|lamb|mutton|pork|ham|bacon|sausage|fish|salmon|tuna|cod|tilapia|trout|sardine|mackerel|halibut|haddock|bass|catfish|shrimp|prawn|crab|lobster|scallop|clam|oyster|mussel|squid|octopus|tofu|tempeh|seitan|paneer|cottage\s+cheese|ricotta|halloumi|meat|poultry|fillet|filet|patty|chop|cutlet|tenderloin|sirloin|ribeye|brisket|liver|kidney|heart|tongue|egg(?:s)?,\s*(?:whole|white|yolk|hard[\s-]?boiled|scrambled|poached|fried)|egg\s+white|boiled\s+egg|fried\s+egg)\b|(دجاج|ديك رومي|بط|لحم|ستيك|عجل|ضأن|سمك|سلمون|تونة|بلطي|قد|سردين|روبيان|جمبري|سلطعون|كابوريا|حبار|أخطبوط|توفو|تيمبيه|سيتان|جبن قريش|جبنة قريش|ريكوتا|حلوم|فيليه|كفتة|بيض مسلوق|بيض مقلي|بياض البيض)/i;

const UNIT_THUMB_REGEX =
  /\b(butter|margarine|ghee|lard|tallow|shortening|cream\s+cheese|peanut\s+butter|almond\s+butter|cashew\s+butter|sunflower\s+butter|nut\s+butter|tahini|sesame\s+paste|hummus|pesto|cheese,\s*(?:cheddar|mozzarella|swiss|parmesan|feta|gouda|brie|camembert|monterey|colby|provolone|american|blue|goat)|cheddar|mozzarella|parmesan|feta|gouda|brie|avocado|spread|mayo|olive\s+spread|lard|suet)\b|(زبدة|سمن|مارجرين|جبن كريمي|زبدة الفول السوداني|زبدة اللوز|زبدة الكاجو|زبدة مكسرات|طحينة|حمص بالطحينة|بيستو|شيدر|موتزاريلا|بارميزان|فيتا|جودا|أفوكادو|جبن|جبنة)/i;

const UNIT_CUPPED_HAND_REGEX =
  /\b(almond|walnut|cashew|pistachio|pecan|hazelnut|macadamia|brazil\s+nut|pine\s+nut|peanut|chestnut|mixed\s+nuts|sunflower\s+seed|pumpkin\s+seed|pepita|chia\s+seed|flax\s*seed|sesame\s+seed|hemp\s+seed|berry|berries|blueberr|strawberr|raspberr|blackberr|cranberr|goji|mulberr|grape|raisin|currant|dried\s+(?:fruit|apricot|fig|mango|apple|banana|cranberr|cherry)|popcorn|pretzel|puff|trail\s+mix|granola\b|cereal,\s*ready[\s-]?to[\s-]?eat|olive|cherry\s+tomato|edamame|roasted\s+chickpea|muesli|oats,\s*dry)\b|(لوز|جوز|كاجو|فستق|بندق|فول سوداني|مكسرات|بذور|شيا|كتان|سمسم|توت|فراولة|عنب|زبيب|فواكه مجففة|مشمش مجفف|تين مجفف|فشار|بريتزل|غرانولا|جرانولا|زيتون|طماطم كرزية|إدامامي)/i;

const UNIT_FIST_REGEX =
  /\b(rice|pasta|spaghetti|macaroni|noodle|penne|fusilli|fettuccine|couscous|quinoa|bulgur|barley|farro|millet|oatmeal|oats,\s*cooked|porridge|polenta|grits|cornmeal|potato|sweet\s+potato|yam|plantain|cassava|taro|bean|black\s+bean|kidney\s+bean|pinto\s+bean|navy\s+bean|lima\s+bean|garbanzo|chickpea|lentil|split\s+pea|soybean|broccoli|cauliflower|carrot|cucumber|zucchini|squash|eggplant|pepper,\s*sweet|bell\s+pepper|cabbage|kale|spinach|lettuce|arugula|chard|asparagus|green\s+bean|pea(?:s)?\b|corn\b|apple|orange|banana|pear|peach|plum|nectarine|apricot|mango|papaya|pineapple|melon|watermelon|cantaloupe|honeydew|kiwi|pomegranate|grapefruit|tangerine|clementine|mandarin|persimmon|guava|date(?:s)?\b|fig(?:s)?\b|bread|roll|bun|bagel|muffin|pita|naan|tortilla|roti|yogurt|greek\s+yogurt)\b|(أرز|معكرونة|مكرونة|نودلز|كسكس|كينوا|برغل|شعير|شوفان مطبوخ|عصيدة|بطاطس|بطاطا|قلقاس|فاصوليا|حمص|عدس|بازلاء|فول|بروكلي|قرنبيط|جزر|خيار|كوسة|قرع|باذنجان|فلفل رومي|ملفوف|كرنب|كيل|سبانخ|خس|جرجير|ذرة|تفاح|برتقال|موز|كمثرى|خوخ|برقوق|مشمش|مانجو|بابايا|أناناس|بطيخ|شمام|كيوي|رمان|جريب فروت|يوسفي|جوافة|تمر|تين|خبز|رغيف|بيجل|تورتيلا|زبادي)/i;

const LIQUID_CATEGORY_IDS = new Set<number>([
  USDA_CATEGORY_IDS.beverages,
  USDA_CATEGORY_IDS.soupsSaucesGravies,
]);
const COMPOSITE_CATEGORY_IDS = new Set<number>([
  USDA_CATEGORY_IDS.fastFoods,
  USDA_CATEGORY_IDS.restaurantFoods,
  USDA_CATEGORY_IDS.mealsEntreesSides,
]);
const THUMB_CATEGORY_IDS = new Set<number>([USDA_CATEGORY_IDS.fatsAndOils]);
const CUPPED_HAND_CATEGORY_IDS = new Set<number>([
  USDA_CATEGORY_IDS.nutsAndSeeds,
  USDA_CATEGORY_IDS.snacks,
]);
const PALM_CATEGORY_IDS = new Set<number>([
  USDA_CATEGORY_IDS.poultry,
  USDA_CATEGORY_IDS.beef,
  USDA_CATEGORY_IDS.pork,
  USDA_CATEGORY_IDS.lambVealGame,
  USDA_CATEGORY_IDS.finfishShellfish,
  USDA_CATEGORY_IDS.curedProcessedMeats,
]);
const FIST_CATEGORY_IDS = new Set<number>([
  USDA_CATEGORY_IDS.cerealGrainsPasta,
  USDA_CATEGORY_IDS.legumes,
  USDA_CATEGORY_IDS.vegetables,
  USDA_CATEGORY_IDS.fruitsAndJuices,
  USDA_CATEGORY_IDS.breakfastCereals,
  USDA_CATEGORY_IDS.bakedProducts,
  USDA_CATEGORY_IDS.sweets,
  USDA_CATEGORY_IDS.dairyAndEggs,
]);

export const buildExcludedResult = (
  input: CatalogHandEligibilityInput,
  reason: HandExclusionReason,
  matchedRule: string,
): CatalogHandEligibilityResult => ({
  id: input.id,
  fdcId: input.fdcId ?? null,
  categoryId: input.categoryId,
  status: "excluded",
  defaultUnit: null,
  exclusionReason: reason,
  mappingVersion: CATALOG_HAND_MAPPING_VERSION,
  disclaimerTier: "recheck_required",
  shadowMode: true,
  matchedRule,
});

export const buildEligibleResult = (
  input: CatalogHandEligibilityInput,
  defaultUnit: HandMetricKey,
  matchedRule: string,
): CatalogHandEligibilityResult => {
  // Respect cuppedHand's soft dependency on palm: always mark derived_range_only.
  const disclaimerTier: DisclaimerTier =
    defaultUnit === "cuppedHand"
      ? "derived_range_only"
      : defaultUnit === "fist"
        ? "reduced_confidence"
        : "standard";

  return {
    id: input.id,
    fdcId: input.fdcId ?? null,
    categoryId: input.categoryId,
    status: "eligible",
    defaultUnit,
    exclusionReason: null,
    mappingVersion: CATALOG_HAND_MAPPING_VERSION,
    disclaimerTier,
    shadowMode: true,
    matchedRule,
  };
};

interface CatalogText {
  english: string;
  combined: string;
}

interface ExclusionMatch {
  reason: HandExclusionReason;
  matchedRule: string;
}

interface EligibleMatch {
  unit: HandMetricKey;
  matchedRule: string;
}

type ExclusionRule = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
) => ExclusionMatch | null;

type EligibleRule = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
) => EligibleMatch | null;

const normalizeCatalogText = (
  input: CatalogHandEligibilityInput,
): CatalogText => {
  const english = (input.nameEn ?? "").trim();
  const arabic = (input.nameAr ?? "").trim();
  return { english, combined: `${english} ${arabic}`.trim() };
};

const missingClassification = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null =>
  !text.combined || input.categoryId === USDA_CATEGORY_IDS.qualityControl
    ? {
        reason: "missing_classification",
        matchedRule: !text.combined ? "empty_description" : "usda_cat_27_qc",
      }
    : null;

const packagedOrBranded = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null => {
  const knownBrand = [
    input.categoryId === USDA_CATEGORY_IDS.branded,
    input.source === "branded",
    Boolean(input.brandOwner && input.brandOwner.trim().length > 0),
    KNOWN_BRAND_PREFIX_REGEX.test(text.english),
  ].some(Boolean);
  if (!knownBrand && !PACKAGED_FIXED_REGEX.test(text.combined)) return null;
  return {
    reason: "packaged_fixed_value",
    matchedRule:
      input.categoryId === USDA_CATEGORY_IDS.branded ||
      input.source === "branded"
        ? "usda_cat_26_branded"
        : "packaged_or_brand_pattern",
  };
};

const spiceOrSweetener = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null =>
  input.categoryId === USDA_CATEGORY_IDS.spicesAndHerbs ||
  SPICE_OR_SWEETENER_REGEX.test(text.combined)
    ? {
        reason: "spice_or_micro_sweetener",
        matchedRule:
          input.categoryId === USDA_CATEGORY_IDS.spicesAndHerbs
            ? "usda_cat_2_spices_herbs"
            : "spice_or_sweetener_pattern",
      }
    : null;

const powderOrSupplement = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null =>
  input.categoryId === USDA_CATEGORY_IDS.babyFoods ||
  POWDER_OR_SUPPLEMENT_REGEX.test(text.combined)
    ? {
        reason: "powder_or_supplement",
        matchedRule:
          input.categoryId === USDA_CATEGORY_IDS.babyFoods
            ? "usda_cat_3_baby_formula"
            : "powder_or_supplement_pattern",
      }
    : null;

const isSolidDairyException = (
  input: CatalogHandEligibilityInput,
  combined: string,
): boolean =>
  input.categoryId === USDA_CATEGORY_IDS.dairyAndEggs &&
  SOLID_MILK_EXCEPTION_REGEX.test(combined) &&
  !/\b(sauce|soup|drink|shake|smoothie|liquid|beverage)\b/i.test(combined);

const hasLiquidExclusion = (
  input: CatalogHandEligibilityInput,
  combined: string,
): boolean => {
  const fatLiquid =
    input.categoryId === USDA_CATEGORY_IDS.fatsAndOils &&
    /\b(oil|shortening|drippings|dressing|mayo|liquid|spray)\b/i.test(combined);
  const liquidName =
    !isSolidDairyException(input, combined) &&
    LIQUID_BEVERAGE_REGEX.test(combined);
  return [
    LIQUID_CATEGORY_IDS.has(input.categoryId),
    fatLiquid,
    liquidName,
  ].some(Boolean);
};

const liquidRuleName = (categoryId: number): string => {
  if (categoryId === USDA_CATEGORY_IDS.beverages) {
    return "usda_cat_14_beverages";
  }
  if (categoryId === USDA_CATEGORY_IDS.soupsSaucesGravies) {
    return "usda_cat_6_soups_sauces";
  }
  return "liquid_beverage_pattern";
};

const liquidBeverage = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null =>
  hasLiquidExclusion(input, text.combined)
    ? {
        reason: "liquid_beverage",
        matchedRule: liquidRuleName(input.categoryId),
      }
    : null;

const compositeRuleName = (categoryId: number): string => {
  if (categoryId === USDA_CATEGORY_IDS.fastFoods) return "usda_cat_21_fast_foods";
  if (categoryId === USDA_CATEGORY_IDS.restaurantFoods) {
    return "usda_cat_25_restaurant";
  }
  if (categoryId === USDA_CATEGORY_IDS.mealsEntreesSides) {
    return "usda_cat_22_meals_entrees";
  }
  return "composite_dish_pattern";
};

const heterogeneousComposite = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null =>
  COMPOSITE_CATEGORY_IDS.has(input.categoryId) ||
  HETEROGENEOUS_COMPOSITE_REGEX.test(text.combined)
    ? {
        reason: "heterogeneous_composite",
        matchedRule: compositeRuleName(input.categoryId),
      }
    : null;

const EXCLUSION_RULES: readonly ExclusionRule[] = [
  missingClassification,
  packagedOrBranded,
  spiceOrSweetener,
  powderOrSupplement,
  liquidBeverage,
  heterogeneousComposite,
];

const findExclusion = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): ExclusionMatch | null => {
  for (const rule of EXCLUSION_RULES) {
    const match = rule(input, text);
    if (match) return match;
  }
  return null;
};

const thumbUnit = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): EligibleMatch | null =>
  THUMB_CATEGORY_IDS.has(input.categoryId) ||
  UNIT_THUMB_REGEX.test(text.combined)
    ? { unit: "thumb", matchedRule: "unit_thumb_fat_spread_cheese" }
    : null;

const cuppedHandUnit = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): EligibleMatch | null =>
  CUPPED_HAND_CATEGORY_IDS.has(input.categoryId) ||
  UNIT_CUPPED_HAND_REGEX.test(text.combined)
    ? {
        unit: "cuppedHand",
        matchedRule:
          input.categoryId === USDA_CATEGORY_IDS.nutsAndSeeds
            ? "usda_cat_12_nuts_seeds"
            : "unit_cupped_loose_items",
      }
    : null;

const palmUnit = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): EligibleMatch | null =>
  PALM_CATEGORY_IDS.has(input.categoryId) ||
  UNIT_PALM_REGEX.test(text.combined)
    ? { unit: "palm", matchedRule: "unit_palm_dense_protein" }
    : null;

const fistUnit = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): EligibleMatch | null =>
  FIST_CATEGORY_IDS.has(input.categoryId) ||
  UNIT_FIST_REGEX.test(text.combined)
    ? { unit: "fist", matchedRule: "unit_fist_volume_food" }
    : null;

const ELIGIBLE_RULES: readonly EligibleRule[] = [
  thumbUnit,
  cuppedHandUnit,
  palmUnit,
  fistUnit,
];

const findEligibleMatch = (
  input: CatalogHandEligibilityInput,
  text: CatalogText,
): EligibleMatch | null => {
  for (const rule of ELIGIBLE_RULES) {
    const match = rule(input, text);
    if (match) return match;
  }
  return null;
};

export const classifyCatalogHandEligibility = (
  input: CatalogHandEligibilityInput,
): CatalogHandEligibilityResult => {
  const text = normalizeCatalogText(input);
  const exclusion = findExclusion(input, text);
  if (exclusion) {
    return buildExcludedResult(input, exclusion.reason, exclusion.matchedRule);
  }
  const eligible = findEligibleMatch(input, text);
  return eligible
    ? buildEligibleResult(input, eligible.unit, eligible.matchedRule)
    : buildExcludedResult(
        input,
        "missing_classification",
        "unmatched_default_fail_closed",
      );
};

/**
 * Converts packed rows from `usda_search_index.bin` into
 * `CatalogHandEligibilityInput` records without loading full nutrient chunks.
 */
export const usdaPackedRowToEligibilityInput = (
  row: readonly [
    fdcId: number,
    categoryId: number,
    nameEn: string,
    nameAr: string,
    aliases?: string[],
    energy?: number,
    protein?: number,
    carbohydrate?: number,
    fat?: number,
    source?: "foundation" | "sr_legacy" | "fndds",
  ],
): CatalogHandEligibilityInput => {
  const packed = validateUsdaPackedRow(row);
  return {
    id: `usda_${packed.fdcId}`,
    fdcId: packed.fdcId,
    categoryId: packed.categoryId,
    nameEn: packed.nameEn,
    nameAr: packed.nameAr,
    source: packed.source,
  };
};

export type UsdaPackedRowFailureReason =
  | "missing"
  | "invalid_type"
  | "out_of_range";

export class UsdaPackedRowValidationError extends TypeError {
  constructor(
    readonly reason: UsdaPackedRowFailureReason,
    readonly field: string,
  ) {
    super(`USDA packed row ${field}: ${reason}`);
    this.name = "UsdaPackedRowValidationError";
  }
}

interface ValidatedUsdaPackedRow {
  fdcId: number;
  categoryId: number;
  nameEn: string;
  nameAr: string;
  source: "foundation" | "sr_legacy" | "fndds";
}

const throwPackedRowError = (
  reason: UsdaPackedRowFailureReason,
  field: string,
): never => {
  throw new UsdaPackedRowValidationError(reason, field);
};

const requirePresent = (value: unknown, field: string): unknown =>
  value === undefined || value === null
    ? throwPackedRowError("missing", field)
    : value;

const requireNumber = (value: unknown, field: string): number =>
  typeof value === "number"
    ? value
    : throwPackedRowError("invalid_type", field);

const requireString = (value: unknown, field: string): string =>
  typeof value === "string"
    ? value
    : throwPackedRowError("invalid_type", field);

const MACRO_PACKED_FIELDS = [
  [5, "energy"],
  [6, "protein"],
  [7, "carbohydrate"],
  [8, "fat"],
] as const;

const PACKED_SOURCES: ReadonlySet<unknown> = new Set([
  "foundation",
  "sr_legacy",
  "fndds",
]);

const isValidAliasArray = (value: unknown): boolean =>
  Array.isArray(value) && value.every((alias) => typeof alias === "string");

const validatePackedAliases = (row: readonly unknown[]): void => {
  if (row[4] !== undefined && !isValidAliasArray(row[4])) {
    throwPackedRowError("invalid_type", "aliases");
  }
};

const validatePackedMacroValue = (value: unknown, field: string): void => {
  if (value === undefined) return;
  const number = requireNumber(value, field);
  if (!Number.isFinite(number) || number < 0) {
    throwPackedRowError("out_of_range", field);
  }
};

const validatePackedSource = (value: unknown): void => {
  if (value !== undefined && !PACKED_SOURCES.has(value)) {
    throwPackedRowError("invalid_type", "source");
  }
};

const validateOptionalPackedFields = (
  row: readonly unknown[],
): void => {
  validatePackedAliases(row);
  for (const [index, field] of MACRO_PACKED_FIELDS) {
    validatePackedMacroValue(row[index], field);
  }
  validatePackedSource(row[9]);
};

const isValidFdcId = (fdcId: number): boolean => Number.isSafeInteger(fdcId) && fdcId > 0;

const isValidCategoryId = (categoryId: number): boolean =>
  Number.isInteger(categoryId) &&
  categoryId >= 1 &&
  categoryId <= USDA_CATEGORY_IDS.qualityControl;

const validatePackedIdentity = (row: readonly unknown[]) => {
  const fdcId = requireNumber(requirePresent(row[0], "fdcId"), "fdcId");
  const categoryId = requireNumber(requirePresent(row[1], "categoryId"), "categoryId");
  const nameEn = requireString(requirePresent(row[2], "nameEn"), "nameEn");
  const nameAr = requireString(requirePresent(row[3], "nameAr"), "nameAr");
  if (!isValidFdcId(fdcId)) throwPackedRowError("out_of_range", "fdcId");
  if (!isValidCategoryId(categoryId)) throwPackedRowError("out_of_range", "categoryId");
  if (!nameEn.trim()) throwPackedRowError("missing", "nameEn");
  return { fdcId, categoryId, nameEn, nameAr };
};

const resolvePackedSource = (value: unknown): ValidatedUsdaPackedRow["source"] =>
  value === "foundation" || value === "fndds" ? value : "sr_legacy";

const validateUsdaPackedRow = (
  input: unknown,
): ValidatedUsdaPackedRow => {
  if (input === undefined || input === null) {
    throwPackedRowError("missing", "row");
  }
  const row: readonly unknown[] = Array.isArray(input)
    ? input
    : throwPackedRowError("invalid_type", "row");
  if (row.length < 4) throwPackedRowError("missing", "required_fields");
  const identity = validatePackedIdentity(row);
  validateOptionalPackedFields(row);
  return { ...identity, source: resolvePackedSource(row[9]) };
};

const UNIT_THRESHOLDS_MM: Record<
  HandMetricKey,
  { sMax: number; mMax: number; lMax: number }
> = {
  palm: { sMax: 74, mMax: 84, lMax: 94 },
  fist: { sMax: 76, mMax: 88, lMax: 100 },
  thumb: { sMax: 50, mMax: 58, lMax: 66 },
  cuppedHand: { sMax: 68, mMax: 78, lMax: 88 },
};

export const normalizeDimensionToMillimeters = (
  value: number,
  unit: "mm" | "cm",
): number => {
  const millimeters = unit === "cm" ? value * 10 : value;
  return Math.round(millimeters * 100) / 100;
};

export const getUnitThresholds = (
  unit: HandMetricKey,
): { sMax: number; mMax: number; lMax: number } => ({
  ...UNIT_THRESHOLDS_MM[unit],
});

export const getSessionDimensionForUnit = (
  session: HandCalibrationSession,
  unit: HandMetricKey,
): number => {
  switch (unit) {
    case "palm":
      return normalizeDimensionToMillimeters(
        session.handMetrics.palm.widthMm,
        "mm",
      );
    case "fist":
      return normalizeDimensionToMillimeters(
        session.handMetrics.fist.widthMm,
        "mm",
      );
    case "thumb":
      return normalizeDimensionToMillimeters(
        session.handMetrics.thumb.lengthMm,
        "mm",
      );
    case "cuppedHand":
      return normalizeDimensionToMillimeters(
        session.handMetrics.cuppedHand.medianMm,
        "mm",
      );
  }
};

export interface CatalogShadowModeOptions {
  nowIso?: string;
  /** Defaults to SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified (rollback-ready). */
  caliperGatePassed?: boolean;
  /** Optional override to force Shadow Mode rollback lock (`shadow_mode_locked`). */
  shadowModeLocked?: boolean;
  maxShiftRatio?: number;
}

export interface CatalogShadowModeReport {
  mappingVersion: string;
  shadowMode: true;
  caliperGateRequired: true;
  caliperGatePassed: boolean;
  autoPromotionBlocked: boolean;
  blockReasons: CatalogPromotionBlockReason[];
  totalItems: number;
  eligibleCount: number;
  excludedCount: number;
  exclusionBreakdown: Record<HandExclusionReason, number>;
  unitBreakdown: Record<HandMetricKey, number>;
  bucketShiftGate: BucketShiftGateResult;
  baselineBuckets: AbstractSizeBucket[];
  shadowBuckets: AbstractSizeBucket[];
  sampleEligibleEntries: CatalogHandEligibilityResult[];
  sampleExcludedEntries: CatalogHandEligibilityResult[];
  classificationParity: CatalogClassificationParity;
  baselineMappingInput: ReturnType<typeof buildServingMappingInput>;
  shadowMappingInput: ReturnType<typeof buildServingMappingInput>;
}

export interface CatalogClassificationParity {
  comparedCount: number;
  mismatchCount: number;
  samples: {
    id: string;
    legacyDecision: "eligible" | "excluded";
    candidateDecision: "eligible" | "excluded";
    mismatchReason: string | null;
  }[];
}

interface CatalogAggregation {
  eligibleCount: number;
  excludedCount: number;
  exclusionBreakdown: Record<HandExclusionReason, number>;
  unitBreakdown: Record<HandMetricKey, number>;
  baselineBuckets: AbstractSizeBucket[];
  shadowBuckets: AbstractSizeBucket[];
  sampleEligibleEntries: CatalogHandEligibilityResult[];
  sampleExcludedEntries: CatalogHandEligibilityResult[];
  classificationParity: CatalogClassificationParity;
}

const createCatalogAggregation = (): CatalogAggregation => ({
  eligibleCount: 0,
  excludedCount: 0,
  exclusionBreakdown: {
    liquid_beverage: 0,
    packaged_fixed_value: 0,
    spice_or_micro_sweetener: 0,
    powder_or_supplement: 0,
    heterogeneous_composite: 0,
    missing_classification: 0,
  },
  unitBreakdown: { palm: 0, fist: 0, thumb: 0, cuppedHand: 0 },
  baselineBuckets: [],
  shadowBuckets: [],
  sampleEligibleEntries: [],
  sampleExcludedEntries: [],
  classificationParity: { comparedCount: 0, mismatchCount: 0, samples: [] },
});

const getCandidateDecision = (
  result: CatalogHandEligibilityResult,
): "eligible" | "excluded" =>
  result.defaultUnit !== null && result.exclusionReason === null
    ? "eligible"
    : "excluded";

const shouldRecordParitySample = (
  parity: CatalogAggregation["classificationParity"],
  mismatchReason: string | null,
): boolean =>
  parity.samples.length < 12 &&
  (mismatchReason !== null || parity.mismatchCount === 0);

const addDecisionParity = (
  state: CatalogAggregation,
  result: CatalogHandEligibilityResult,
): void => {
  const legacyDecision = result.status;
  const candidateDecision = getCandidateDecision(result);
  const mismatchReason =
    legacyDecision === candidateDecision
      ? null
      : "status_and_mapping_disagree";
  const parity = state.classificationParity;
  parity.comparedCount += 1;
  if (mismatchReason && parity.mismatchCount === 0) parity.samples.length = 0;
  if (mismatchReason) parity.mismatchCount += 1;
  if (shouldRecordParitySample(parity, mismatchReason)) {
    parity.samples.push({
      id: result.id,
      legacyDecision,
      candidateDecision,
      mismatchReason,
    });
  }
};

const addEligibleResult = (
  state: CatalogAggregation,
  result: CatalogHandEligibilityResult,
  baselineSession: HandCalibrationSession,
  shadowSession: HandCalibrationSession,
): void => {
  if (!result.defaultUnit) return;
  const unit = result.defaultUnit;
  const thresholds = getUnitThresholds(unit);
  state.eligibleCount += 1;
  state.unitBreakdown[unit] += 1;
  state.baselineBuckets.push(
    classifyDimensionBucket(
      getSessionDimensionForUnit(baselineSession, unit),
      thresholds,
    ),
  );
  state.shadowBuckets.push(
    classifyDimensionBucket(
      getSessionDimensionForUnit(shadowSession, unit),
      thresholds,
    ),
  );
  if (state.sampleEligibleEntries.length < 12) {
    state.sampleEligibleEntries.push(result);
  }
};

const addExcludedResult = (
  state: CatalogAggregation,
  result: CatalogHandEligibilityResult,
): void => {
  state.excludedCount += 1;
  const reason = result.exclusionReason ?? "missing_classification";
  state.exclusionBreakdown[reason] += 1;
  if (state.sampleExcludedEntries.length < 12) {
    state.sampleExcludedEntries.push(result);
  }
};

const aggregateCatalogItems = (
  items: readonly CatalogHandEligibilityInput[],
  baselineSession: HandCalibrationSession,
  shadowSession: HandCalibrationSession,
): CatalogAggregation => {
  const state = createCatalogAggregation();
  for (const item of items) {
    const result = classifyCatalogHandEligibility(item);
    addDecisionParity(state, result);
    if (result.status === "eligible" && result.defaultUnit) {
      addEligibleResult(state, result, baselineSession, shadowSession);
    } else {
      addExcludedResult(state, result);
    }
  }
  return state;
};

const buildPromotionBlockReasons = (
  shadowModeLocked: boolean,
  caliperGatePassed: boolean,
  bucketShiftGate: BucketShiftGateResult,
): CatalogPromotionBlockReason[] => {
  const reasons: CatalogPromotionBlockReason[] = [];
  if (shadowModeLocked) reasons.push("shadow_mode_locked");
  if (!caliperGatePassed) reasons.push("caliper_gate_pending");
  if (!bucketShiftGate.passed) {
    reasons.push("bucket_shift_gate_exceeded");
  }
  return reasons;
};

const buildShadowMappingInput = (
  shadowMapping: ReturnType<typeof buildServingMappingInput>,
  firstEligible: CatalogHandEligibilityResult | null,
): ReturnType<typeof buildServingMappingInput> => ({
  ...shadowMapping,
  catalogMapping: firstEligible
    ? {
        mappingVersion: CATALOG_HAND_MAPPING_VERSION,
        eligible: true,
        defaultUnit: firstEligible.defaultUnit,
        exclusionReason: null,
        shadowModeOnly: true,
        disclaimerTier: firstEligible.disclaimerTier,
      }
    : {
        mappingVersion: CATALOG_HAND_MAPPING_VERSION,
        eligible: false,
        defaultUnit: null,
        exclusionReason: "missing_classification",
        shadowModeOnly: true,
        disclaimerTier: "recheck_required",
      },
});

/**
 * Evaluates Batch 4 hand-measurement eligibility across a catalog slice (up to
 * the full 13,225-item USDA index) strictly in **Shadow Mode**.
 *
 * Guarantees:
 * - Never mutates live meals or serving defaults.
 * - Enforces Bucket Shift Gate (<= 10%).
 * - Blocks auto-promotion whenever Bucket Shift Gate fails OR Caliper Gate
 *   has not passed on >= 3 devices with a digital caliper within ±1.0 mm.
 */
export const evaluateCatalogShadowMode = (
  items: readonly CatalogHandEligibilityInput[],
  baselineSession: HandCalibrationSession,
  shadowSession: HandCalibrationSession,
  options: CatalogShadowModeOptions = {},
): CatalogShadowModeReport => {
  const nowIso = options.nowIso ?? shadowSession.updatedAt;
  const caliperGatePassed =
    options.caliperGatePassed ?? SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified;
  const shadowModeLocked =
    options.shadowModeLocked ?? SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked;
  const maxShiftRatio = options.maxShiftRatio ?? BUCKET_SHIFT_GATE_MAX_RATIO;
  const aggregation = aggregateCatalogItems(
    items,
    baselineSession,
    shadowSession,
  );
  const bucketShiftGate = evaluateBucketShiftGate(
    aggregation.baselineBuckets,
    aggregation.shadowBuckets,
    maxShiftRatio,
  );
  const blockReasons = buildPromotionBlockReasons(
    shadowModeLocked,
    caliperGatePassed,
    bucketShiftGate,
  );
  const baseMapping = buildServingMappingInput(baselineSession, nowIso);
  const shadowMapping = buildServingMappingInput(shadowSession, nowIso);
  const firstEligible = aggregation.sampleEligibleEntries[0] ?? null;

  return {
    mappingVersion: CATALOG_HAND_MAPPING_VERSION,
    shadowMode: true,
    caliperGateRequired: true,
    caliperGatePassed,
    autoPromotionBlocked: blockReasons.length > 0,
    blockReasons,
    totalItems: items.length,
    eligibleCount: aggregation.eligibleCount,
    excludedCount: aggregation.excludedCount,
    exclusionBreakdown: aggregation.exclusionBreakdown,
    unitBreakdown: aggregation.unitBreakdown,
    bucketShiftGate,
    baselineBuckets: aggregation.baselineBuckets,
    shadowBuckets: aggregation.shadowBuckets,
    sampleEligibleEntries: aggregation.sampleEligibleEntries,
    sampleExcludedEntries: aggregation.sampleExcludedEntries,
    classificationParity: aggregation.classificationParity,
    baselineMappingInput: baseMapping,
    shadowMappingInput: buildShadowMappingInput(shadowMapping, firstEligible),
  };
};
