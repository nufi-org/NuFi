import { useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import useFoodDetails from "@/src/query/hooks/useFoodDetails";
import { IconColors } from "@/src/constants/Colors";
import {
  CarbsIcon,
  EnergyIcon,
  FatIcon,
  ProteinIcon,
} from "@/src/assets/icons";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";
import {
  buildDynamicMicronutrients,
  computeScaledMacros,
  type MicronutrientGroup,
} from "@/src/utils/micronutrients";
import {
  PORTION_QUANTITY_BOUNDS,
  scaleGramsForMultiplier,
} from "@/src/utils/portionQuantity";
import { resolveFoodSourceBadge } from "./foodDetailBadge";
import type { MacroCardModel } from "./foodDetailTypes";

export const useFoodDetailRoute = () => {
  const { foodId: rawFoodId } = useLocalSearchParams<{
    foodId: string | string[];
  }>();
  const foodId = Array.isArray(rawFoodId) ? rawFoodId[0] : rawFoodId;
  const { foodDetails, isLoading } = useFoodDetails(foodId);
  return { foodId, foodDetails, isLoading };
};

const useFoodMeasurements = (options: {
  foodDetails: ReturnType<typeof useFoodDetails>["foodDetails"];
  selectedPortionId: string;
}) => {
  const { foodDetails, selectedPortionId } = options;
  const { t } = useTranslation();
  const defaultMeasurement = useMemo(
    () => ({
      id: "default-100g",
      type: "serving",
      unit: PORTION_QUANTITY_BOUNDS.defaultGramsPerServing,
      description: t("foods.standard100g"),
      description_en: "100 g standard serving",
      description_ar: "حصة قياسية (100 غ)",
    }),
    [t],
  );
  const measurements = useMemo(() => {
    const raw = foodDetails?.measurements ?? [];
    const has100g = raw.some(
      (m) => m.id === "default-100g" || Math.abs(m.unit - 100) < 0.01,
    );
    return has100g ? raw : [...raw, defaultMeasurement];
  }, [foodDetails?.measurements, defaultMeasurement]);
  const activeMeasurement = useMemo(() => {
    if (measurements.length === 0) return defaultMeasurement;
    return (
      measurements.find(
        (m, idx) => (m.id ?? `portion-${idx}`) === selectedPortionId,
      ) ??
      measurements.find((m) => m.id === "default-100g") ??
      measurements[0]
    );
  }, [measurements, selectedPortionId, defaultMeasurement]);
  return { defaultMeasurement, measurements, activeMeasurement };
};

export const useFoodDetailServingState = (options: {
  foodId: string | undefined;
  foodDetails: ReturnType<typeof useFoodDetails>["foodDetails"];
}) => {
  const { foodId, foodDetails } = options;
  const [servingState, setServingState] = useState<{
    foodId?: string;
    portionId: string;
    quantity: number;
  }>({
    foodId,
    portionId: "default-100g",
    quantity: 1,
  });
  const isSameFood = servingState.foodId === foodId;
  const selectedPortionId = isSameFood
    ? servingState.portionId
    : "default-100g";
  const quantity = isSameFood ? servingState.quantity : 1;
  const { defaultMeasurement, measurements, activeMeasurement } =
    useFoodMeasurements({ foodDetails, selectedPortionId });
  const selectedWeightGrams = useMemo(
    () => scaleGramsForMultiplier(activeMeasurement.unit, quantity),
    [activeMeasurement.unit, quantity],
  );
  const scaledMacros = useMemo(
    () => computeScaledMacros(foodDetails, selectedWeightGrams),
    [foodDetails, selectedWeightGrams],
  );
  const micronutrientGroups = useMemo(
    () => buildDynamicMicronutrients(foodDetails, selectedWeightGrams),
    [foodDetails, selectedWeightGrams],
  );
  const totalNonZeroCount = useMemo(
    () => micronutrientGroups.reduce((sum, g) => sum + g.items.length, 0),
    [micronutrientGroups],
  );
  return {
    servingState,
    setServingState,
    selectedPortionId,
    quantity,
    defaultMeasurement,
    measurements,
    activeMeasurement,
    selectedWeightGrams,
    scaledMacros,
    micronutrientGroups,
    totalNonZeroCount,
  };
};

const firstNonEmpty = (values: (string | undefined | null)[]): string => {
  for (const value of values) {
    if (value) return value;
  }
  return "";
};

const resolveLocalizedValue = (options: {
  isArabic: boolean;
  arabicValues: (string | undefined | null)[];
  englishValues: (string | undefined | null)[];
}): string => {
  if (options.isArabic) return firstNonEmpty(options.arabicValues);
  return firstNonEmpty(options.englishValues);
};

interface FoodDetailDisplaySources {
  name?: string;
  nameEn?: string;
  nameAr?: string;
  foodName?: string;
  categoryAr?: string;
  categoryDescription?: string;
  mainDescription?: string;
  mainDescriptionAr?: string;
  foodSource?: string;
  categoryId?: number;
  wweiaCategoryNumber?: number;
}

const extractDisplaySources = (
  foodDetails: ReturnType<typeof useFoodDetails>["foodDetails"],
): FoodDetailDisplaySources => {
  if (!foodDetails) return {};
  return {
    name: foodDetails.name,
    nameEn: foodDetails.name_en,
    nameAr: foodDetails.name_ar,
    foodName: foodDetails.foodName,
    categoryAr: foodDetails.category_ar,
    categoryDescription: foodDetails.category_description,
    mainDescription: foodDetails.main_food_description,
    mainDescriptionAr: foodDetails.main_food_description_ar,
    foodSource: foodDetails.food_source,
    categoryId: foodDetails.category_id,
    wweiaCategoryNumber: foodDetails.wweia_category_number,
  };
};

const resolveCategorySourceId = (
  sources: FoodDetailDisplaySources,
): number | undefined => {
  if (sources.categoryId != null) return sources.categoryId;
  return sources.wweiaCategoryNumber;
};

const resolveIsArabicLanguage = (language?: string): boolean => {
  if (!language) return false;
  return language.startsWith("ar");
};

export const useFoodDetailDisplayMeta = (options: {
  foodDetails: ReturnType<typeof useFoodDetails>["foodDetails"];
}) => {
  const { foodDetails } = options;
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const sources = extractDisplaySources(foodDetails);
  const isArabic = resolveIsArabicLanguage(i18n.language);
  const isDark = colorScheme === "dark";
  const stopColor = isDark ? "#000000" : "#ffffff";
  const categoryInfo = getUsdaCategoryInfo(
    resolveCategorySourceId(sources),
    i18n.language,
  );
  const displayName = resolveLocalizedValue({
    isArabic,
    arabicValues: [sources.nameAr, sources.name, sources.foodName],
    englishValues: [sources.nameEn, sources.name, sources.foodName],
  });
  const categoryTitle = resolveLocalizedValue({
    isArabic,
    arabicValues: [
      sources.categoryAr,
      categoryInfo.name,
      sources.categoryDescription,
    ],
    englishValues: [
      sources.categoryDescription,
      categoryInfo.name,
      sources.categoryAr,
    ],
  });
  const mainDesc = resolveLocalizedValue({
    isArabic,
    arabicValues: [sources.mainDescriptionAr, sources.mainDescription],
    englishValues: [sources.mainDescription, sources.mainDescriptionAr],
  });
  const sourceBadge = resolveFoodSourceBadge(sources.foodSource, isDark, t);
  return {
    isArabic,
    isDark,
    stopColor,
    categoryInfo,
    displayName,
    categoryTitle,
    mainDesc,
    sourceBadge,
  };
};

export const useFoodDetailCards = (options: {
  scaledMacros: ReturnType<typeof computeScaledMacros>;
}) => {
  const { scaledMacros } = options;
  const { t } = useTranslation();
  const macroCards: MacroCardModel[] = useMemo(
    () => [
      {
        id: "calories",
        title: t("foods.nutrients.calories"),
        value: scaledMacros.calories,
        unit: t("foods.units.cal"),
        icon: EnergyIcon,
        iconColor: IconColors.energy,
      },
      {
        id: "protein",
        title: t("foods.nutrients.protein"),
        value: scaledMacros.protein,
        unit: t("foods.units.g"),
        icon: ProteinIcon,
        iconColor: IconColors.protein,
      },
      {
        id: "carbs",
        title: t("foods.nutrients.carbs"),
        value: scaledMacros.carbohydrate,
        unit: t("foods.units.g"),
        icon: CarbsIcon,
        iconColor: IconColors.carbohydrate,
      },
      {
        id: "fat",
        title: t("foods.nutrients.fat"),
        value: scaledMacros.fat,
        unit: t("foods.units.g"),
        icon: FatIcon,
        iconColor: IconColors.fat,
      },
    ],
    [scaledMacros, t],
  );
  const groupTitleMap: Record<MicronutrientGroup, string> = useMemo(
    () => ({
      vitamin: t("foods.vitamins"),
      mineral: t("foods.minerals"),
      carbohydrate: t("foods.carbohydratesAndSugars"),
      fatty_acid: t("foods.fattyAcids"),
      amino_acid: t("foods.aminoAcids"),
      other: t("foods.otherNutrients"),
    }),
    [t],
  );
  return { macroCards, groupTitleMap };
};
