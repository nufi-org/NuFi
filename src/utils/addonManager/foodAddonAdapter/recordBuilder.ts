import type {
  AddonFoodDetails,
  AddonFoodMeasurement,
  AddonFoodRecord,
  UnknownRecord,
} from "./types";
import {
  extractFoodNameFromTranslationKey,
  extractNames,
  extractTranslationText,
  readLocalizedField,
  resolveTranslationNode,
} from "./translations";
import {
  type RawFoodCandidate,
  resolveRecordId,
} from "./foodCandidates";
import {
  extractImage,
  resolveCategory,
  resolveItemType,
} from "./classification";
import {
  buildNutrientProfile,
  type NutrientProfile,
} from "./nutrientProfile";
import {
  extractServingGrams,
  extractServingScale,
  parseMeasurements,
} from "./measurements";
import { isRecord, pickString, splitAliases } from "./primitives";

const getRecordIdText = (record: UnknownRecord): string | undefined => {
  if (typeof record.id === "string") return String(record.id);
  if (typeof record.id === "number") return String(record.id);
  return undefined;
};

const resolveFoodTranslationContext = (
  rawRecord: UnknownRecord,
  translations: unknown,
) => {
  const translationKey = pickString(
    rawRecord.translationKey,
    rawRecord.translation_key,
  );
  const itemId = getRecordIdText(rawRecord);
  const itemName = pickString(
    typeof rawRecord.name_en === "string" ? rawRecord.name_en : undefined,
    typeof rawRecord.name === "string" ? rawRecord.name : undefined,
  );
  return {
    translationKey,
    translationNodeEn: resolveTranslationNode({
      translations,
      language: "en",
      translationKey,
      itemId,
      itemName,
    }),
    translationNodeAr: resolveTranslationNode({
      translations,
      language: "ar",
      translationKey,
      itemId,
      itemName,
    }),
  };
};

const resolveFoodNames = (params: {
  rawRecord: UnknownRecord;
  translationNodeEn: unknown;
  translationNodeAr: unknown;
  translationKey: string | undefined;
  id: string;
}): { nameEn?: string; nameAr?: string; name: string } | null => {
  const names = extractNames(
    params.rawRecord,
    params.translationNodeEn,
    params.translationNodeAr,
  );
  if (names.name) return names;
  const fallbackName = extractFoodNameFromTranslationKey(
    params.translationKey,
    params.id,
  );
  if (!fallbackName) return null;
  return {
    name: fallbackName,
    nameEn: names.nameEn ?? fallbackName,
    nameAr: names.nameAr ?? fallbackName,
  };
};

interface TranslationDescriptions {
  descriptionEn?: string;
  descriptionAr?: string;
  servingEn?: string;
  servingAr?: string;
}

const extractTranslationDescriptions = (
  translationNodeEn: unknown,
  translationNodeAr: unknown,
): TranslationDescriptions => ({
  descriptionEn: extractTranslationText(
    translationNodeEn,
    ["description", "details", "notes", "text"],
    "en",
  ),
  descriptionAr: extractTranslationText(
    translationNodeAr,
    ["description", "details", "notes", "text"],
    "ar",
  ),
  servingEn: extractTranslationText(
    translationNodeEn,
    ["serving", "portion", "servingLabel", "serving_description"],
    "en",
  ),
  servingAr: extractTranslationText(
    translationNodeAr,
    ["serving", "portion", "servingLabel", "serving_description"],
    "ar",
  ),
});

const joinIngredientsArray = (value: unknown[]): string | undefined => {
  const parts = value.filter(
    (item): item is string => typeof item === "string",
  );
  if (parts.length === 0) return undefined;
  return parts.join(", ");
};

const resolveIngredients = (rawRecord: UnknownRecord): string | undefined => {
  const arrayValue = Array.isArray(rawRecord.ingredients)
    ? joinIngredientsArray(rawRecord.ingredients)
    : undefined;
  return pickString(
    typeof rawRecord.ingredients === "string"
      ? rawRecord.ingredients
      : undefined,
    arrayValue,
    typeof rawRecord.ingredientsText === "string"
      ? rawRecord.ingredientsText
      : undefined,
    typeof rawRecord.ingredients_text === "string"
      ? rawRecord.ingredients_text
      : undefined,
  );
};

const resolveDescriptionText = (
  rawRecord: UnknownRecord,
  descriptions: TranslationDescriptions,
): string | undefined =>
  pickString(
    readLocalizedField(rawRecord.description_en, "en"),
    typeof rawRecord.description === "string"
      ? rawRecord.description
      : undefined,
    descriptions.descriptionEn,
    readLocalizedField(rawRecord.details, "en"),
    readLocalizedField(rawRecord.notes, "en"),
  );

const resolveDescriptionAr = (
  rawRecord: UnknownRecord,
  descriptions: TranslationDescriptions,
): string | undefined =>
  pickString(
    readLocalizedField(rawRecord.description_ar, "ar"),
    readLocalizedField(rawRecord.description, "ar"),
    descriptions.descriptionAr,
    readLocalizedField(rawRecord.details, "ar"),
  );

const resolveServingDescription = (
  rawRecord: UnknownRecord,
  descriptions: TranslationDescriptions,
): string | undefined =>
  pickString(
    readLocalizedField(rawRecord.servingDescription, "en"),
    typeof rawRecord.servingDescription === "string"
      ? rawRecord.servingDescription
      : undefined,
    typeof rawRecord.serving === "string"
      ? rawRecord.serving
      : undefined,
    descriptions.servingEn,
  );

const resolveServingDescriptionAr = (
  rawRecord: UnknownRecord,
  descriptions: TranslationDescriptions,
): string | undefined =>
  pickString(
    readLocalizedField(rawRecord.servingDescriptionAr, "ar"),
    descriptions.servingAr,
    readLocalizedField(rawRecord.servingDescription, "ar"),
  );

const resolveCategoryTextForType = (rawRecord: UnknownRecord): string =>
  pickString(
    readLocalizedField(rawRecord.category, "en"),
    typeof rawRecord.category === "string" ? rawRecord.category : undefined,
    typeof rawRecord.categoryName === "string"
      ? rawRecord.categoryName
      : undefined,
  ) ?? "";

const resolveFoodCategory = (params: {
  rawRecord: UnknownRecord;
  categoryText: string;
  nameEn: string;
  containerKey: string;
}) => {
  const prelimItemType = resolveItemType({
    record: params.rawRecord,
    categoryText: params.categoryText,
    nameEn: params.nameEn,
    containerKey: params.containerKey,
    categoryId: 0,
  });
  const categories = new Map<
    number,
    { en: string; ar: string; icon: string }
  >();
  const category = resolveCategory({
    record: params.rawRecord,
    itemType: prelimItemType,
    categories,
  });
  const itemType = resolveItemType({
    record: params.rawRecord,
    categoryText: params.categoryText,
    nameEn: params.nameEn,
    containerKey: params.containerKey,
    categoryId: category.categoryId,
  });
  return { category, itemType };
};

const getTranslationNodeAliasSources = (node: unknown): string[] => {
  if (!isRecord(node)) return [];
  return [
    ...splitAliases(node.aliases),
    ...splitAliases(node.keywords),
  ];
};

const shouldKeepAlias = (
  alias: string,
  nameEn: string,
  nameAr: string,
): boolean => {
  if (!alias) return false;
  const normalized = alias.toLowerCase();
  if (normalized === nameEn.toLowerCase()) return false;
  return normalized !== nameAr.toLowerCase();
};

const resolveAliases = (params: {
  rawRecord: UnknownRecord;
  translationNodeEn: unknown;
  translationNodeAr: unknown;
  nameEn: string;
  nameAr: string;
}): string[] => {
  const { rawRecord } = params;
  const sources = [
    ...splitAliases(rawRecord.aliases),
    ...splitAliases(rawRecord.keywords),
    ...splitAliases(rawRecord.keyword),
    ...splitAliases(rawRecord.tags),
    ...splitAliases(rawRecord.synonyms),
    ...splitAliases(rawRecord.searchTerms),
    ...splitAliases(rawRecord.search_terms),
    ...getTranslationNodeAliasSources(params.translationNodeEn),
    ...getTranslationNodeAliasSources(params.translationNodeAr),
  ];
  const aliases = new Set<string>();
  for (const source of sources) {
    const alias = source.trim();
    if (!shouldKeepAlias(alias, params.nameEn, params.nameAr)) continue;
    aliases.add(alias);
  }
  return Array.from(aliases);
};

interface FoodDetailsContext {
  id: string;
  addonId: string;
  addonName?: string;
  nameEn: string;
  nameAr: string;
  aliases: string[];
  description?: string;
  descriptionAr?: string;
  servingDescription?: string;
  servingDescriptionAr?: string;
  ingredients?: string;
  itemType: "food" | "drink";
  category: {
    categoryId: number;
    description?: string;
    descriptionAr?: string;
  };
  profile: NutrientProfile;
  rawRecord: UnknownRecord;
}

const buildDetailsIdentity = (ctx: FoodDetailsContext) => {
  const image = extractImage(ctx.rawRecord);
  return {
    id: ctx.id,
    name: ctx.nameEn,
    name_en: ctx.nameEn,
    name_ar: ctx.nameAr,
    aliases: ctx.aliases.length > 0 ? ctx.aliases : undefined,
    image,
    highResImage: image,
    imageName: "",
    lowResImage: "",
    foodName: ctx.nameEn,
    food_code: 0,
    food_source: "addon",
    main_food_description:
      ctx.description ??
      ctx.servingDescription ??
      `Nutrition values per 100 g of ${ctx.nameEn}.`,
    main_food_description_ar:
      ctx.descriptionAr ??
      ctx.servingDescriptionAr ??
      `القيم الغذائية لكل 100 غرام من ${ctx.nameAr}.`,
    multiplier: 1,
    addon_id: ctx.addonId,
    addon_name: pickString(ctx.addonName),
    item_type: ctx.itemType,
    serving_description: ctx.servingDescription,
    serving_description_ar: ctx.servingDescriptionAr,
    ingredients_text: ctx.ingredients,
  };
};

const buildDetailsMacrosAndCategory = (ctx: FoodDetailsContext) => ({
  protein: ctx.profile.macros.protein,
  fat: ctx.profile.macros.fat,
  energy: ctx.profile.macros.energy,
  carbohydrate: ctx.profile.macros.carbohydrate,
  total_fat: ctx.profile.macros.fat,
  category_id:
    ctx.category.categoryId > 0 ? ctx.category.categoryId : undefined,
  category_description:
    ctx.category.description ?? ctx.category.descriptionAr ?? "Foods",
  category_ar: ctx.category.descriptionAr ?? ctx.category.description,
  wweia_category_number: ctx.category.categoryId,
  measurements: [],
  additionalNutrients: ctx.profile.additionalNutrients,
});

const scalarValue = (
  scalar: Record<string, number>,
  key: string,
): number => scalar[key] ?? 0;

const buildDetailsMicronutrients = (ctx: FoodDetailsContext) => {
  const scalar = ctx.profile.scalarFields;
  return {
    alcohol: scalarValue(scalar, "alcohol"),
    caffeine: scalarValue(scalar, "caffeine"),
    calcium: scalarValue(scalar, "calcium"),
    cholesterol: scalarValue(scalar, "cholesterol"),
    fatty_acids: scalarValue(scalar, "fatty_acids"),
    fiber_total: scalarValue(scalar, "fiber_total"),
    iron: scalarValue(scalar, "iron"),
    magnesium: scalarValue(scalar, "magnesium"),
    phosphorus: scalarValue(scalar, "phosphorus"),
    potassium: scalarValue(scalar, "potassium"),
    selenium: scalarValue(scalar, "selenium"),
    sodium: scalarValue(scalar, "sodium"),
    sugars_total: scalarValue(scalar, "sugars_total"),
    vitamin_a: scalarValue(scalar, "vitamin_a"),
    vitamin_b_12: scalarValue(scalar, "vitamin_b_12"),
    vitamin_c: scalarValue(scalar, "vitamin_c"),
    vitamin_d: scalarValue(scalar, "vitamin_d"),
    vitamin_e: scalarValue(scalar, "vitamin_e"),
    vitamin_k: scalarValue(scalar, "vitamin_k"),
    water: scalarValue(scalar, "water"),
    zinc: scalarValue(scalar, "zinc"),
  };
};

const OPTIONAL_DETAIL_SCALAR_KEYS = [
  "vitamin_b_1",
  "vitamin_b_2",
  "vitamin_b_3",
  "vitamin_b_5",
  "vitamin_b_6",
  "folate",
  "iodine",
  "copper",
];

const buildOptionalDetailScalarFields = (
  scalar: Record<string, number>,
): Record<string, number> => {
  const fields: Record<string, number> = {};
  for (const key of OPTIONAL_DETAIL_SCALAR_KEYS) {
    const value = scalar[key];
    if (value !== undefined) fields[key] = value;
  }
  return fields;
};

const buildFoodDetails = (ctx: FoodDetailsContext): AddonFoodDetails =>
  ({
    ...buildDetailsIdentity(ctx),
    ...buildDetailsMacrosAndCategory(ctx),
    ...buildDetailsMicronutrients(ctx),
    ...buildOptionalDetailScalarFields(ctx.profile.scalarFields),
  }) as AddonFoodDetails;

const buildFoodRecordIdentity = (
  ctx: FoodDetailsContext,
  details: AddonFoodDetails,
) => ({
  id: ctx.id,
  addonId: ctx.addonId,
  addonName: pickString(ctx.addonName),
  name: ctx.nameEn,
  name_en: ctx.nameEn,
  name_ar: ctx.nameAr,
  aliases: ctx.aliases,
  description: ctx.description,
  description_ar: ctx.descriptionAr,
  ingredients: ctx.ingredients,
  servingDescription: ctx.servingDescription,
  servingDescriptionAr: ctx.servingDescriptionAr,
  image: details.image,
  categoryId: ctx.category.categoryId,
  categoryDescription: ctx.category.description,
  categoryDescriptionAr: ctx.category.descriptionAr,
  itemType: ctx.itemType,
});

const buildFoodRecordMacroFields = (
  ctx: FoodDetailsContext,
  details: AddonFoodDetails,
) => ({
  energy: ctx.profile.macros.energy,
  protein: ctx.profile.macros.protein,
  carbohydrate: ctx.profile.macros.carbohydrate,
  fat: ctx.profile.macros.fat,
  fiber_total: details.fiber_total,
  sugars_total: details.sugars_total,
  fatty_acids: details.fatty_acids,
  cholesterol: details.cholesterol,
  water: details.water,
  alcohol: details.alcohol,
  caffeine: details.caffeine,
});

const buildFoodRecordMineralFields = (details: AddonFoodDetails) => ({
  sodium: details.sodium,
  potassium: details.potassium,
  magnesium: details.magnesium,
  iron: details.iron,
  zinc: details.zinc,
  calcium: details.calcium,
  phosphorus: details.phosphorus,
  iodine: details.iodine ?? 0,
  selenium: details.selenium,
  copper: details.copper ?? 0,
  vitamin_a: details.vitamin_a,
  vitamin_b_12: details.vitamin_b_12,
  vitamin_c: details.vitamin_c,
  vitamin_d: details.vitamin_d,
  vitamin_e: details.vitamin_e,
  vitamin_k: details.vitamin_k,
  folate: details.folate ?? 0,
});

interface FoodRecordIdentity {
  rawRecord: UnknownRecord;
  addonId: string;
  addonName?: string;
  id: string;
  nameEn: string;
  nameAr: string;
  translation: ReturnType<typeof resolveFoodTranslationContext>;
}

const resolveFoodRecordIdentity = (
  candidate: RawFoodCandidate,
  definitionsByAddon: Map<string, UnknownRecord>,
): FoodRecordIdentity | null => {
  const { addonId, containerKey, rawIndex, value: rawRecord, addonName } =
    candidate;
  const addon = definitionsByAddon.get(addonId);
  const translations =
    addon && isRecord(addon.translations)
      ? addon.translations
      : undefined;
  const translation = resolveFoodTranslationContext(rawRecord, translations);
  const id = resolveRecordId({
    value: rawRecord,
    containerKey,
    addonId,
    rawIndex,
    occurrenceIndex: candidate.path.length,
  });
  const names = resolveFoodNames({
    rawRecord,
    translationNodeEn: translation.translationNodeEn,
    translationNodeAr: translation.translationNodeAr,
    translationKey: translation.translationKey,
    id,
  });
  if (!names) return null;
  return {
    rawRecord,
    addonId,
    addonName,
    id,
    nameEn: names.nameEn ?? names.name,
    nameAr: names.nameAr ?? names.name,
    translation,
  };
};

const buildRecordNutrientProfile = (
  rawRecord: UnknownRecord,
  translationNodeEn: unknown,
): NutrientProfile => {
  const servingGrams = extractServingGrams(rawRecord);
  const servingScale = extractServingScale(rawRecord, servingGrams);
  return buildNutrientProfile(rawRecord, translationNodeEn, servingScale);
};

export const buildFoodRecord = (
  candidate: RawFoodCandidate,
  definitionsByAddon: Map<string, UnknownRecord>,
): AddonFoodRecord | null => {
  const identity = resolveFoodRecordIdentity(candidate, definitionsByAddon);
  if (!identity) return null;
  const { rawRecord, addonId, addonName, id, nameEn, nameAr, translation } =
    identity;
  const profile = buildRecordNutrientProfile(
    rawRecord,
    translation.translationNodeEn,
  );
  const descriptions = extractTranslationDescriptions(
    translation.translationNodeEn,
    translation.translationNodeAr,
  );
  const categoryText = resolveCategoryTextForType(rawRecord);
  const { category, itemType } = resolveFoodCategory({
    rawRecord,
    categoryText,
    nameEn,
    containerKey: candidate.containerKey,
  });

  const ctx: FoodDetailsContext = {
    id,
    addonId,
    addonName,
    nameEn,
    nameAr,
    aliases: resolveAliases({
      rawRecord,
      translationNodeEn: translation.translationNodeEn,
      translationNodeAr: translation.translationNodeAr,
      nameEn,
      nameAr,
    }),
    description: resolveDescriptionText(rawRecord, descriptions),
    descriptionAr: resolveDescriptionAr(rawRecord, descriptions),
    servingDescription: resolveServingDescription(rawRecord, descriptions),
    servingDescriptionAr: resolveServingDescriptionAr(
      rawRecord,
      descriptions,
    ),
    ingredients: resolveIngredients(rawRecord),
    itemType,
    category,
    profile,
    rawRecord,
  };
  const details = buildFoodDetails(ctx);

  return {
    ...buildFoodRecordIdentity(ctx, details),
    ...buildFoodRecordMacroFields(ctx, details),
    ...buildFoodRecordMineralFields(details),
    scalarNutrients: profile.scalarFields,
    measurements: [],
    additionalNutrients: profile.additionalNutrients,
    details,
  };
};

const ensureDetailMeasurements = (
  measurements: AddonFoodMeasurement[],
): AddonFoodMeasurement[] => {
  const detailMeasurements = measurements.length > 0 ? [...measurements] : [];
  if (!detailMeasurements.some((m) => Math.abs(m.unit - 100) < 0.01)) {
    detailMeasurements.push({
      id: "default-100g",
      type: "serving",
      unit: 100,
      description: "100 g standard serving",
      description_en: "100 g standard serving",
      description_ar: "حصة قياسية (100 غ)",
    });
  }
  if (!detailMeasurements.some((m) => Math.abs(m.unit - 1) < 0.01)) {
    detailMeasurements.push({
      id: "default-1g",
      type: "gram",
      unit: 1,
      description: "1 gram",
      description_en: "1 gram",
      description_ar: "1 غرام",
    });
  }
  return detailMeasurements;
};

export const finalizeMeasurements = async (
  record: AddonFoodRecord,
  candidate: RawFoodCandidate,
  definitionsByAddon: Map<string, UnknownRecord>,
): Promise<void> => {
  const addon = candidate.value;
  const definition = definitionsByAddon.get(candidate.addonId);
  const rawTranslations =
    definition && isRecord(definition.translations)
      ? definition.translations
      : undefined;
  const translationNode = resolveTranslationNode({
    translations: rawTranslations,
    language: "en",
    translationKey: pickString(addon.translationKey, addon.translation_key),
    itemId: getRecordIdText(addon),
    itemName: record.name_en,
  });
  const measurements = await parseMeasurements({
    record: addon,
    translationNode,
    servingGrams: extractServingGrams(addon),
    servingDescription: record.servingDescription,
    servingDescriptionAr: record.servingDescriptionAr,
  });
  record.measurements = measurements;
  record.details = {
    ...record.details,
    measurements: ensureDetailMeasurements(measurements),
  };
};
