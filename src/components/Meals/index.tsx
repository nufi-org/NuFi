import { toggleLockSlot } from "@/src/screens/addMeal/mealRoutingStore";
import { EditMealItemModal } from "@/src/screens/daySummary/components/EditMealItemModal";
import { Food, MealTime } from "@/src/screens/home/types";
import { useColorScheme } from "nativewind";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { MealHeader } from "./MealHeader";
import { MealItem, type MealItemProps } from "./MealItem";
import { MealSection } from "./MealSection";
import { MealsLiveHeaderStrip } from "./MealsLiveHeaderStrip";
import { MealsQuickExtrasBar } from "./MealsQuickExtrasBar";
import { MoreRecords, NoRecords } from "./MealStates";
import { buildQuickExtraConfigs, resolveDisplaySlotTitle } from "./mealSlotUtils";
import type { MealSectionProps, MealsProps } from "./types";
import { useMealsActions } from "./useMealsActions";
import { useMealsLiveModel } from "./useMealsLiveModel";

const Meals = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const {
    effectiveDate,
    visibleSlots,
    liveSnapshot,
    hasCustomSplit,
    normalizedMeals,
  } = useMealsLiveModel({ startDate, endDate });

  const {
    openEditorSlotId,
    selectedItem,
    setSelectedItem,
    isPending,
    handleOpenQuickSlot,
    handleToggleEditor,
    handleApplySlotTarget,
    handleAbsorbSlotDelta,
    handleSaveEdit,
    handleReplaceItem,
    handleDeleteItem,
  } = useMealsActions({
    effectiveDate,
    startDate,
    endDate,
    liveSnapshot,
  });

  const budgetBySlot = useMemo(
    () => new Map(liveSnapshot.slotBudgets.map((b) => [b.slotId, b])),
    [liveSnapshot.slotBudgets],
  );

  const visibleSectionBudgets = useMemo(
    () =>
      liveSnapshot.slotBudgets.filter(
        (b) =>
          b.role === "main" ||
          b.role === "custom" ||
          b.itemCount > 0 ||
          openEditorSlotId === b.slotId,
      ),
    [liveSnapshot.slotBudgets, openEditorSlotId],
  );

  const quickExtraConfigs = useMemo(
    () => buildQuickExtraConfigs(t, isDark, visibleSlots),
    [isDark, t, visibleSlots],
  );

  const handleEditItem = useCallback(
    (item: Food, slot: MealTime) => {
      setSelectedItem({ ...item, mealTime: slot });
    },
    [setSelectedItem],
  );

  const handleCloseEditor = useCallback(() => {
    setSelectedItem(null);
  }, [setSelectedItem]);

  return (
    <View
      testID="meals-live-card"
      accessibilityValue={{ text: liveSnapshot.snapshotVersion }}
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="overflow-hidden rounded-lg bg-gray-50 p-2 dark:bg-gray-800"
    >
      <MealsLiveHeaderStrip
        snapshot={liveSnapshot}
        hasCustomSplit={hasCustomSplit}
        isDark={isDark}
      />

      {visibleSectionBudgets.map((slotBudget) => (
        <MealSection
          key={slotBudget.slotId}
          mealType={slotBudget.slotId as MealTime}
          slotLabelOverride={slotBudget.label}
          orderedMainSlots={visibleSlots.mainSlots}
          meals={normalizedMeals}
          consumedFromSnapshot={slotBudget.consumed}
          energyNeed={slotBudget.target}
          deltaCalories={slotBudget.delta}
          isLocked={slotBudget.isLocked}
          isPastDay={liveSnapshot.isPastDay}
          isEditorOpen={openEditorSlotId === slotBudget.slotId}
          onToggleLock={toggleLockSlot}
          onToggleEditor={handleToggleEditor}
          onApplyTarget={handleApplySlotTarget}
          onAbsorbDelta={handleAbsorbSlotDelta}
          onEditItem={handleEditItem}
          startDate={startDate}
          endDate={endDate}
        />
      ))}

      {visibleSlots.showSupplements ? (
        <MealSection
          key={MealTime.Supplements}
          mealType={MealTime.Supplements}
          orderedMainSlots={visibleSlots.mainSlots}
          meals={normalizedMeals}
          energyNeed={0}
          deltaCalories={0}
          isLocked={false}
          isPastDay={liveSnapshot.isPastDay}
          onEditItem={handleEditItem}
          startDate={startDate}
          endDate={endDate}
        />
      ) : null}

      <MealsQuickExtrasBar
        quickExtraConfigs={quickExtraConfigs}
        budgetBySlot={budgetBySlot}
        isPastDay={liveSnapshot.isPastDay}
        isDark={isDark}
        onOpenQuickSlot={handleOpenQuickSlot}
      />

      <EditMealItemModal
        visible={Boolean(selectedItem)}
        item={selectedItem}
        dateLabel={effectiveDate}
        isPending={isPending}
        onClose={handleCloseEditor}
        onSave={handleSaveEdit}
        onReplace={handleReplaceItem}
        onDelete={handleDeleteItem}
      />
    </View>
  );
};

export default Meals;
export {
  MealHeader,
  MealItem,
  MealSection,
  MoreRecords,
  NoRecords,
  resolveDisplaySlotTitle,
};
export type { MealItemProps, MealSectionProps, MealsProps };
