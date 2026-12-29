import { MealTime } from "@/src/screens/home/types";
import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";
import { isQuickExtraMealSlot } from "@/src/utils/nutritionSystem";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { MealHeader } from "./MealHeader";
import { MealItem } from "./MealItem";
import {
  MAX_RECORDS_TO_SHOW,
  buildDaySummaryHref,
  computeSlotLoggedCalories,
  resolveDisplaySlotTitle,
  sortMealItemsForSection,
} from "./mealSlotUtils";
import { MoreRecords, NoRecords } from "./MealStates";
import type { MealSectionProps } from "./types";

export type MealSectionFullProps = MealSectionProps & {
  orderedMainSlots: readonly MealTime[];
};

function resolveNonSupplementValue(isSupplementSection: boolean, value: number): number {
  return isSupplementSection ? 0 : value;
}

function resolveMealItemKey(
  meal: { storedMealId?: string; storedFoodIndex?: number; id: string },
  idx: number,
): string {
  if (!meal.storedMealId) return `${meal.id}-${idx}`;
  const storedIndex = meal.storedFoodIndex ?? idx;
  return `${meal.storedMealId}-${storedIndex}`;
}

function handleMealItemPress(
  meal: Parameters<NonNullable<MealSectionProps["onEditItem"]>>[0],
  mealType: MealTime,
  onEditItem: MealSectionProps["onEditItem"],
  openDaySummary: () => void,
): void {
  if (onEditItem) {
    onEditItem(meal, mealType);
    return;
  }
  openDaySummary();
}

// Section component for each meal slot driven by LiveMealSnapshot
export const MealSection = ({
  mealType,
  slotLabelOverride,
  orderedMainSlots,
  meals,
  consumedFromSnapshot,
  energyNeed,
  deltaCalories = 0,
  isLocked = false,
  isPastDay = false,
  isEditorOpen = false,
  onToggleLock,
  onToggleEditor,
  onApplyTarget,
  onAbsorbDelta,
  onEditItem,
  startDate,
  endDate,
}: MealSectionFullProps) => {
  const { t, i18n } = useTranslation();
  const isSupplementSection = mealType === MealTime.Supplements;
  const isFlexibleExtra = isQuickExtraMealSlot(mealType);

  const sectionTitle = resolveDisplaySlotTitle(
    mealType,
    slotLabelOverride,
    orderedMainSlots,
    t,
  );
  const rawMealList = meals?.[mealType];
  const mealData = Array.isArray(rawMealList) ? rawMealList : [];

  const loggedCaloriesSum = computeSlotLoggedCalories(
    mealData,
    consumedFromSnapshot,
    isSupplementSection,
  );
  const visibleMeals = sortMealItemsForSection(mealData, isSupplementSection);

  const handleOpenDaySummary = () => {
    router.push(buildDaySummaryHref(startDate, endDate));
  };

  return (
    <View testID={`meal-section-${mealType}`} className="mb-1">
      <MealHeader
        title={sectionTitle}
        calories={loggedCaloriesSum}
        targetCalories={resolveNonSupplementValue(isSupplementSection, energyNeed)}
        deltaCalories={resolveNonSupplementValue(isSupplementSection, deltaCalories)}
        isLocked={isLocked}
        isPastDay={isPastDay}
        mealTime={mealType}
        startDate={startDate}
        endDate={endDate}
        isSupplementCategory={isSupplementSection}
        isFlexibleExtra={isFlexibleExtra}
        itemCount={mealData.length}
        isEditorOpen={isEditorOpen}
        onToggleLock={onToggleLock}
        onToggleEditor={onToggleEditor}
        onApplyTarget={onApplyTarget}
        onAbsorbDelta={onAbsorbDelta}
      />

      {mealData.length === 0 ? (
        <NoRecords />
      ) : (
        visibleMeals.map((meal, idx) => {
          const localized = resolveLocalizedMealFood(meal, {
            language: i18n.language,
            t,
          });
          const isSuppItem = isSupplementSection || localized.isSupplement;
          const itemKey = resolveMealItemKey(meal, idx);

          return (
            <MealItem
              key={itemKey}
              itemId={meal.id}
              title={localized.title}
              calories={localized.scaledCalories}
              image={meal.lowResImage}
              description={localized.mealsListDescription}
              rightBadgeText={localized.rightBadgeText}
              isSupplementItem={isSuppItem}
              onPress={() => handleMealItemPress(meal, mealType, onEditItem, handleOpenDaySummary)}
            />
          );
        })
      )}

      {mealData.length > MAX_RECORDS_TO_SHOW ? (
        <MoreRecords
          count={mealData.length - MAX_RECORDS_TO_SHOW}
          onPress={handleOpenDaySummary}
        />
      ) : null}
    </View>
  );
};
