import useMe from "@/src/query/hooks/useMe";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import {
  toggleLockSlot,
  useAddMealRoutingStore,
} from "@/src/screens/addMeal/mealRoutingStore";
import { EditMealItemModal } from "@/src/screens/daySummary/components/EditMealItemModal";
import { Food, MealTime } from "@/src/screens/home/types";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  buildLiveMealSnapshot,
  formatLocalDateKey,
  resolveActiveDailyTargets,
  resolveVisibleMealSlots,
} from "@/src/utils/nutritionSystem";
import { useColorScheme } from "nativewind";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { MealHeader } from "./MealHeader";
import { MealItem, type MealItemProps } from "./MealItem";
import { MealSection } from "./MealSection";
import { MealsLiveHeaderStrip } from "./MealsLiveHeaderStrip";
import { MealsQuickExtrasBar } from "./MealsQuickExtrasBar";
import { MoreRecords, NoRecords } from "./MealStates";
import {
  buildLiveSlotOrder,
  buildQuickExtraConfigs,
  resolveDisplaySlotTitle,
  resolveEffectiveDateKey,
} from "./mealSlotUtils";
import type { MealSectionProps, MealsProps } from "./types";
import { useMealsActions } from "./useMealsActions";

// Main Meals component wired directly to LiveMealSnapshot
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

  const todayDateKey = formatLocalDateKey(new Date());
  const effectiveDate = resolveEffectiveDateKey(startDate, new Date());

  const { meals } = useMeals({ startDate, endDate });
  const { water } = useWater({ date: effectiveDate });
  const { me } = useMe();
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const routingStore = useAddMealRoutingStore();

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs whenever state or meal/water signal revision changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(nutritionState, nutritionPlan, effectiveDate),
    [nutritionState, nutritionPlan, effectiveDate],
  );

  const totalCalories =
    activeTargets.targetCalories > 0
      ? activeTargets.targetCalories
      : me?.nutritionalNeed?.calories || 0;

  const visibleSlots = useMemo(
    () =>
      resolveVisibleMealSlots({
        mealsPerDay: nutritionState.profile.mealsPerDay,
        mainMealOrder: nutritionState.profile.mainMealOrder,
        takesSupplements: nutritionState.profile.takesSupplements,
        doesExercise: nutritionState.profile.doesExercise,
        showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
        loggedMealsByType: meals,
        keepLoggedSupplements: true,
      }),
    [
      meals,
      nutritionState.profile.doesExercise,
      nutritionState.profile.mainMealOrder,
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.showWorkoutMeals,
      nutritionState.profile.takesSupplements,
    ],
  );

  const liveSlots = useMemo(
    () => buildLiveSlotOrder(visibleSlots, meals),
    [meals, visibleSlots],
  );

  const liveSnapshot = useMemo(
    () =>
      buildLiveMealSnapshot({
        date: effectiveDate,
        todayDate: todayDateKey,
        dailyGoalKcal: totalCalories,
        liveSlots,
        mealsBySlot: meals,
        preferences: routingStore.prefs,
        waterMl: water?.daily_total ?? appSignals.todayWaterMl,
        waterTargetMl: activeTargets.hydrationTargetMl,
        dailyLogs: appSignals.dailyLogs,
        isDraft: false,
      }),
    [
      activeTargets.hydrationTargetMl,
      appSignals.dailyLogs,
      appSignals.todayWaterMl,
      effectiveDate,
      liveSlots,
      meals,
      routingStore.prefs,
      todayDateKey,
      totalCalories,
      water?.daily_total,
    ],
  );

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

  const hasCustomSplit =
    Object.keys(routingStore.prefs.slotTargetOverrides).length > 0 ||
    routingStore.prefs.lockedSlots.length > 0;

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

  const normalizedMeals = (meals || {}) as { [key: string]: Food[] };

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

      {visibleSectionBudgets.map((slotBudget) => {
        const mealType = slotBudget.slotId as MealTime;
        return (
          <MealSection
            key={slotBudget.slotId}
            mealType={mealType}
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
            onEditItem={(item, slot) =>
              setSelectedItem({ ...item, mealTime: slot })
            }
            startDate={startDate}
            endDate={endDate}
          />
        );
      })}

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
          onEditItem={(item, slot) =>
            setSelectedItem({ ...item, mealTime: slot })
          }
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
        onClose={() => setSelectedItem(null)}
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
