/**
 * Drink-compatibility food filter for `mealTime === "drink"`.
 * Keeps beverages, dairy/plant milks, yogurts/kefir, fruits/juices,
 * smoothie-ready greens/roots, drink spices/herbs, oats, nut butters/seeds,
 * and sweeteners while excluding solid savory meals, meats, fish, breads,
 * cheeses, cooked dishes, snacks, and oils.
 */

export interface DrinkFilterCandidate {
  id?: string;
  categoryId?: number;
  category_id?: number;
  name?: string;
  name_en?: string;
  name_ar?: string;
}

/** USDA category IDs that may appear in Drink category filter UI */
export const DRINK_RELEVANT_CATEGORY_IDS: readonly number[] = [
  14, // Beverages (all allowed)
  9,  // Fruits and Fruit Juices
  1,  // Dairy and Egg Products (milk/yogurt/kefir/whey only, no eggs/cheese)
  12, // Nut and Seed Products (nut butters, chia, flax, coconut milk/cream, nuts)
  19, // Sweets (honey, syrups, cocoa, sugar, sorbet)
  2,  // Spices and Herbs (cinnamon, ginger, mint, cardamom, vanilla, turmeric)
  11, // Vegetables and Vegetable Products (juices & smoothie greens/roots only)
  8,  // Breakfast Cereals (oats/malt only)
  16, // Legumes (soymilk/soy protein only)
  20, // Cereal Grains (oats/malt only)
  21, // Fast Foods (smoothies/shakes/coffee/tea/drinks only)
  25, // Restaurant Foods (coffee/tea/juice/smoothies/drinks only)
] as const;

const DRINK_RELEVANT_SET = new Set<number>(DRINK_RELEVANT_CATEGORY_IDS);

// Categories that are unconditionally non-drink (poultry, beef, pork, fish, lamb, soups, baked, snacks, oils, meals, sausages, baby foods)
const ALWAYS_EXCLUDED_CATEGORY_IDS = new Set<number>([
  3, 4, 5, 6, 7, 10, 13, 15, 17, 18, 22, 23, 24, 26, 27,
]);

const DAIRY_INCLUDE_RE =
  /\b(milk|buttermilk|yogurt|yoghurt|kefir|whey|cream|eggnog|cocoa|chocolate|shake|milkshake|protein|casein|ice cream|sherbet|gelato)\b|حليب|لبن|زبادي|روب|كيفر|مصل|كريمة|كاكاو|ميلك شيك/i;
const DAIRY_EXCLUDE_RE =
  /\b(cheese|cheddar|mozzarella|parmesan|swiss|feta|gouda|brie|provolone|ricotta|cottage|cream cheese|egg|eggs|omelet|omelette|scrambled|poached|boiled|fried|quiche|custard|butterfat)\b|جبن|بيض|عجة|أومليت|زبدة/i;

const FRUIT_EXCLUDE_RE =
  /\b(pie filling|candied|glazed|fritter|cobbler|strudel|chutney|relish|chips|crisp)\b|حشوة فطيرة|مقرمش|شيبس/i;

const SPICE_INCLUDE_RE =
  /\b(cinnamon|ginger|mint|peppermint|spearmint|cardamom|turmeric|vanilla|nutmeg|clove|anise|fennel|hibiscus|chamomile|lavender|basil|cocoa|matcha|tea|fenugreek|carob|saffron|allspice|lemongrass)\b|قرفة|زنجبيل|نعناع|هيل|حبهان|كركم|فانيليا|قرنفل|يانسون|شمر|كركديه|بابونج|خزامى|ريحان|كاكاو|شاي|حلبة|خروب|زعفران|عشبة الليمون/i;

const VEG_INCLUDE_RE =
  /\b(juice|carrot|carrots|beet|beets|beetroot|spinach|kale|celery|cucumber|wheatgrass|parsley|cilantro|coriander|ginger|aloe|avocado|pumpkin|watercress|arugula|chard)\b|عصير|جزر|شمندر|بنجر|سبانخ|كيل|كرفس|خيار|بقدونس|كزبرة|زنجبيل|صبار|أفوكادو|جرجير/i;
const VEG_EXCLUDE_RE =
  /\b(fried|fries|french fried|hash brown|mashed|baked|roasted|chips|pickle|pickled|olive|olives|coleslaw|salad|potato|potatoes|corn|onion|garlic|mushroom|broccoli|cauliflower|cabbage|pea|peas|bean|beans|lentil|soup|stew|sauce|catsup|ketchup|paste|cured|canned.*salt)\b|مقلي|بطاطس|مخلل|زيتون|سلطة|بصل|ثوم|فطر|بروكلي|قرنبيط|ملفوف|بازلاء|فاصوليا|شوربة|صلصة/i;

const NUT_SEED_INCLUDE_RE =
  /\b(butter|milk|water|cream|chia|flax|flaxseed|linseed|hemp|sesame|tahini|almond|almonds|cashew|walnut|walnuts|hazelnut|pistachio|pecan|macadamia|coconut)\b|زبدة|حليب|ماء جوز|كريمة|شيا|كتان|قنب|سمسم|طحينة|لوز|كاجو|جوز|بندق|فستق|فول سوداني|جوز الهند/i;
const NUT_SEED_EXCLUDE_RE =
  /\b(salted|honey roasted|oil roasted|candied|glaze|tamari|smoked|barbecue|nacho|mix)\b|مملح|محمص بالزيت/i;

const LEGUME_INCLUDE_RE =
  /\b(soymilk|soy milk|soy beverage|soy drink|soy protein|almond milk)\b|حليب الصويا|حليب صويا|بروتين الصويا/i;

const SWEET_INCLUDE_RE =
  /\b(honey|syrup|sugar|agave|molasses|stevia|cocoa|chocolate|sorbet|sherbet|fruit drink|drink mix|punch|ade|nectar)\b|عسل|شراب|سكر|مولاس|ستيفيا|كاكاو|شوكولاتة|سوربيه/i;
const SWEET_EXCLUDE_RE =
  /\b(candy bar|candies|cookie|cake|pie|frosting|icing|chews|taffy|brittle|caramel roll|fudge|marshmallow|gelatin dessert|pudding|fruit leather|rolls)\b|حلوى|كوكي|كيك|فطيرة|تغليفة|مضغ|مارشميلو|بودينغ|لفائف/i;

const GRAIN_CEREAL_INCLUDE_RE =
  /\b(oats|oatmeal|oat bran|oat flour|oat milk|wheat germ|malt|malted)\b|شوفان|نخالة الشوفان|دقيق الشوفان|حليب الشوفان|جنين القمح|شعير/i;
const GRAIN_CEREAL_EXCLUDE_RE =
  /\b(cooked|pasta|spaghetti|macaroni|noodle|noodles|rice|couscous|quinoa|cornmeal|flour.*self|biscuit|pancake|waffle|muffin|bread|crackers)\b|مطبوخ|معكرونة|نودلز|أرز|كسكس|كينوا|دقيق الذرة|خبز|فطيرة/i;

const RESTAURANT_FASTFOOD_DRINK_RE =
  /\b(coffee|espresso|latte|cappuccino|mocha|americano|macchiato|tea|chai|matcha|smoothie|milkshake|shake|frappe|soda|cola|lemonade|limeade|juice|horchata|water|milk|cocoa|hot chocolate|slush|slushy|drink|beverage)\b|قهوة|إسبريسو|لاتيه|كابتشينو|موكا|شاي|سموذي|ميلك شيك|صودا|كولا|ليموناضة|عصير|ماء|حليب|مشروب|كاكاو/i;
const RESTAURANT_FASTFOOD_EXCLUDE_RE =
  /\b(burger|cheeseburger|hamburger|sandwich|taco|burrito|enchilada|quesadilla|nachos|pizza|fries|nugget|chicken|beef|pork|fish|shrimp|steak|wings|salad|soup|chili|pancake|waffle|biscuit|cookie|donut|muffin|pie)\b|برجر|شطيرة|ساندويتش|تاكو|بوريتو|بيتزا|بطاطس|دجاج|لحم|سمك|روبيان|أجنحة|سلطة|شوربة/i;

const SAVORY_OR_MEAT_GLOBAL_EXCLUDE_RE =
  /\b(beef|pork|chicken|turkey|duck|lamb|veal|bacon|ham|sausage|salami|bologna|frankfurter|hot dog|fish|salmon|tuna|cod|trout|shrimp|crab|lobster|oyster|clam|squid|meatball|burger|cheeseburger|taco|burrito|pizza|spaghetti|lasagna|macaroni|noodles|gravy|ketchup|mayonnaise|mustard|broth|bouillon)\b|لحم بقري|لحم خنزير|دجاج|ديك رومي|لحم ضأن|سجق|نقانق|سمك|سلمون|تونة|روبيان|جمبري|برجر|بيتزا|معكرونة|مايونيز|كاتشب/i;

export function isFoodAllowedForDrinkSearch(
  food: DrinkFilterCandidate,
): boolean {
  const categoryId = food.categoryId ?? food.category_id ?? 0;
  const text = `${food.name_en ?? ""} ${food.name_ar ?? ""} ${food.name ?? ""}`.trim();

  // Beverages category: allow unless an obvious savory soup/gravy slipped in
  if (categoryId === 14) {
    return !/\b(gravy|broth|bouillon)\b/i.test(text);
  }

  // Always disallow explicitly solid/savory/meat/baked/snack/oil categories
  if (categoryId > 0 && ALWAYS_EXCLUDED_CATEGORY_IDS.has(categoryId)) {
    return false;
  }

  // Guard against savory meats/fast-food phrases across mixed/uncategorized entries
  if (SAVORY_OR_MEAT_GLOBAL_EXCLUDE_RE.test(text)) {
    return false;
  }

  if (categoryId === 9) {
    return !FRUIT_EXCLUDE_RE.test(text);
  }

  if (categoryId === 1) {
    if (DAIRY_EXCLUDE_RE.test(text)) return false;
    return DAIRY_INCLUDE_RE.test(text);
  }

  if (categoryId === 2) {
    return SPICE_INCLUDE_RE.test(text);
  }

  if (categoryId === 11) {
    if (VEG_EXCLUDE_RE.test(text)) return false;
    return VEG_INCLUDE_RE.test(text);
  }

  if (categoryId === 12) {
    if (NUT_SEED_EXCLUDE_RE.test(text)) return false;
    return NUT_SEED_INCLUDE_RE.test(text);
  }

  if (categoryId === 16) {
    return LEGUME_INCLUDE_RE.test(text);
  }

  if (categoryId === 19) {
    if (SWEET_EXCLUDE_RE.test(text)) return false;
    return SWEET_INCLUDE_RE.test(text);
  }

  if (categoryId === 8 || categoryId === 20) {
    if (GRAIN_CEREAL_EXCLUDE_RE.test(text)) return false;
    return GRAIN_CEREAL_INCLUDE_RE.test(text);
  }

  if (categoryId === 21 || categoryId === 25) {
    if (RESTAURANT_FASTFOOD_EXCLUDE_RE.test(text)) return false;
    return RESTAURANT_FASTFOOD_DRINK_RE.test(text);
  }

  // Uncategorized / custom foods: check positive beverage or dairy/fruit/sweet/spice cues
  return (
    RESTAURANT_FASTFOOD_DRINK_RE.test(text) ||
    DAIRY_INCLUDE_RE.test(text) ||
    SWEET_INCLUDE_RE.test(text)
  );
}

export function isCategoryRelevantForDrink(categoryId: number): boolean {
  return DRINK_RELEVANT_SET.has(categoryId);
}
