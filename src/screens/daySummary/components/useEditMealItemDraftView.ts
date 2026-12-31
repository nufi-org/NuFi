import { useMemo } from "react";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  resolveLocalizedMealFood,
  type TranslateFn,
} from "@/src/utils/localizeMealFood";
import {
  classifySemanticTag,
  resolveConfiguredMainMealSlots,
} from "@/src/utils/nutritionSystem";
import { computeScaledMacroAmount } from "@/src/utils/portionQuantity";
import type { useProportionalScale } from "@/src/utils/scaling";
import {
  type EditableMealItem,
  resolveEditMealDraftSizes,
  resolveMealTypeOptions,
  resolveSemanticTagLabelKey,
} from "./editMealItemDraftModel";

export function useEditMealItemDraftView(params: {
  item: EditableMealItem;
  effectiveQty: number;
  draftMealTime: MealTime;
  t: TranslateFn;
  language: string;
  responsiveSize: ReturnType<typeof useProportionalScale>["responsiveSize"];
}) {
  const { item, effectiveQty, draftMealTime, t, language, responsiveSize } =
    params;
  const profile = useNutritionSystemStore((s) => s.state.profile);
  const modeTokens = useModeTokens();
  const baseSizes = resolveEditMealDraftSizes(responsiveSize);
  const minControl = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  const orderedMainSlots = useMemo(
    () =>
      resolveConfiguredMainMealSlots(
        profile.mealsPerDay,
        profile.mainMealOrder,
      ),
    [profile.mainMealOrder, profile.mealsPerDay],
  );
  const mealTypeOptions = useMemo(
    () =>
      resolveMealTypeOptions({
        orderedMainSlots,
        itemMealTime: item.mealTime,
        doesExercise: Boolean(profile.doesExercise),
        showWorkoutMeals: Boolean(profile.showWorkoutMeals),
        takesSupplements: Boolean(profile.takesSupplements),
      }),
    [
      item.mealTime,
      orderedMainSlots,
      profile.doesExercise,
      profile.showWorkoutMeals,
      profile.takesSupplements,
    ],
  );
  const localizedItem = useMemo(
    () =>
      resolveLocalizedMealFood(
        { ...item, multiplier: effectiveQty },
        { language, t },
      ),
    [item, effectiveQty, language, t],
  );
  const semanticTag = classifySemanticTag(item, { slotId: draftMealTime });
  return {
    ...baseSizes,
    closeBtnSize: Math.max(baseSizes.closeBtnSize, minControl, modeTokens.surfaces.modal.closeSize),
    stepperBtnSize: Math.max(baseSizes.stepperBtnSize, minControl),
    modeTokens,
    orderedMainSlots,
    mealTypeOptions,
    localizedItem,
    semanticTagLabelKey: resolveSemanticTagLabelKey(semanticTag),
    scaledProtein: Math.round(
      computeScaledMacroAmount(item.protein, effectiveQty),
    ),
    scaledCarbs: Math.round(
      computeScaledMacroAmount(item.carbohydrate, effectiveQty),
    ),
    scaledFat: Math.round(
      computeScaledMacroAmount(item.total_fat, effectiveQty),
    ),
  };
}
