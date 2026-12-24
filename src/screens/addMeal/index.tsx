import React, { useCallback, useRef } from "react";
import { View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useTranslation } from "react-i18next";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import SearchBar from "@/src/components/SearchBar";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { LiveMealRoutingBar } from "./components/LiveMealRoutingBar";
import { SelectedFoodsList } from "./components/SelectedFoodsList";
import {
  absorbDeltaFromSlot,
  dismissNoticeForSession,
  resetAllLearnedPreferences,
  resetCalorieDistribution,
  resetItemLearnedPreference,
  setSlotTargetOverride,
  setStrictNoOverflow,
  toggleLockSlot,
  toggleOffDayMode,
} from "./mealRoutingStore";
import {
  AddMealContextBar,
  AddMealEmptyState,
  AddMealRowItem,
  AddMealSupplementsView,
} from "./AddMealSections";
import type { FoodsListRow } from "./types";
import { useAddMealController } from "./useAddMealController";

const AddMeals: React.FC = () => {
  const { t } = useTranslation();
  const c = useAddMealController();
  const flashListRef = useRef(null);

  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);

  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) => (
      <AddMealRowItem
        item={item}
        mealMeta={c.mealMeta}
        isRTL={c.isRTL}
        selectedQuantityMap={c.selectedQuantityMap}
        onFoodPress={c.handleFoodPress}
        onLongPress={c.handleLongPress}
        onIncrementFood={c.handleIncrementFood}
        onDecrementFood={c.handleDecrementFood}
      />
    ),
    [
      c.handleDecrementFood,
      c.handleFoodPress,
      c.handleIncrementFood,
      c.handleLongPress,
      c.isRTL,
      c.mealMeta,
      c.selectedQuantityMap,
    ],
  );

  if (c.isSupplementCategory) {
    return (
      <AddMealSupplementsView
        isPending={c.isPending}
        effectiveSupplementSaveError={c.effectiveSupplementSaveError}
        onInvalidDate={() =>
          c.setSupplementSaveError(t("home.addMeal.INVALID_DATE"))
        }
        onSaveSupplements={c.handleSaveSupplements}
      />
    );
  }

  return (
    <FocusHighlightProvider
      targetId={c.resolvedFocusSection ?? null}
      targetNonce={c.resolvedFocusNonce}
    >
      <View className="flex-1 bg-white dark:bg-black">
        <AddMealContextBar
          mealMeta={c.mealMeta}
          mealLabelEmoji={c.mealLabelEmoji}
          isRTL={c.isRTL}
        />

        <LiveMealRoutingBar
          snapshot={c.liveSnapshot}
          activeSlotId={c.effectiveMealTime}
          slotLabelResolver={c.resolveSlotShortLabel}
          routingDecision={c.routingDecision}
          canUndoDraft={c.undoOverrideStack.length > 0}
          dismissedNoticeIds={c.routingStore.dismissedNoticeIds}
          selectedItemKey={c.primarySelectedKey}
          hasLearnedPrefForSelectedItem={c.hasLearnedPrefForSelected}
          onSelectSlot={c.handleSelectDestinationSlot}
          onUndoDraft={c.handleUndoDraft}
          onDismissNotice={dismissNoticeForSession}
          onToggleOffDay={() => toggleOffDayMode(c.targetDateKey)}
          onToggleStrictNoOverflow={() =>
            setStrictNoOverflow(!c.routingStore.prefs.strictNoOverflow)
          }
          onUpdateSlotTarget={setSlotTargetOverride}
          onToggleLockSlot={toggleLockSlot}
          onAbsorbDelta={(slotId, deltaKcal) => {
            const currentTargets: Record<string, number> = {};
            for (const b of c.liveSnapshot.slotBudgets) {
              currentTargets[b.slotId] = b.target;
            }
            absorbDeltaFromSlot({
              sourceSlotId: slotId,
              deltaKcal,
              dailyGoalKcal: c.liveSnapshot.referenceGoalKcal,
              slots: c.liveSnapshot.orderedSlots,
              currentTargets,
            });
          }}
          onResetDistribution={resetCalorieDistribution}
          onResetItemPreference={resetItemLearnedPreference}
          onResetAllPreferences={resetAllLearnedPreferences}
        />

        <FocusHighlight id="voice_camera" borderRadius={16}>
          <SearchBar
            value={c.searchTerm}
            onChangeText={c.setSearchTerm}
            categories={c.visibleCategories}
            excludedCategoryIds={c.excludedCategoryIds}
            onToggleCategory={c.handleToggleCategory}
            onSelectAllCategories={c.handleSelectAllCategories}
            onClearAllCategories={c.handleClearAllCategories}
            showVoiceButton
            targetMealTime={c.mealMeta.mealTime as unknown as HomeMealTime}
            targetMealLabel={c.mealLabelEmoji}
            preserveTimestampOnVoiceExit
            focusSearchOnVoiceManual
            onVoiceSaved={c.handleVoiceSaved}
          />
        </FocusHighlight>

        <View
          className="flex-1 bg-slate-50/70 dark:bg-black"
          style={{ overflow: "hidden" }}
        >
          <FlashList
            ref={flashListRef}
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingTop: 4,
              paddingBottom: c.selectedItems.length > 0 ? 96 : 28,
            }}
            data={c.listData}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
            renderItem={renderListRow}
            onEndReachedThreshold={0.4}
            onEndReached={c.handleEndReached}
            ListEmptyComponent={
              <AddMealEmptyState
                emptyAnimSize={c.emptyAnimSize}
                isPreSearchMode={c.isPreSearchMode}
                isError={c.isError}
                isLoading={c.isLoading}
                allCategoriesHidden={c.allCategoriesHidden}
              />
            }
          />
        </View>

        <SelectedFoodsList
          selectedItems={c.selectedItems}
          mealMeta={c.mealMeta}
          mealLabelOverride={c.mealLabelEmoji}
          shortLabelOverride={c.mealShortName}
          dateLabel={c.formattedDateChip}
          isSaving={c.isPending}
          onIncrementQuantity={c.handleIncrementById}
          onDecrementQuantity={c.handleDecrementById}
          onRemoveFood={c.handleRemoveFood}
          onClearAll={c.handleClearAll}
          onSave={c.handleSave}
        />
      </View>
    </FocusHighlightProvider>
  );
};

export default AddMeals;
