import React, { useCallback, useRef } from "react";
import { View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useModeTokens } from "@/src/modes/useModeTokens";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import SearchBar from "@/src/components/SearchBar";
import CustomBuilderEntry from "@/src/components/CustomBuilderEntry";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { LiveMealRoutingBar } from "./components/LiveMealRoutingBar";
import { QuickAddModeBanner } from "./components/QuickAddModeBanner";
import { SelectedFoodsList } from "./components/SelectedFoodsList";
import {
  dismissNoticeForSession,
  resetAllLearnedPreferences,
  resetCalorieDistribution,
  resetItemLearnedPreference,
  setSlotTargetOverride,
  toggleLockSlot,
} from "./mealRoutingStore";
import {
  AddMealContextBar,
  AddMealEmptyState,
  AddMealRowItem,
  AddMealSupplementsView,
} from "./AddMealSections";
import type { FoodsListRow } from "./types";
import { useAddMealController } from "./useAddMealController";
import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import type { MealTimeMeta } from "./selectionUtils";

type AddMealController = ReturnType<typeof useAddMealController>;

type AddMealRoutingSectionProps = Pick<
  AddMealController,
  | "liveSnapshot"
  | "effectiveMealTime"
  | "resolveSlotShortLabel"
  | "routingDecision"
  | "undoOverrideStack"
  | "routingStore"
  | "primarySelectedKey"
  | "hasLearnedPrefForSelected"
  | "handleSelectDestinationSlot"
  | "handleUndoDraft"
  | "handleToggleOffDay"
  | "handleToggleStrictNoOverflow"
  | "handleAbsorbDelta"
>;

const AddMealRoutingSectionComponent = ({
  liveSnapshot,
  effectiveMealTime,
  resolveSlotShortLabel,
  routingDecision,
  undoOverrideStack,
  routingStore,
  primarySelectedKey,
  hasLearnedPrefForSelected,
  handleSelectDestinationSlot,
  handleUndoDraft,
  handleToggleOffDay,
  handleToggleStrictNoOverflow,
  handleAbsorbDelta,
}: AddMealRoutingSectionProps) => (
  <LiveMealRoutingBar
    snapshot={liveSnapshot}
    activeSlotId={effectiveMealTime}
    slotLabelResolver={resolveSlotShortLabel}
    routingDecision={routingDecision}
    canUndoDraft={undoOverrideStack.length > 0}
    dismissedNoticeIds={routingStore.dismissedNoticeIds}
    selectedItemKey={primarySelectedKey}
    hasLearnedPrefForSelectedItem={hasLearnedPrefForSelected}
    onSelectSlot={handleSelectDestinationSlot}
    onUndoDraft={handleUndoDraft}
    onDismissNotice={dismissNoticeForSession}
    onToggleOffDay={handleToggleOffDay}
    onToggleStrictNoOverflow={handleToggleStrictNoOverflow}
    onUpdateSlotTarget={setSlotTargetOverride}
    onToggleLockSlot={toggleLockSlot}
    onAbsorbDelta={handleAbsorbDelta}
    onResetDistribution={resetCalorieDistribution}
    onResetItemPreference={resetItemLearnedPreference}
    onResetAllPreferences={resetAllLearnedPreferences}
  />
);

const AddMealRoutingSection = React.memo(AddMealRoutingSectionComponent);
AddMealRoutingSection.displayName = "AddMealRoutingSection";

interface AddMealFoodListProps {
  rows: FoodsListRow[];
  mealMeta: MealTimeMeta;
  isRTL: boolean;
  selectedQuantityMap: Map<string, number>;
  selectedCount: number;
  emptyAnimSize: number;
  isPreSearchMode: boolean;
  isError: boolean;
  isLoading: boolean;
  allCategoriesHidden: boolean;
  onFoodPress: (food: FoodType) => void;
  onLongPress: (food: FoodType) => void;
  onIncrementFood: (food: FoodType) => void;
  onDecrementFood: (food: FoodType) => void;
  onEndReached: () => void;
}

const AddMealFoodListComponent = ({
  rows,
  mealMeta,
  isRTL,
  selectedQuantityMap,
  selectedCount,
  emptyAnimSize,
  isPreSearchMode,
  isError,
  isLoading,
  allCategoriesHidden,
  onFoodPress,
  onLongPress,
  onIncrementFood,
  onDecrementFood,
  onEndReached,
}: AddMealFoodListProps) => {
  const flashListRef = useRef(null);
  const modeTokens = useModeTokens();
  const listTokens = modeTokens.surfaces.contentList;
  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);
  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) => (
      <AddMealRowItem
        item={item}
        mealMeta={mealMeta}
        isRTL={isRTL}
        selectedQuantityMap={selectedQuantityMap}
        onFoodPress={onFoodPress}
        onLongPress={onLongPress}
        onIncrementFood={onIncrementFood}
        onDecrementFood={onDecrementFood}
      />
    ),
    [
      isRTL,
      mealMeta,
      onDecrementFood,
      onFoodPress,
      onIncrementFood,
      onLongPress,
      selectedQuantityMap,
    ],
  );

  return (
    <View
      className="flex-1 bg-slate-50/70 dark:bg-black"
      style={{ overflow: "hidden" }}
    >
      <FlashList
        ref={flashListRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: listTokens.listPaddingTop,
          paddingBottom: Math.max(
            selectedCount > 0 ? 96 : 28,
            listTokens.listPaddingBottom,
          ),
        }}
        data={rows}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        renderItem={renderListRow}
        onEndReachedThreshold={0.4}
        onEndReached={onEndReached}
        ListEmptyComponent={
          <AddMealEmptyState
            emptyAnimSize={emptyAnimSize}
            isPreSearchMode={isPreSearchMode}
            isError={isError}
            isLoading={isLoading}
            allCategoriesHidden={allCategoriesHidden}
          />
        }
      />
    </View>
  );
};

const AddMealFoodList = React.memo(AddMealFoodListComponent);
AddMealFoodList.displayName = "AddMealFoodList";

const AddMeals: React.FC = () => {
  const c = useAddMealController();

  if (c.isSupplementCategory) {
    return (
      <AddMealSupplementsView
        isPending={c.isPending}
        effectiveSupplementSaveError={c.effectiveSupplementSaveError}
        onInvalidDate={c.handleInvalidSupplementDate}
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

        <QuickAddModeBanner visible={c.isQuickAddMode} />

        <AddMealRoutingSection
          liveSnapshot={c.liveSnapshot}
          effectiveMealTime={c.effectiveMealTime}
          resolveSlotShortLabel={c.resolveSlotShortLabel}
          routingDecision={c.routingDecision}
          undoOverrideStack={c.undoOverrideStack}
          routingStore={c.routingStore}
          primarySelectedKey={c.primarySelectedKey}
          hasLearnedPrefForSelected={c.hasLearnedPrefForSelected}
          handleSelectDestinationSlot={c.handleSelectDestinationSlot}
          handleUndoDraft={c.handleUndoDraft}
          handleToggleOffDay={c.handleToggleOffDay}
          handleToggleStrictNoOverflow={c.handleToggleStrictNoOverflow}
          handleAbsorbDelta={c.handleAbsorbDelta}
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

        <CustomBuilderEntry />

        <AddMealFoodList
          rows={c.listData}
          mealMeta={c.mealMeta}
          isRTL={c.isRTL}
          selectedQuantityMap={c.selectedQuantityMap}
          selectedCount={c.selectedItems.length}
          emptyAnimSize={c.emptyAnimSize}
          isPreSearchMode={c.isPreSearchMode}
          isError={c.isError}
          isLoading={c.isLoading}
          allCategoriesHidden={c.allCategoriesHidden}
          onFoodPress={c.handleFoodPress}
          onLongPress={c.handleLongPress}
          onIncrementFood={c.handleIncrementFood}
          onDecrementFood={c.handleDecrementFood}
          onEndReached={c.handleEndReached}
        />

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
