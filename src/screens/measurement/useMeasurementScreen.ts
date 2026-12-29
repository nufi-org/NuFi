import { useMeasurementScreenData } from "./useMeasurementScreenData";
import { useMeasurementScreenActions } from "./useMeasurementScreenActions";
export { buildInsertMealVariables } from "./measurementScreenDisplay";
export type { HandWidgetFood } from "./measurementScreenDisplay";

export const useMeasurementScreen = () => {
  const data = useMeasurementScreenData();
  const actions = useMeasurementScreenActions({
    foodKey: data.foodKey,
    mealTime: data.mealTime,
    multiplier: data.totals.multiplier,
    rawWeight: data.totals.rawWeight,
    t: data.t,
    getSubmitPayload: data.timestamp.getSubmitPayload,
    resetToNow: data.timestamp.resetToNow,
    setAmountsByFood: data.setAmountsByFood,
    setHandOverrideByFood: data.setHandOverrideByFood,
  });
  return {
    t: data.t,
    isArabic: data.isArabic,
    colorScheme: data.colorScheme,
    displayName: data.displayName,
    highResImage: data.foodDetails?.highResImage,
    categoryIconName: data.categoryIconName,
    categoryTitle: data.categoryTitle,
    measurements: data.measurements,
    totalWeight: data.totals.totalWeight,
    totalCalories: data.totals.totalCalories,
    isHandWidgetVisible: data.isHandWidgetVisible,
    handWidgetSize: data.handWidgetSize,
    handWidgetFood: data.handWidgetFood,
    activeHandOverrideGrams: data.activeHandOverrideGrams,
    ...actions,
  };
};
