import type { TFunction } from "i18next";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "@/src/utils/usdaDatabase";
import {
  computeMacroCalorieShares,
  formatCalorieValue,
  formatMacroValue,
  MACRO_BAR_COLORS,
  type MacroCalorieShares,
} from "./macroVisuals";

export interface FoodMacroItemModel {
  id: "protein" | "carbs" | "fat";
  color: string;
  label: string;
  valueText: string;
}

export interface FoodItemViewModel {
  displayName: string;
  categoryName: string;
  categoryIcon: string;
  isHistoryEntry: boolean;
  loggedLabel: string | null;
  per100gLabel: string;
  calorieValueText: string;
  calorieUnitText: string;
  accessibilityLabel: string;
  shares: MacroCalorieShares;
  macroItems: FoodMacroItemModel[];
}

export const buildFoodItemViewModel = (params: {
  food: Datum;
  frequency?: number;
  language: string;
  t: TFunction;
}): FoodItemViewModel => {
  const { food, frequency, language, t } = params;
  const categoryMeta = getUsdaCategoryInfo(food.categoryId, language);
  const displayName = localizeFoodDisplayName(food, language);

  const effectiveFrequency =
    typeof frequency === "number" && frequency > 0
      ? frequency
      : typeof food.historyFrequency === "number" && food.historyFrequency > 0
        ? food.historyFrequency
        : undefined;

  const isHistoryEntry = Boolean(food.fromHistory || effectiveFrequency);
  const calorieValueText = formatCalorieValue(food.energy);
  const calorieUnitText = t("foods.units.cal");
  const unitG = t("foods.units.g");

  const shares = computeMacroCalorieShares({
    protein: food.protein,
    carbohydrate: food.carbohydrate,
    fat: food.fat,
  });

  const macroItems: FoodMacroItemModel[] = [
    {
      id: "protein",
      color: MACRO_BAR_COLORS.protein,
      label: t("foods.macroShort.protein"),
      valueText: `${formatMacroValue(food.protein)} ${unitG}`,
    },
    {
      id: "carbs",
      color: MACRO_BAR_COLORS.carbs,
      label: t("foods.macroShort.carbs"),
      valueText: `${formatMacroValue(food.carbohydrate)} ${unitG}`,
    },
    {
      id: "fat",
      color: MACRO_BAR_COLORS.fat,
      label: t("foods.macroShort.fat"),
      valueText: `${formatMacroValue(food.fat)} ${unitG}`,
    },
  ];

  return {
    displayName,
    categoryName: categoryMeta.name ?? "",
    categoryIcon: (categoryMeta.icon as string) || "nutrition-outline",
    isHistoryEntry,
    loggedLabel:
      effectiveFrequency !== undefined
        ? t("foods.preSearch.loggedCount", { count: effectiveFrequency })
        : null,
    per100gLabel: t("foods.per100gShort"),
    calorieValueText,
    calorieUnitText,
    accessibilityLabel: `${displayName}, ${calorieValueText} ${calorieUnitText}`,
    shares,
    macroItems,
  };
};
