import type { EditMealItemDraftController } from "../useEditMealItemDraft";

export const formatCaloriesWithUnit = (
  calories: number | string,
  t: EditMealItemDraftController["t"],
): string => `${calories} ${t("General.CAL")}`;
