import { useEffect, useState } from "react";
import {
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import { inferSearchItemType } from "@/src/utils/foodSearchEngine";
import { inferFoodItemType, type FavoriteItemType } from "@/src/utils/favorites";
import { isFoodAllowedForDrinkSearch } from "@/src/utils/nutritionSystem";
import type { CatalogPickerFood } from "./types";

function matchesCatalogMode(
  item: Parameters<typeof inferFoodItemType>[0] & {
    id: string;
    categoryId: number;
  },
  itemType: ReturnType<typeof inferFoodItemType>,
  mode?: FavoriteItemType,
): boolean {
  if (mode === "drink") return isFoodAllowedForDrinkSearch(item);
  if (mode === "food") return itemType === "food";
  return true;
}

function mapCatalogFood(item: {
  id: string;
  name_en: string;
  name_ar: string;
  aliases?: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  categoryId: number;
  image?: string;
}): CatalogPickerFood {
  return {
    id: item.id,
    name_en: item.name_en,
    name_ar: item.name_ar,
    aliases: item.aliases ?? [],
    energy: item.energy,
    protein: item.protein,
    carbohydrate: item.carbohydrate,
    fat: item.fat,
    categoryId: item.categoryId,
    image: item.image,
  };
}

export function useCatalogPickerSearch(params: {
  visible: boolean;
  mode?: FavoriteItemType;
  language: string;
}) {
  const { visible, mode, language } = params;
  const [term, setTerm] = useState("");
  const [items, setItems] = useState<CatalogPickerFood[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setFailed(false);
      try {
        const result = await searchAllFoods({
          searchTerm: term,
          pageSize: 25,
          language,
          filterPredicate: (item) => {
            const itemType = inferFoodItemType({
              id: item.id,
              categoryId: item.categoryId,
              itemType: inferSearchItemType(item),
            });
            return matchesCatalogMode(item, itemType, mode);
          },
        });
        if (cancelled) return;
        setItems(result.data.map(mapCatalogFood));
      } catch {
        if (!cancelled) {
          setItems([]);
          setFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [language, mode, term, visible]);

  return { term, setTerm, items, loading, failed };
}
