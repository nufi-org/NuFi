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

const buildExcludedResult = (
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

const buildEligibleResult = (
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

/**
 * Classifies a single food catalog record for Batch 4 hand-measurement
 * eligibility in **Shadow Mode ONLY**. Pure TypeScript, zero network or I/O.
 */
export const classifyCatalogHandEligibility = (
  input: CatalogHandEligibilityInput,
): CatalogHandEligibilityResult => {
  const en = (input.nameEn ?? "").trim();
  const ar = (input.nameAr ?? "").trim();
  const combined = `${en} ${ar}`.trim();

  if (!combined || input.categoryId === USDA_CATEGORY_IDS.qualityControl) {
    return buildExcludedResult(
      input,
      "missing_classification",
      !combined ? "empty_description" : "usda_cat_27_qc",
    );
  }

  // 1. Packaged / branded fixed-value items
  if (
    input.categoryId === USDA_CATEGORY_IDS.branded ||
    input.source === "branded" ||
    Boolean(input.brandOwner && input.brandOwner.trim().length > 0) ||
    KNOWN_BRAND_PREFIX_REGEX.test(en) ||
    PACKAGED_FIXED_REGEX.test(combined)
  ) {
    return buildExcludedResult(
      input,
      "packaged_fixed_value",
      input.categoryId === USDA_CATEGORY_IDS.branded || input.source === "branded"
        ? "usda_cat_26_branded"
        : "packaged_or_brand_pattern",
    );
  }

  // 2. Spices, dry herbs & micro-sweeteners (checked before powders so ground spices stay under spices)
  if (
    input.categoryId === USDA_CATEGORY_IDS.spicesAndHerbs ||
    SPICE_OR_SWEETENER_REGEX.test(combined)
  ) {
    return buildExcludedResult(
      input,
      "spice_or_micro_sweetener",
      input.categoryId === USDA_CATEGORY_IDS.spicesAndHerbs
        ? "usda_cat_2_spices_herbs"
        : "spice_or_sweetener_pattern",
    );
  }

  // 3. Powders & supplements (strict before liquid/solid checks)
  if (
    input.categoryId === USDA_CATEGORY_IDS.babyFoods ||
    POWDER_OR_SUPPLEMENT_REGEX.test(combined)
  ) {
    return buildExcludedResult(
      input,
      "powder_or_supplement",
      input.categoryId === USDA_CATEGORY_IDS.babyFoods
        ? "usda_cat_3_baby_formula"
        : "powder_or_supplement_pattern",
    );
  }

  // 4. Liquids, beverages, soups, sauces, oils
  const isSolidDairyException =
    input.categoryId === USDA_CATEGORY_IDS.dairyAndEggs &&
    SOLID_MILK_EXCEPTION_REGEX.test(combined) &&
    !/\b(sauce|soup|drink|shake|smoothie|liquid|beverage)\b/i.test(combined);

  if (
    input.categoryId === USDA_CATEGORY_IDS.beverages ||
    input.categoryId === USDA_CATEGORY_IDS.soupsSaucesGravies ||
    (input.categoryId === USDA_CATEGORY_IDS.fatsAndOils &&
      /\b(oil|shortening|drippings|dressing|mayo|liquid|spray)\b/i.test(combined)) ||
    (!isSolidDairyException && LIQUID_BEVERAGE_REGEX.test(combined))
  ) {
    return buildExcludedResult(
      input,
      "liquid_beverage",
      input.categoryId === USDA_CATEGORY_IDS.beverages
        ? "usda_cat_14_beverages"
        : input.categoryId === USDA_CATEGORY_IDS.soupsSaucesGravies
          ? "usda_cat_6_soups_sauces"
          : "liquid_beverage_pattern",
    );
  }

  // 5. Heterogeneous composite meals, fast foods, restaurant dishes
  if (
    input.categoryId === USDA_CATEGORY_IDS.fastFoods ||
    input.categoryId === USDA_CATEGORY_IDS.restaurantFoods ||
    input.categoryId === USDA_CATEGORY_IDS.mealsEntreesSides ||
    HETEROGENEOUS_COMPOSITE_REGEX.test(combined)
  ) {
    return buildExcludedResult(
      input,
      "heterogeneous_composite",
      input.categoryId === USDA_CATEGORY_IDS.fastFoods
        ? "usda_cat_21_fast_foods"
        : input.categoryId === USDA_CATEGORY_IDS.restaurantFoods
          ? "usda_cat_25_restaurant"
          : input.categoryId === USDA_CATEGORY_IDS.mealsEntreesSides
            ? "usda_cat_22_meals_entrees"
            : "composite_dish_pattern",
    );
  }

  // --- Eligible mapping to canonical hand unit ---

  // Fats/spreads/dense cheese cubes -> thumb
  if (
    input.categoryId === USDA_CATEGORY_IDS.fatsAndOils ||
    UNIT_THUMB_REGEX.test(combined)
  ) {
    return buildEligibleResult(input, "thumb", "unit_thumb_fat_spread_cheese");
  }

  // Loose nuts, seeds, berries, dried fruit, popcorn -> cuppedHand (derived_range_only)
  if (
    input.categoryId === USDA_CATEGORY_IDS.nutsAndSeeds ||
    input.categoryId === USDA_CATEGORY_IDS.snacks ||
    UNIT_CUPPED_HAND_REGEX.test(combined)
  ) {
    return buildEligibleResult(
      input,
      "cuppedHand",
      input.categoryId === USDA_CATEGORY_IDS.nutsAndSeeds
        ? "usda_cat_12_nuts_seeds"
        : "unit_cupped_loose_items",
    );
  }

  // Dense protein slabs -> palm
  if (
    input.categoryId === USDA_CATEGORY_IDS.poultry ||
    input.categoryId === USDA_CATEGORY_IDS.beef ||
    input.categoryId === USDA_CATEGORY_IDS.pork ||
    input.categoryId === USDA_CATEGORY_IDS.lambVealGame ||
    input.categoryId === USDA_CATEGORY_IDS.finfishShellfish ||
    input.categoryId === USDA_CATEGORY_IDS.curedProcessedMeats ||
    UNIT_PALM_REGEX.test(combined)
  ) {
    return buildEligibleResult(input, "palm", "unit_palm_dense_protein");
  }

  // Cooked grains, legumes, vegetables, whole fruits, baked singles -> fist
  if (
    input.categoryId === USDA_CATEGORY_IDS.cerealGrainsPasta ||
    input.categoryId === USDA_CATEGORY_IDS.legumes ||
    input.categoryId === USDA_CATEGORY_IDS.vegetables ||
    input.categoryId === USDA_CATEGORY_IDS.fruitsAndJuices ||
    input.categoryId === USDA_CATEGORY_IDS.breakfastCereals ||
    input.categoryId === USDA_CATEGORY_IDS.bakedProducts ||
    input.categoryId === USDA_CATEGORY_IDS.sweets ||
    input.categoryId === USDA_CATEGORY_IDS.dairyAndEggs ||
    UNIT_FIST_REGEX.test(combined)
  ) {
    return buildEligibleResult(input, "fist", "unit_fist_volume_food");
  }

  // Unclassified items fail closed into Shadow Mode exclusion.
  return buildExcludedResult(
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
): CatalogHandEligibilityInput => ({
  id: `usda_${row[0]}`,
  fdcId: row[0],
  categoryId: row[1],
  nameEn: row[2],
  nameAr: row[3],
  source: row[9] ?? "sr_legacy",
});

const getUnitThresholds = (unit: HandMetricKey) => {
  switch (unit) {
    case "palm":
      return { sMax: 74, mMax: 84, lMax: 94 };
    case "fist":
      return { sMax: 76, mMax: 88, lMax: 100 };
    case "thumb":
      return { sMax: 50, mMax: 58, lMax: 66 };
    case "cuppedHand":
      return { sMax: 68, mMax: 78, lMax: 88 };
  }
};

const getSessionDimensionForUnit = (
  session: HandCalibrationSession,
  unit: HandMetricKey,
): number => {
  switch (unit) {
    case "palm":
      return session.handMetrics.palm.widthMm;
    case "fist":
      return session.handMetrics.fist.widthMm;
    case "thumb":
      return session.handMetrics.thumb.lengthMm;
    case "cuppedHand":
      return session.handMetrics.cuppedHand.medianMm;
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
  baselineMappingInput: ReturnType<typeof buildServingMappingInput>;
  shadowMappingInput: ReturnType<typeof buildServingMappingInput>;
}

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

  const exclusionBreakdown: Record<HandExclusionReason, number> = {
    liquid_beverage: 0,
    packaged_fixed_value: 0,
    spice_or_micro_sweetener: 0,
    powder_or_supplement: 0,
    heterogeneous_composite: 0,
    missing_classification: 0,
  };

  const unitBreakdown: Record<HandMetricKey, number> = {
    palm: 0,
    fist: 0,
    thumb: 0,
    cuppedHand: 0,
  };

  const baselineBuckets: AbstractSizeBucket[] = [];
  const shadowBuckets: AbstractSizeBucket[] = [];
  const sampleEligibleEntries: CatalogHandEligibilityResult[] = [];
  const sampleExcludedEntries: CatalogHandEligibilityResult[] = [];

  let eligibleCount = 0;
  let excludedCount = 0;

  for (const item of items) {
    const result = classifyCatalogHandEligibility(item);
    if (result.status === "eligible" && result.defaultUnit) {
      eligibleCount += 1;
      unitBreakdown[result.defaultUnit] += 1;
      const thresholds = getUnitThresholds(result.defaultUnit);
      baselineBuckets.push(
        classifyDimensionBucket(
          getSessionDimensionForUnit(baselineSession, result.defaultUnit),
          thresholds,
        ),
      );
      shadowBuckets.push(
        classifyDimensionBucket(
          getSessionDimensionForUnit(shadowSession, result.defaultUnit),
          thresholds,
        ),
      );
      if (sampleEligibleEntries.length < 12) {
        sampleEligibleEntries.push(result);
      }
    } else {
      excludedCount += 1;
      const reason = result.exclusionReason ?? "missing_classification";
      exclusionBreakdown[reason] += 1;
      if (sampleExcludedEntries.length < 12) {
        sampleExcludedEntries.push(result);
      }
    }
  }

  const bucketShiftGate = evaluateBucketShiftGate(
    baselineBuckets,
    shadowBuckets,
    maxShiftRatio,
  );

  const blockReasons: CatalogPromotionBlockReason[] = [];
  if (shadowModeLocked) {
    blockReasons.push("shadow_mode_locked");
  }
  if (!caliperGatePassed) {
    blockReasons.push("caliper_gate_pending");
  }
  if (!bucketShiftGate.passed) {
    blockReasons.push("bucket_shift_gate_exceeded");
  }

  // Unlocks inside Shadow Mode only when rollback lock is false, Caliper Gate passes,
  // and Bucket Shift Gate stays <= 10%.
  const autoPromotionBlocked = blockReasons.length > 0;

  const baseMapping = buildServingMappingInput(baselineSession, nowIso);
  const shadowMapping = buildServingMappingInput(shadowSession, nowIso);
  const firstEligible = sampleEligibleEntries[0] ?? null;

  return {
    mappingVersion: CATALOG_HAND_MAPPING_VERSION,
    shadowMode: true,
    caliperGateRequired: true,
    caliperGatePassed,
    autoPromotionBlocked,
    blockReasons,
    totalItems: items.length,
    eligibleCount,
    excludedCount,
    exclusionBreakdown,
    unitBreakdown,
    bucketShiftGate,
    baselineBuckets,
    shadowBuckets,
    sampleEligibleEntries,
    sampleExcludedEntries,
    baselineMappingInput: baseMapping,
    shadowMappingInput: {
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
    },
  };
};
