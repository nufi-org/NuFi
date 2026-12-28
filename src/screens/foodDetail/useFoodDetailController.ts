import { useCallback, useMemo, useState } from "react";
import type { ImageSourcePropType } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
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
  type ScaledMicronutrient,
} from "@/src/utils/micronutrients";
import {
  PORTION_QUANTITY_BOUNDS,
  scaleGramsForMultiplier,
  stepMultiplier,
} from "@/src/utils/portionQuantity";

export type FoodSourceKind = "foundation" | "fndds" | "sr_legacy" | "addon";

export interface FoodSourceBadgeModel {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  containerWithImage: string;
  containerNoImage: string;
  textWithImage: string;
  textNoImage: string;
}

export interface MacroCardModel {
  id: "calories" | "protein" | "carbs" | "fat";
  title: string;
  value: number;
  unit: string;
  icon: ImageSourcePropType;
  iconColor: string;
}

const SOURCE_BADGE_CONFIG: Record<
  FoodSourceKind,
  {
    labelKey: string;
    icon: keyof typeof Ionicons.glyphMap;
    lightColor: string;
    darkColor: string;
    containerWithImage: string;
    containerNoImage: string;
    textWithImage: string;
    textNoImage: string;
  }
> = {
  foundation: {
    labelKey: "foods.sources.foundation",
    icon: "shield-checkmark-outline",
    lightColor: "#0369A1",
    darkColor: "#7DD3FC",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-sky-100/90 px-2.5 py-0.5 dark:bg-sky-900/70",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 dark:bg-sky-900/60",
    textWithImage: "text-[11px] font-semibold text-sky-800 dark:text-sky-200",
    textNoImage: "text-xs font-semibold text-sky-800 dark:text-sky-200",
  },
  fndds: {
    labelKey: "foods.sources.fndds",
    icon: "restaurant-outline",
    lightColor: "#B45309",
    darkColor: "#FCD34D",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 dark:bg-amber-900/70",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-900/60",
    textWithImage:
      "text-[11px] font-semibold text-amber-800 dark:text-amber-200",
    textNoImage: "text-xs font-semibold text-amber-800 dark:text-amber-200",
  },
  sr_legacy: {
    labelKey: "foods.sources.srLegacy",
    icon: "library-outline",
    lightColor: "#4B5563",
    darkColor: "#D1D5DB",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-gray-200/85 px-2.5 py-0.5 dark:bg-gray-800/85",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-gray-200/80 px-2.5 py-1 dark:bg-gray-800",
    textWithImage: "text-[11px] font-medium text-gray-700 dark:text-gray-300",
    textNoImage: "text-xs font-medium text-gray-700 dark:text-gray-300",
  },
  addon: {
    labelKey: "foods.sources.addon",
    icon: "extension-puzzle-outline",
    lightColor: "#047857",
    darkColor: "#6EE7B7",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-emerald-100/90 px-2.5 py-0.5 dark:bg-emerald-900/70",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 dark:bg-emerald-900/60",
    textWithImage:
      "text-[11px] font-semibold text-emerald-800 dark:text-emerald-200",
    textNoImage: "text-xs font-semibold text-emerald-800 dark:text-emerald-200",
  },
};

export function resolveFoodSourceBadge(
  foodSource: string | undefined,
  isDark: boolean,
  t: (key: string) => string,
): FoodSourceBadgeModel | null {
  if (
    foodSource !== "foundation" &&
    foodSource !== "fndds" &&
    foodSource !== "sr_legacy" &&
    foodSource !== "addon"
  ) {
    return null;
  }
  const spec = SOURCE_BADGE_CONFIG[foodSource];
  return {
    label: t(spec.labelKey),
    icon: spec.icon,
    iconColor: isDark ? spec.darkColor : spec.lightColor,
    containerWithImage: spec.containerWithImage,
    containerNoImage: spec.containerNoImage,
    textWithImage: spec.textWithImage,
    textNoImage: spec.textNoImage,
  };
}

export function useFoodDetailController() {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language?.startsWith("ar") ?? false;
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const stopColor = isDark ? "#000000" : "#ffffff";

  const { foodId: rawFoodId } = useLocalSearchParams<{
    foodId: string | string[];
  }>();
  const foodId = Array.isArray(rawFoodId) ? rawFoodId[0] : rawFoodId;
  const { foodDetails, isLoading } = useFoodDetails(foodId);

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
  const selectedPortionId = isSameFood ? servingState.portionId : "default-100g";
  const quantity = isSameFood ? servingState.quantity : 1;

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

  const categoryInfo = getUsdaCategoryInfo(
    foodDetails?.category_id ?? foodDetails?.wweia_category_number,
    i18n.language,
  );

  const displayName = isArabic
    ? foodDetails?.name_ar || foodDetails?.name || foodDetails?.foodName || ""
    : foodDetails?.name_en || foodDetails?.name || foodDetails?.foodName || "";

  const categoryTitle = isArabic
    ? foodDetails?.category_ar ||
      categoryInfo.name ||
      foodDetails?.category_description
    : foodDetails?.category_description ||
      categoryInfo.name ||
      foodDetails?.category_ar;

  const mainDesc = isArabic
    ? foodDetails?.main_food_description_ar || foodDetails?.main_food_description
    : foodDetails?.main_food_description || foodDetails?.main_food_description_ar;

  const sourceBadge = resolveFoodSourceBadge(
    foodDetails?.food_source,
    isDark,
    t,
  );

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

  const handleOpenMacroDetail = useCallback(
    (card: MacroCardModel) => {
      router.push({
        pathname: "/nutritionDetail",
        params: {
          foodId: foodId ?? "",
          nutrientId: card.id,
          amount: String(card.value),
          unitEn: card.unit,
          unitAr: card.unit,
          weightGrams: String(selectedWeightGrams),
        },
      });
    },
    [foodId, selectedWeightGrams],
  );

  const handleOpenNutrientDetail = useCallback(
    (item: ScaledMicronutrient) => {
      router.push({
        pathname: "/nutritionDetail",
        params: {
          foodId: foodId ?? "",
          nutrientId: item.nutritionInfoKey ?? String(item.id),
          usdaNutrientId: String(item.id),
          nameEn: item.name_en,
          nameAr: item.name_ar,
          amount: String(item.amount),
          unitEn: item.unit_en,
          unitAr: item.unit_ar,
          group: item.group,
          weightGrams: String(selectedWeightGrams),
        },
      });
    },
    [foodId, selectedWeightGrams],
  );

  const handleOpenMeasurement = useCallback(() => {
    router.push({
      pathname: "/measurement",
      params: { food: foodId ?? "" },
    });
  }, [foodId]);

  const handleSelectPortion = useCallback(
    (portionId: string) => {
      setServingState({ foodId, portionId, quantity });
    },
    [foodId, quantity],
  );

  const handleDecreaseQuantity = useCallback(() => {
    const nextQty = stepMultiplier(quantity, -PORTION_QUANTITY_BOUNDS.defaultStep, {
      min: PORTION_QUANTITY_BOUNDS.minServing,
      max: PORTION_QUANTITY_BOUNDS.maxServing,
      precision: 10,
    });
    setServingState({ foodId, portionId: selectedPortionId, quantity: nextQty });
  }, [foodId, quantity, selectedPortionId]);

  const handleIncreaseQuantity = useCallback(() => {
    const nextQty = stepMultiplier(quantity, PORTION_QUANTITY_BOUNDS.defaultStep, {
      min: PORTION_QUANTITY_BOUNDS.minServing,
      max: PORTION_QUANTITY_BOUNDS.maxServing,
      precision: 10,
    });
    setServingState({ foodId, portionId: selectedPortionId, quantity: nextQty });
  }, [foodId, quantity, selectedPortionId]);

  const totalNonZeroCount = useMemo(
    () => micronutrientGroups.reduce((sum, g) => sum + g.items.length, 0),
    [micronutrientGroups],
  );

  return {
    isLoading,
    isArabic,
    isDark,
    stopColor,
    highResImage: foodDetails?.highResImage,
    categoryIcon:
      (categoryInfo.icon as keyof typeof Ionicons.glyphMap) || "nutrition",
    categoryTitle,
    displayName,
    mainDesc: mainDesc || displayName,
    sourceBadge,
    selectedServingSubtitle: t("foods.selectedServing", {
      weight: selectedWeightGrams,
    }),
    totalWeightText: `${t("foods.totalWeight")}: ${selectedWeightGrams} ${t("foods.units.g")}`,
    quantityText: String(quantity),
    macroCards,
    measurements,
    activePortionId: activeMeasurement.id ?? "default-100g",
    micronutrientGroups,
    groupTitleMap,
    microSectionTitle:
      totalNonZeroCount > 0
        ? `${t("foods.microNutrients")} (${totalNonZeroCount})`
        : t("foods.microNutrients"),
    handleOpenMacroDetail,
    handleOpenNutrientDetail,
    handleOpenMeasurement,
    handleSelectPortion,
    handleDecreaseQuantity,
    handleIncreaseQuantity,
  };
}
