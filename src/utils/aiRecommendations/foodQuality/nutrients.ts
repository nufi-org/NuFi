import type { Food } from "@/src/screens/home/types";
import type { ExtractedFoodNutrients } from "../types";

export type NormalizedNutrients = ExtractedFoodNutrients;

interface AdditionalNutrientRow {
  id?: number;
  amount?: number;
  value?: number;
}

type FoodWithOptionalExtras = Food & {
  additionalNutrients?: AdditionalNutrientRow[];
  fat?: number;
};

const USDA_IDS = {
  fiberPrimary: 1079,
  fiberSecondary: 2033,
  sugarsPrimary: 2000,
  sugarsSecondary: 1063,
  saturatedFat: 1258,
  transFat: 1257,
  sodium: 1093,
  potassium: 1092,
  iron: 1089,
  calcium: 1087,
  vitaminC: 1162,
  vitaminDTotal: 1114,
  vitaminD2: 1111,
  vitaminD3: 1112,
  vitaminDIu: 1110,
  caffeine: 1057,
  alcohol: 1018,
  omega3Epa: 1278,
  omega3Dha: 1272,
  omega3Ala: 1404,
} as const;

export const safeNum = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const getAdditionalNutrientMap = (food: Food): Map<number, number> => {
  const map = new Map<number, number>();
  const rawList = (food as FoodWithOptionalExtras).additionalNutrients;
  if (!Array.isArray(rawList)) return map;
  for (const row of rawList) {
    if (!row || typeof row.id !== "number") continue;
    const amt = safeNum(row.amount ?? row.value);
    if (amt > 0) {
      map.set(row.id, (map.get(row.id) ?? 0) + amt);
    }
  }
  return map;
};

function resolveWithFallbackIds(
  primary: unknown,
  extra: ReadonlyMap<number, number>,
  ids: readonly number[],
): number {
  const direct = safeNum(primary);
  if (direct > 0) return direct;
  for (const id of ids) {
    const val = extra.get(id);
    if (val) return val;
  }
  return 0;
}

function resolveSaturatedFatBase(
  food: Food,
  extra: ReadonlyMap<number, number>,
): number {
  const fromExtra = extra.get(USDA_IDS.saturatedFat) ?? 0;
  if (fromExtra > 0) return fromExtra;
  return Math.min(safeNum(food.fatty_acids), safeNum(food.total_fat));
}

function resolveVitaminDBase(
  food: Food,
  extra: ReadonlyMap<number, number>,
): number {
  const direct = safeNum(food.vitamin_d);
  if (direct > 0) return direct;
  const totalFromExtra = extra.get(USDA_IDS.vitaminDTotal);
  if (totalFromExtra !== undefined) return totalFromExtra;
  const d2AndD3 =
    (extra.get(USDA_IDS.vitaminD2) ?? 0) + (extra.get(USDA_IDS.vitaminD3) ?? 0);
  if (d2AndD3 > 0) return d2AndD3;
  return (extra.get(USDA_IDS.vitaminDIu) ?? 0) / 40;
}

function sumExtraIds(
  extra: ReadonlyMap<number, number>,
  ids: readonly number[],
): number {
  let total = 0;
  for (const id of ids) {
    total += extra.get(id) ?? 0;
  }
  return total;
}

export const extractFoodNutrients = (food: Food): NormalizedNutrients => {
  const mult = safeNum(food.multiplier) || 1;
  const extra = getAdditionalNutrientMap(food);
  const foodWithFatAlias = food as FoodWithOptionalExtras;

  return {
    calories: safeNum(food.energy) * mult,
    protein: safeNum(food.protein) * mult,
    carbs: safeNum(food.carbohydrate) * mult,
    fat: safeNum(food.total_fat ?? foodWithFatAlias.fat) * mult,
    fiber:
      resolveWithFallbackIds(food.fiber_total, extra, [
        USDA_IDS.fiberPrimary,
        USDA_IDS.fiberSecondary,
      ]) * mult,
    sugars:
      resolveWithFallbackIds(food.sugars_total, extra, [
        USDA_IDS.sugarsPrimary,
        USDA_IDS.sugarsSecondary,
      ]) * mult,
    saturatedFat: resolveSaturatedFatBase(food, extra) * mult,
    transFat: (extra.get(USDA_IDS.transFat) ?? 0) * mult,
    sodiumMg:
      resolveWithFallbackIds(food.sodium, extra, [USDA_IDS.sodium]) * mult,
    potassiumMg:
      resolveWithFallbackIds(food.potassium, extra, [USDA_IDS.potassium]) * mult,
    ironMg: resolveWithFallbackIds(food.iron, extra, [USDA_IDS.iron]) * mult,
    calciumMg:
      resolveWithFallbackIds(food.calcium, extra, [USDA_IDS.calcium]) * mult,
    vitaminCMg:
      resolveWithFallbackIds(food.vitamin_c, extra, [USDA_IDS.vitaminC]) * mult,
    vitaminDMcg: resolveVitaminDBase(food, extra) * mult,
    caffeineMg:
      resolveWithFallbackIds(food.caffeine, extra, [USDA_IDS.caffeine]) * mult,
    alcoholG:
      resolveWithFallbackIds(food.alcohol, extra, [USDA_IDS.alcohol]) * mult,
    omega3G:
      sumExtraIds(extra, [
        USDA_IDS.omega3Epa,
        USDA_IDS.omega3Dha,
        USDA_IDS.omega3Ala,
      ]) * mult,
  };
};
