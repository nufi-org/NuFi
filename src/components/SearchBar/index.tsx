import { View } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import type { MealTime } from "@/src/screens/home/types";
import type { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";
import FoodCategoryFilterModal from "./FoodCategoryFilterModal";
import { SearchBarField } from "./SearchBarField";
import { SearchBarVoiceOverlay } from "./SearchBarVoiceOverlay";
import { useSearchBarController } from "./useSearchBarController";
import { useSearchBarHandlers } from "./useSearchBarHandlers";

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
  const tokens = useModeTokens();
  const searchTokens = tokens.surfaces.search;
  const {
    voice, searchInputRef, isDark, isRTL, isFocused, isFilterOpen,
    currentText, resolvedCategories, handleTextChange,
  } = controller;
  const {
    handleClear,
    handleOpenFilter,
    handleCloseFilter,
    handleFocus,
    handleBlur,
    handleVoicePress,
    handleVoiceLongPress,
    handleToggleCategory,
    handleSelectAll,
    handleClearAll,
  } = useSearchBarHandlers(controller, {
    onToggleCategory,
    onSelectAllCategories,
    onClearAllCategories,
  });
  const excludedCount = excludedCategoryIds.length;
  const hasActiveFilter = excludedCount > 0;

  return (
    <View
      className="w-full bg-white dark:bg-black"
      style={{
        paddingHorizontal: tokens.spacing.md,
        paddingTop: tokens.spacing.sm,
        paddingBottom: tokens.spacing.sm,
      }}
    >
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
        barMinHeight={responsiveSize(searchTokens.barMinHeight, {
          min: 44,
          max: 72,
        })}
        actionSize={Math.max(
          36,
          responsiveSize(searchTokens.actionSize, { min: 36, max: 64 }),
        )}
        iconSize={responsiveSize(searchTokens.iconSize, { min: 18, max: 28 })}
        fontSize={responsiveSize(searchTokens.fontSize, { min: 14, max: 20 })}
        actionGap={Math.max(6, searchTokens.gap)}
        actionOrder={tokens.context.actionPriority}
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
