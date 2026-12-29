import {
  getInstalledAddons,
  getInstalledEmbeddedData,
} from "@/src/utils/addonManager";
import { extractAddonFoodCatalogFromDefinitions } from "@/src/utils/addonManager/foodAddonAdapter";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { FoodItem } from "@/src/utils/voiceMatcher";
import { getFiniteNumber, isRecord } from "./voiceValueUtils";

const MAX_VOICE_ADDON_FOODS = 500;

type AddonCatalog = Awaited<
  ReturnType<typeof extractAddonFoodCatalogFromDefinitions>
>;
type AddonFoodRecord = AddonCatalog["entries"][number]["record"];

const resolveInstalledAddonDefinition = (
  status: unknown,
): Record<string, unknown> | null => {
  if (!isRecord(status)) return null;
  const addon = isRecord(status.addon) ? status.addon : status;
  if (!isRecord(addon)) return null;
  if (isRecord(addon.config)) return addon;
  if (addon.id) return addon;
  if (addon.type) return addon;
  return null;
};

const collectInstalledAddonDefinitions = async (): Promise<
  Record<string, unknown>
> => {
  const definitions: Record<string, unknown> = {};
  try {
    if (typeof getInstalledAddons !== "function") return definitions;
    const installed = await getInstalledAddons();
    if (!isRecord(installed)) return definitions;
    for (const [id, status] of Object.entries(installed)) {
      const addon = resolveInstalledAddonDefinition(status);
      if (!addon) continue;
      definitions[id] = addon;
    }
  } catch (error) {
    console.warn("Could not read installed addons for voice foods:", error);
  }
  return definitions;
};

const mergeEmbeddedNutritionDefinitions = async (
  definitions: Record<string, unknown>,
): Promise<void> => {
  try {
    const embedded = await getInstalledEmbeddedData("nutrition");
    if (!isRecord(embedded)) return;
    for (const [id, addon] of Object.entries(embedded)) {
      if (!isRecord(addon)) continue;
      if (id in definitions) continue;
      definitions[id] = addon;
    }
  } catch (error) {
    console.warn("Could not read nutrition data for voice foods:", error);
  }
};

const resolveFallbackText = ({
  primary,
  fallback,
}: {
  primary: string | undefined;
  fallback: string;
}): string => {
  if (primary) return primary;
  return fallback;
};

const resolveAddonFoodName = ({
  record,
  languageIsArabic,
}: {
  record: AddonFoodRecord;
  languageIsArabic: boolean;
}): string => {
  const primary = languageIsArabic ? record.name_ar : record.name_en;
  const fallback = languageIsArabic ? record.name_en : record.name_ar;
  return resolveFallbackText({ primary, fallback });
};

const buildAliasesField = (
  aliases: readonly string[],
): { aliases?: string[] } => {
  if (aliases.length === 0) return {};
  return { aliases: [...aliases] };
};

const buildMeasurementsField = (
  measurements: AddonFoodRecord["measurements"],
): { measurements?: AddonFoodRecord["measurements"] } => {
  if (measurements.length === 0) return {};
  return { measurements: measurements.map((item) => ({ ...item })) };
};

const buildAddonVoiceFood = ({
  record,
  language,
  languageIsArabic,
}: {
  record: AddonFoodRecord;
  language: string;
  languageIsArabic: boolean;
}): FoodItem => {
  const name = resolveAddonFoodName({ record, languageIsArabic });
  const nameEn = resolveFallbackText({
    primary: record.name_en,
    fallback: name,
  });
  const nameAr = resolveFallbackText({
    primary: record.name_ar,
    fallback: name,
  });
  return {
    id: record.id,
    name: localizeFoodDisplayName(
      { name, name_en: record.name_en, name_ar: record.name_ar },
      language,
    ),
    name_en: nameEn,
    name_ar: nameAr,
    calories: getFiniteNumber(record.energy),
    protein: getFiniteNumber(record.protein),
    carbs: getFiniteNumber(record.carbohydrate),
    fat: getFiniteNumber(record.fat),
    ...buildAliasesField(record.aliases),
    ...buildMeasurementsField(record.measurements),
  };
};

const collectAddonVoiceFoods = async ({
  definitions,
  language,
}: {
  definitions: Record<string, unknown>;
  language: string;
}): Promise<FoodItem[]> => {
  const catalog = await extractAddonFoodCatalogFromDefinitions(definitions);
  const languageIsArabic = language.toLowerCase().startsWith("ar");
  const foods: FoodItem[] = [];
  for (const { record } of catalog.entries) {
    if (foods.length >= MAX_VOICE_ADDON_FOODS) {
      console.warn(
        `Voice food candidates capped at ${MAX_VOICE_ADDON_FOODS} addon foods.`,
      );
      break;
    }
    foods.push(buildAddonVoiceFood({ record, language, languageIsArabic }));
  }
  return foods;
};

export const loadAddonFoods = async (language: string): Promise<FoodItem[]> => {
  const definitions = await collectInstalledAddonDefinitions();
  await mergeEmbeddedNutritionDefinitions(definitions);
  if (Object.keys(definitions).length === 0) return [];
  try {
    return await collectAddonVoiceFoods({ definitions, language });
  } catch (error) {
    console.warn("Could not extract addon foods for voice:", error);
    return [];
  }
};
