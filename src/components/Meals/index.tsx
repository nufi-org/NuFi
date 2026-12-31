import { useModeTokens } from "@/src/modes/useModeTokens";
import { toggleLockSlot } from "@/src/screens/addMeal/mealRoutingStore";
import { EditMealItemModal } from "@/src/screens/daySummary/components/EditMealItemModal";
import { MealTime } from "@/src/screens/home/types";
import { View } from "react-native";
import { MealHeader } from "./MealHeader";
import { MealItem, type MealItemProps } from "./MealItem";
import { MealSection } from "./MealSection";
import { MealsLiveHeaderStrip } from "./MealsLiveHeaderStrip";
import { MealsQuickExtrasBar } from "./MealsQuickExtrasBar";
import { MoreRecords, NoRecords } from "./MealStates";
import { resolveDisplaySlotTitle } from "./mealSlotUtils";
import type { MealSectionProps, MealsProps } from "./types";
import { useMealsViewModel } from "./useMealsLiveModel";

const Meals = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const vm = useMealsViewModel({ startDate, endDate });
  const tokens = useModeTokens();

  return (
    <View
      testID="meals-live-card"
      accessibilityValue={{ text: vm.liveSnapshot.snapshotVersion }}
      style={{
        direction: vm.isRTL ? "rtl" : "ltr",
        gap: tokens.spacing.xs,
        padding: tokens.spacing.sm,
      }}
      className="overflow-hidden rounded-lg bg-gray-50 p-2 dark:bg-gray-800"
    >
      <MealsLiveHeaderStrip
        snapshot={vm.liveSnapshot}
        hasCustomSplit={vm.hasCustomSplit}
        isDark={vm.isDark}
      />

      {vm.visibleSectionBudgets.map((slotBudget) => (
        <MealSection
          key={slotBudget.slotId}
          mealType={slotBudget.slotId as MealTime}
          slotLabelOverride={slotBudget.label}
          orderedMainSlots={vm.visibleSlots.mainSlots}
          meals={vm.normalizedMeals}
          consumedFromSnapshot={slotBudget.consumed}
          energyNeed={slotBudget.target}
          deltaCalories={slotBudget.delta}
          isLocked={slotBudget.isLocked}
          isPastDay={vm.liveSnapshot.isPastDay}
          isEditorOpen={vm.openEditorSlotId === slotBudget.slotId}
          onToggleLock={toggleLockSlot}
          onToggleEditor={vm.handleToggleEditor}
          onApplyTarget={vm.handleApplySlotTarget}
          onAbsorbDelta={vm.handleAbsorbSlotDelta}
          onEditItem={vm.handleEditItem}
          startDate={startDate}
          endDate={endDate}
        />
      ))}

      {vm.visibleSlots.showSupplements ? (
        <MealSection
          key={MealTime.Supplements}
          mealType={MealTime.Supplements}
          orderedMainSlots={vm.visibleSlots.mainSlots}
          meals={vm.normalizedMeals}
          energyNeed={0}
          deltaCalories={0}
          isLocked={false}
          isPastDay={vm.liveSnapshot.isPastDay}
          onEditItem={vm.handleEditItem}
          startDate={startDate}
          endDate={endDate}
        />
      ) : null}

      <MealsQuickExtrasBar
        quickExtraConfigs={vm.quickExtraConfigs}
        budgetBySlot={vm.budgetBySlot}
        isPastDay={vm.liveSnapshot.isPastDay}
        isDark={vm.isDark}
        onOpenQuickSlot={vm.handleOpenQuickSlot}
      />

      <EditMealItemModal
        visible={Boolean(vm.selectedItem)}
        item={vm.selectedItem}
        dateLabel={vm.effectiveDate}
        isPending={vm.isPending}
        onClose={vm.handleCloseEditor}
        onSave={vm.handleSaveEdit}
        onReplace={vm.handleReplaceItem}
        onDelete={vm.handleDeleteItem}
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
