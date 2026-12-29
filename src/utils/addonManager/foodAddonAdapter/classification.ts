import type { UnknownRecord } from "./types";
import { normalizeContainerKey } from "./foodCandidates";
import { hashString, isRecord, pickString } from "./primitives";
import { readLocalizedField } from "./translations";

export const USDA_CATEGORY_FALLBACKS: Record<number, { en: string; ar: string; icon: string }> = {
  1: { en: "Dairy and Egg Products", ar: "الألبان والبيض", icon: "egg-outline" },
  2: { en: "Spices and Herbs", ar: "التوابل والأعشاب", icon: "leaf-outline" },
  3: { en: "Baby Foods", ar: "أغذية الأطفال", icon: "happy-outline" },
  4: { en: "Fats and Oils", ar: "الدهون والزيوت", icon: "water-outline" },
  5: { en: "Poultry Products", ar: "منتجات الدواجن", icon: "nutrition-outline" },
  6: { en: "Soups, Sauces, and Gravies", ar: "الشوربات والصلصات والمرق", icon: "restaurant-outline" },
  7: { en: "Sausages and Luncheon Meats", ar: "النقانق واللحوم الباردة", icon: "restaurant-outline" },
  8: { en: "Breakfast Cereals", ar: "حبوب الإفطار", icon: "nutrition-outline" },
  9: { en: "Fruits and Fruit Juices", ar: "الفواكه وعصائرها", icon: "nutrition-outline" },
  10: { en: "Pork Products", ar: "منتجات لحم الخنزير", icon: "restaurant-outline" },
  11: { en: "Vegetables and Vegetable Products", ar: "الخضروات ومنتجاتها", icon: "leaf-outline" },
  12: { en: "Nut and Seed Products", ar: "المكسرات والبذور", icon: "nutrition-outline" },
  13: { en: "Beef Products", ar: "منتجات لحم البقر", icon: "restaurant-outline" },
  14: { en: "Beverages", ar: "المشروبات", icon: "water-outline" },
  15: { en: "Finfish and Shellfish Products", ar: "الأسماك والمأكولات البحرية", icon: "fish-outline" },
  16: { en: "Legumes and Legume Products", ar: "البقوليات ومنتجاتها", icon: "leaf-outline" },
  17: { en: "Lamb, Veal, and Game Products", ar: "لحم الضأن والعجل والصيد", icon: "restaurant-outline" },
  18: { en: "Baked Products", ar: "المخبوزات", icon: "restaurant-outline" },
  19: { en: "Sweets", ar: "الحلويات", icon: "ice-cream-outline" },
  20: { en: "Cereal Grains and Pasta", ar: "الحبوب والمعكرونة", icon: "nutrition-outline" },
  21: { en: "Fast Foods", ar: "الوجبات السريعة", icon: "fast-food-outline" },
  22: { en: "Meals, Entrees, and Sides", ar: "الوجبات والأطباق الجانبية", icon: "restaurant-outline" },
  23: { en: "Snacks", ar: "الوجبات الخفيفة", icon: "fast-food-outline" },
  24: { en: "American Indian/Alaska Native Foods", ar: "أطعمة السكان الأصليين", icon: "restaurant-outline" },
  25: { en: "Restaurant Foods", ar: "أطعمة المطاعم", icon: "restaurant-outline" },
  26: { en: "Branded Foods", ar: "الأطعمة المغلفة", icon: "pricetag-outline" },
  27: { en: "Quality Control Materials", ar: "مواد مراقبة الجودة", icon: "flask-outline" },
};

const CATEGORY_RULES: readonly [RegExp, number][] = [
  [/\b(baby|infant)\b|أطفال|رضع/i, 3],
  [/\b(spice|herb|seasoning)\b|توابل|بهارات|أعشاب/i, 2],
  [/\b(fat|oil|butter|ghee)\b|دهون|زيوت|زبدة|سمن/i, 4],
  [/\b(poultry|chicken|turkey|duck)\b|دواجن|دجاج|ديك رومي|بط/i, 5],
  [/\b(soup|sauce|gravy)\b|شوربة|حساء|صلصة|مرق/i, 6],
  [/\b(cured|processed meat|sausage|bacon|luncheon)\b|نقانق|لحوم باردة|لانشون/i, 7],
  [/\b(breakfast cereal)\b|حبوب الإفطار/i, 8],
  [/\b(fruit|fruits)\b|فواكه|فاكهة/i, 9],
  [/\b(pork)\b|خنزير/i, 10],
  [/\b(vegetable|vegetables|veggie|veggies)\b|خضروات|خضار/i, 11],
  [/\b(nut|nuts|seed|seeds)\b|مكسرات|بذور/i, 12],
  [/\b(beef|steak)\b|لحم بقري|لحم بقر|ستيك/i, 13],
  [/\b(beverage|beverages|drink|drinks)\b|مشروبات|مشروب/i, 14],
  [/\b(fish|seafood|shellfish|salmon|tuna|shrimp)\b|أسماك|سمك|مأكولات بحرية|روبيان/i, 15],
  [/\b(legume|legumes|bean|beans|lentil|chickpea)\b|بقوليات|فاصوليا|عدس|حمص/i, 16],
  [/\b(lamb|veal|game)\b|ضأن|عجل|صيد/i, 17],
  [/\b(baked|bakery|bread|pastry|cake|muffin)\b|مخبوزات|خبز|معجنات|كيك/i, 18],
  [/\b(sweet|sweets|candy|dessert|chocolate)\b|حلويات|حلوى|شوكولاتة/i, 19],
  [/\b(cereal|grain|grains|pasta|rice|oats)\b|حبوب|معكرونة|أرز|شوفان/i, 20],
  [/\b(fast food)\b|وجبات سريعة/i, 21],
  [/\b(meal|meals|entree|entrees|dish|dishes|bowl|bowls|recipe|recipes|keto meal|keto meals)\b|وجبات|وجبة|طبق|أطباق|وصفة/i, 22],
  [/\b(snack|snacks|chips|cracker|crisps|popcorn)\b|وجبات خفيفة|سناكس|مقرمشات/i, 23],
  [/\b(restaurant)\b|مطاعم/i, 25],
  [/\b(branded|packaged|commercial)\b|مغلف|تجاري/i, 26],
];


const DRINK_CATEGORY_RE =
  /\b(beverage|beverages|drink|drinks|juice|soda|coffee|tea|smoothie|shake|milkshake|water|kombucha)\b|مشروب|مشروبات|عصير|قهوة|شاي|سموذي|ماء/i;
const DRINK_NAME_RE =
  /\b(juice|soda|cola|lemonade|limeade|coffee|espresso|latte|cappuccino|mocha|americano|tea|chai|matcha|smoothie|milkshake|shake|kombucha|lemonade|drink|beverage|water|milk|kefir|lassi|ayran|horchata)\b|عصير|قهوة|شاي|سموذي|ميلك شيك|مشروب|ماء|حليب|لبن/i;
const DRINK_NAME_EXCLUDE_RE =
  /\b(cheese|yogurt|milk chocolate|ice cream|soup|sauce|dressing|oil|bread|chicken|beef|fish|rice|salad|cake|cookie)\b|جبن|زبادي|شوكولاتة الحليب|آيس كريم|شوربة|صلصة|زيت|خبز|دجاج|لحم|سمك|أرز|سلطة|كيك|بسكويت/i;

interface ResolveItemTypeParams {
  record: UnknownRecord;
  categoryText: string;
  nameEn: string;
  containerKey: string;
  categoryId: number;
}

const resolveExplicitItemType = (
  explicit: string | undefined,
): "food" | "drink" | null => {
  if (!explicit) return null;
  if (/drink|beverage|liquid/i.test(explicit)) return "drink";
  if (/food|meal|recipe|dish|solid/i.test(explicit)) return "food";
  return null;
};

const hasDrinkContainerKey = (containerKey: string): boolean => {
  const normalized = normalizeContainerKey({ key: containerKey });
  if (normalized.includes("drink")) return true;
  return normalized.includes("beverage");
};

const isDrinkName = (nameEn: string): boolean => {
  if (!DRINK_NAME_RE.test(nameEn)) return false;
  return !DRINK_NAME_EXCLUDE_RE.test(nameEn);
};

export const resolveItemType = (
  params: ResolveItemTypeParams,
): "food" | "drink" => {
  const explicit = pickString(
    params.record.itemType,
    params.record.item_type,
    params.record.foodType,
    params.record.food_type,
    params.record.type,
    params.record.kind,
  );
  const explicitType = resolveExplicitItemType(explicit);
  if (explicitType) return explicitType;
  if (hasDrinkContainerKey(params.containerKey)) return "drink";
  if (params.categoryId === 14) return "drink";
  if (DRINK_CATEGORY_RE.test(params.categoryText)) return "drink";
  if (isDrinkName(params.nameEn)) return "drink";
  return "food";
};

interface CategoryTexts {
  en?: string;
  ar?: string;
}

const resolveCategoryTexts = (record: UnknownRecord): CategoryTexts => {
  const categoryRaw =
    record.category ?? record.categoryName ?? record.category_name;
  return {
    en: pickString(
      readLocalizedField(categoryRaw, "en"),
      typeof record.category === "string" ? record.category : undefined,
      typeof record.categoryName === "string"
        ? record.categoryName
        : undefined,
      typeof record.category_description === "string"
        ? record.category_description
        : undefined,
    ),
    ar: pickString(
      readLocalizedField(categoryRaw, "ar"),
      typeof record.category_ar === "string" ? record.category_ar : undefined,
    ),
  };
};

const resolveExplicitCategoryId = (
  record: UnknownRecord,
): number | undefined => {
  const raw =
    record.categoryId ?? record.category_id ?? record.wweia_category_number;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return undefined;
  if (!(parsed > 0)) return undefined;
  if (!(parsed <= 27)) return undefined;
  return parsed;
};

const resolveExplicitCategory = (
  record: UnknownRecord,
  texts: CategoryTexts,
  categories: Map<number, { en: string; ar: string; icon: string }>,
): { categoryId: number; description?: string; descriptionAr?: string } | null => {
  const explicitId = resolveExplicitCategoryId(record);
  if (explicitId === undefined) return null;
  const fallback = USDA_CATEGORY_FALLBACKS[explicitId];
  if (fallback) categories.set(explicitId, fallback);
  return {
    categoryId: explicitId,
    description: texts.en ?? fallback?.en,
    descriptionAr: texts.ar ?? fallback?.ar,
  };
};

const hasAnyCategoryText = (texts: CategoryTexts): boolean => {
  if (texts.en) return true;
  return Boolean(texts.ar);
};

const findCategoryRuleId = (
  searchableCategoryText: string,
): number | undefined => {
  for (const [regex, id] of CATEGORY_RULES) {
    if (regex.test(searchableCategoryText)) return id;
  }
  return undefined;
};

const buildRuleCategory = (
  ruleId: number,
  texts: CategoryTexts,
  categories: Map<number, { en: string; ar: string; icon: string }>,
): { categoryId: number; description?: string; descriptionAr?: string } => {
  const fallback = USDA_CATEGORY_FALLBACKS[ruleId];
  if (fallback) categories.set(ruleId, fallback);
  return {
    categoryId: ruleId,
    description: texts.en ?? fallback?.en,
    descriptionAr: texts.ar ?? fallback?.ar,
  };
};

const buildSyntheticCategory = (
  searchableCategoryText: string,
  texts: CategoryTexts,
  categories: Map<number, { en: string; ar: string; icon: string }>,
): { categoryId: number; description?: string; descriptionAr?: string } => {
  const hash = hashString({ input: searchableCategoryText });
  const syntheticId = 100_000 + (hash % 800_000);
  const en = texts.en ?? texts.ar ?? "Foods";
  const ar = texts.ar ?? texts.en ?? "أطعمة";
  categories.set(syntheticId, { en, ar, icon: "restaurant-outline" });
  return {
    categoryId: syntheticId,
    description: en,
    descriptionAr: ar,
  };
};

interface ResolveCategoryParams {
  record: UnknownRecord;
  itemType: "food" | "drink";
  categories: Map<number, { en: string; ar: string; icon: string }>;
}

export const resolveCategory = (
  params: ResolveCategoryParams,
): {
  categoryId: number;
  description?: string;
  descriptionAr?: string;
} => {
  const texts = resolveCategoryTexts(params.record);
  const explicit = resolveExplicitCategory(
    params.record,
    texts,
    params.categories,
  );
  if (explicit) return explicit;

  if (hasAnyCategoryText(texts)) {
    const searchableCategoryText = `${texts.en ?? ""} ${texts.ar ?? ""}`;
    const ruleId = findCategoryRuleId(searchableCategoryText);
    if (ruleId !== undefined) {
      return buildRuleCategory(ruleId, texts, params.categories);
    }
    return buildSyntheticCategory(
      searchableCategoryText,
      texts,
      params.categories,
    );
  }

  if (params.itemType === "drink") {
    const fallback = USDA_CATEGORY_FALLBACKS[14];
    params.categories.set(14, fallback);
    return {
      categoryId: 14,
      description: fallback.en,
      descriptionAr: fallback.ar,
    };
  }

  return { categoryId: 0 };
};

export const extractImage = (record: UnknownRecord): string => {
  const direct = pickString(
    record.imageUrl,
    record.image_url,
    record.highResImage,
    record.high_res_image,
    record.image,
    record.photo,
    record.thumbnailUrl,
    record.thumbnail_url,
    record.thumbnail,
    record.imageURL,
  );
  if (direct && isDirectImageReference(direct)) return direct;
  const nested = isRecord(record.images)
    ? pickString(
        record.images.high,
        record.images.full,
        record.images.url,
        record.images.thumb,
      )
    : undefined;
  if (nested) return nested;
  const imageName = pickString(record.imageName, record.image_name);
  return imageName ?? "";
};

const isDirectImageReference = (value: string): boolean => {
  if (/^(https?:|data:|file:|content:|asset:|\/|\.\/)/i.test(value)) {
    return true;
  }
  return /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(value);
};
