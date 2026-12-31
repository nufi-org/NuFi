import { startTransition, useCallback } from "react";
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
  const { setIsFilterOpen, setIsFocused } = controller;
  const handleOpenFilter = useCallback(
    () => startTransition(() => setIsFilterOpen(true)),
    [setIsFilterOpen],
  );
  const handleCloseFilter = useCallback(
    () => startTransition(() => setIsFilterOpen(false)),
    [setIsFilterOpen],
  );
  const handleFocus = useCallback(
    () => startTransition(() => setIsFocused(true)),
    [setIsFocused],
  );
  const handleBlur = useCallback(
    () => startTransition(() => setIsFocused(false)),
    [setIsFocused],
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
