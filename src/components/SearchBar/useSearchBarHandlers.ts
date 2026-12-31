import { useCallback } from "react";
import type { useSearchBarController } from "./useSearchBarController";

type SearchBarController = ReturnType<typeof useSearchBarController>;

export function useSearchBarHandlers(
  controller: SearchBarController,
  handlers: {
    onToggleCategory?: (categoryId: number) => void;
    onSelectAllCategories?: () => void;
    onClearAllCategories?: () => void;
  },
) {
  const { voice, handleTextChange } = controller;
  const { onMicPress, openTextInput } = voice;
  const {
    onToggleCategory,
    onSelectAllCategories,
    onClearAllCategories,
  } = handlers;
  const handleClear = useCallback(
    () => handleTextChange(""),
    [handleTextChange],
  );
  const handleOpenFilter = useCallback(
    () => controller.setIsFilterOpen(true),
    [controller],
  );
  const handleCloseFilter = useCallback(
    () => controller.setIsFilterOpen(false),
    [controller],
  );
  const handleFocus = useCallback(
    () => controller.setIsFocused(true),
    [controller],
  );
  const handleBlur = useCallback(
    () => controller.setIsFocused(false),
    [controller],
  );
  const handleVoicePress = useCallback(() => onMicPress(), [onMicPress]);
  const handleVoiceLongPress = useCallback(
    () => openTextInput(),
    [openTextInput],
  );
  const handleToggleCategory = useCallback(
    (id: number) => onToggleCategory?.(id),
    [onToggleCategory],
  );
  const handleSelectAll = useCallback(() => {
    onSelectAllCategories?.();
  }, [onSelectAllCategories]);
  const handleClearAll = useCallback(() => {
    onClearAllCategories?.();
  }, [onClearAllCategories]);
  return {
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
  };
}
