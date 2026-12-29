import type { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import {
  useFoodDetailCards,
  useFoodDetailDisplayMeta,
  useFoodDetailRoute,
  useFoodDetailServingState,
} from "./useFoodDetailState";
import {
  useFoodDetailNavigation,
  useFoodServingActions,
} from "./useFoodDetailActions";

export type {
  FoodSourceBadgeModel,
  FoodSourceKind,
  MacroCardModel,
} from "./foodDetailTypes";
export { resolveFoodSourceBadge } from "./foodDetailBadge";

export function useFoodDetailController() {
  const { t } = useTranslation();
  const route = useFoodDetailRoute();
  const serving = useFoodDetailServingState({
    foodId: route.foodId,
    foodDetails: route.foodDetails,
  });
  const meta = useFoodDetailDisplayMeta({ foodDetails: route.foodDetails });
  const cards = useFoodDetailCards({ scaledMacros: serving.scaledMacros });
  const navigation = useFoodDetailNavigation({
    foodId: route.foodId,
    selectedWeightGrams: serving.selectedWeightGrams,
  });
  const servingActions = useFoodServingActions({
    foodId: route.foodId,
    quantity: serving.quantity,
    selectedPortionId: serving.selectedPortionId,
    setServingState: serving.setServingState,
  });

  return {
    isLoading: route.isLoading,
    isArabic: meta.isArabic,
    isDark: meta.isDark,
    stopColor: meta.stopColor,
    highResImage: route.foodDetails?.highResImage,
    categoryIcon:
      (meta.categoryInfo.icon as keyof typeof Ionicons.glyphMap) || "nutrition",
    categoryTitle: meta.categoryTitle,
    displayName: meta.displayName,
    mainDesc: meta.mainDesc || meta.displayName,
    sourceBadge: meta.sourceBadge,
    selectedServingSubtitle: t("foods.selectedServing", {
      weight: serving.selectedWeightGrams,
    }),
    totalWeightText: `${t("foods.totalWeight")}: ${serving.selectedWeightGrams} ${t("foods.units.g")}`,
    quantityText: String(serving.quantity),
    macroCards: cards.macroCards,
    measurements: serving.measurements,
    activePortionId: serving.activeMeasurement.id ?? "default-100g",
    micronutrientGroups: serving.micronutrientGroups,
    groupTitleMap: cards.groupTitleMap,
    microSectionTitle:
      serving.totalNonZeroCount > 0
        ? `${t("foods.microNutrients")} (${serving.totalNonZeroCount})`
        : t("foods.microNutrients"),
    ...navigation,
    ...servingActions,
  };
}
