import { useCallback } from "react";
import { View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import type { MealTime } from "@/src/screens/home/types";
import type { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";
import FoodCategoryFilterModal from "./FoodCategoryFilterModal";
import { SearchBarField } from "./SearchBarField";
import { SearchBarVoiceOverlay } from "./SearchBarVoiceOverlay";
import { useSearchBarController } from "./useSearchBarController";

type SearchBarProps = {
  value?: string;
  onChangeText: (text: string) => void;
  categories?: FoodCategoryFilterOption[];
  excludedCategoryIds?: number[];
  onToggleCategory?: (categoryId: number) => void;
  onSelectAllCategories?: () => void;
  onClearAllCategories?: () => void;
  disabled?: boolean;
  showVoiceButton?: boolean;
  targetMealTime?: MealTime;
  targetMealLabel?: string;
  preserveTimestampOnVoiceExit?: boolean;
  focusSearchOnVoiceManual?: boolean;
  onVoiceSaved?: () => void;
  onVoiceManualSearch?: () => void;
};

const SearchBar = ({
  value,
  onChangeText,
  categories,
  excludedCategoryIds = [],
  onToggleCategory,
  onSelectAllCategories,
  onClearAllCategories,
  disabled = false,
  showVoiceButton = false,
  targetMealTime,
  targetMealLabel,
  preserveTimestampOnVoiceExit = false,
  focusSearchOnVoiceManual = false,
  onVoiceSaved,
  onVoiceManualSearch,
}: SearchBarProps) => {
  const controller = useSearchBarController({
    value,
    onChangeText,
    categories,
    excludedCategoryIds,
    disabled,
    showVoiceButton,
    targetMealTime,
    preserveTimestampOnVoiceExit,
    focusSearchOnVoiceManual,
    onVoiceSaved,
    onVoiceManualSearch,
  });
  const { responsiveSize } = useProportionalScale();
  const {
    voice, searchInputRef, isDark, isRTL, isFocused, setIsFocused, isFilterOpen,
    setIsFilterOpen, currentText, resolvedCategories, handleTextChange,
  } = controller;
  const { onMicPress, openTextInput } = voice;
  const handleClear = useCallback(
    () => handleTextChange(""),
    [handleTextChange],
  );
  const handleOpenFilter = useCallback(
    () => setIsFilterOpen(true),
    [setIsFilterOpen],
  );
  const handleCloseFilter = useCallback(
    () => setIsFilterOpen(false),
    [setIsFilterOpen],
  );
  const handleFocus = useCallback(() => setIsFocused(true), [setIsFocused]);
  const handleBlur = useCallback(() => setIsFocused(false), [setIsFocused]);
  const handleVoicePress = useCallback(() => {
    onMicPress();
  }, [onMicPress]);
  const handleVoiceLongPress = useCallback(() => {
    openTextInput();
  }, [openTextInput]);
  const handleToggleCategory = useCallback(
    (id: number) => {
      onToggleCategory?.(id);
    },
    [onToggleCategory],
  );
  const handleSelectAll = useCallback(() => {
    onSelectAllCategories?.();
  }, [onSelectAllCategories]);
  const handleClearAll = useCallback(() => {
    onClearAllCategories?.();
  }, [onClearAllCategories]);
  const excludedCount = excludedCategoryIds.length;
  const hasActiveFilter = excludedCount > 0;

  return (
    <View className="w-full bg-white px-3 pb-2 pt-2 dark:bg-black">
      <SearchBarField
        currentText={currentText}
        disabled={disabled}
        isDark={isDark}
        isFocused={isFocused}
        isRTL={isRTL}
        hasActiveFilter={hasActiveFilter}
        excludedCount={excludedCount}
        showVoiceButton={showVoiceButton}
        isListening={voice.isListening}
        inputRef={searchInputRef}
        barMinHeight={responsiveSize(48, { min: 44, max: 56 })}
        actionSize={responsiveSize(36, { min: 34, max: 42 })}
        iconSize={responsiveSize(20, { min: 18, max: 23 })}
        fontSize={responsiveSize(15, { min: 14, max: 17 })}
        responsiveSize={responsiveSize}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChangeText={handleTextChange}
        onClear={handleClear}
        onOpenFilter={handleOpenFilter}
        onVoicePress={handleVoicePress}
        onVoiceLongPress={handleVoiceLongPress}
      />
      <FoodCategoryFilterModal
        visible={isFilterOpen}
        onClose={handleCloseFilter}
        categories={resolvedCategories}
        excludedCategoryIds={excludedCategoryIds}
        onToggleCategory={handleToggleCategory}
        onSelectAll={handleSelectAll}
        onClearAll={handleClearAll}
      />
      {showVoiceButton ? (
        <SearchBarVoiceOverlay voice={voice} targetMealLabel={targetMealLabel} />
      ) : null}
    </View>
  );
};

export default SearchBar;
