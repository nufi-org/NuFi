import { findFood } from "@/src/mocks/foodCatalog";
import { getCachedUsdaSearchEntry } from "@/src/utils/usda/usdaAssetAndChunkLoader";
import { getAddonFoodDetails } from "@/src/utils/addonManager/foodAddonAdapter";
import { getUsdaFoodDetails } from "@/src/utils/usda/usdaSearchAndHydration";
import type { ResolvedRecipeFood } from "./types";

type LocalCatalogFood = NonNullable<ReturnType<typeof findFood>>;
type CachedCatalogFood = NonNullable<
  ReturnType<typeof getCachedUsdaSearchEntry>
>;
type AddonCatalogFood = NonNullable<
  Awaited<ReturnType<typeof getAddonFoodDetails>>
>;
type UsdaCatalogFood = NonNullable<
  Awaited<ReturnType<typeof getUsdaFoodDetails>>
>;



const mapCachedFood = (cached: CachedCatalogFood): ResolvedRecipeFood => ({
  foodId: cached.id,
  name: cached.name_en,
  name_en: cached.name_en,
  name_ar: cached.name_ar,
  aliases: cached.aliases,
  energy: cached.energy,
  protein: cached.protein,
  carbohydrate: cached.carbohydrate,
  fat: cached.fat,
  categoryId: cached.categoryId,
  image: cached.image,
  itemType: cached.itemType ?? (cached.categoryId === 14 ? "drink" : "food"),
});

interface CatalogBaseSource {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  category_id?: number;
  category_description?: string;
  category_ar?: string;
  image?: string;
}

const mapCatalogBase = (source: CatalogBaseSource): ResolvedRecipeFood => ({
  foodId: source.id,
  name: source.name,
  name_en: source.name_en,
  name_ar: source.name_ar,
  aliases: source.aliases,
  energy: source.energy,
  protein: source.protein,
  carbohydrate: source.carbohydrate,
  fat: source.fat,
  categoryId: source.category_id,
  category: source.category_description,
  category_ar: source.category_ar,
  image: source.image,
});

const mapLocalFood = (local: LocalCatalogFood): ResolvedRecipeFood =>
  mapCatalogBase(local);

const mapAddonFood = (addon: AddonCatalogFood): ResolvedRecipeFood => ({
  ...mapCatalogBase(addon),
  itemType: addon.item_type ?? (addon.category_id === 14 ? "drink" : "food"),
});

const mapUsdaFood = (usda: UsdaCatalogFood): ResolvedRecipeFood => ({
  ...mapCatalogBase(usda),
  itemType: usda.category_id === 14 ? "drink" : "food",
});

interface SafeResolverParams<T> {
  foodId: string;
  load: (foodId: string) => Promise<T | null>;
  map: (food: T) => ResolvedRecipeFood;
}

const resolveCatalogFoodSafely = async <T>({
  foodId,
  load,
  map,
}: SafeResolverParams<T>): Promise<ResolvedRecipeFood | null> => {
  try {
    const food = await load(foodId);
    return food ? map(food) : null;
  } catch {
    return null;
  }
};

export const resolveRecipeCatalogFood = async (
  foodId: string,
): Promise<ResolvedRecipeFood | null> => {
  const local = findFood(foodId);
  if (local) return mapLocalFood(local);
  const cached = getCachedUsdaSearchEntry(foodId);
  if (cached) return mapCachedFood(cached);
  const addon = await resolveCatalogFoodSafely({
    foodId,
    load: getAddonFoodDetails,
    map: mapAddonFood,
  });
  if (addon) return addon;
  return resolveCatalogFoodSafely({
    foodId,
    load: getUsdaFoodDetails,
    map: mapUsdaFood,
  });
};
