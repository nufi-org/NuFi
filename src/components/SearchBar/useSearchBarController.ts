import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import type { TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { MealTime } from "@/src/screens/home/types";
import {
  FoodCategoryFilterOption,
  getStaticFoodCategories,
} from "@/src/utils/usdaDatabase";
import { useVoiceFoodInput } from "@/src/hooks/useVoiceFoodInput";

export interface SearchBarControllerOptions {
  value?: string;
  onChangeText: (text: string) => void;
  categories?: FoodCategoryFilterOption[];
  excludedCategoryIds: number[];
  disabled: boolean;
  showVoiceButton: boolean;
  targetMealTime?: MealTime;
  preserveTimestampOnVoiceExit: boolean;
  focusSearchOnVoiceManual: boolean;
  onVoiceSaved?: () => void;
  onVoiceManualSearch?: () => void;
}

const useVoiceManualSearchHandler = (params: {
  onVoiceManualSearch?: () => void;
  focusSearchOnVoiceManual: boolean;
  focusTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  searchInputRef: React.RefObject<ComponentRef<typeof TextInput> | null>;
}) => {
  const { onVoiceManualSearch, focusSearchOnVoiceManual, focusTimerRef, searchInputRef } = params;
  if (!onVoiceManualSearch && !focusSearchOnVoiceManual) return undefined;
  return () => {
    onVoiceManualSearch?.();
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      focusTimerRef.current = null;
      searchInputRef.current?.focus();
    }, 50);
  };
};

export const useSearchBarController = (options: SearchBarControllerOptions) => {
  const {
    value, onChangeText, categories, excludedCategoryIds, disabled, showVoiceButton,
    targetMealTime, preserveTimestampOnVoiceExit, focusSearchOnVoiceManual,
    onVoiceSaved, onVoiceManualSearch,
  } = options;
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [internalText, setInternalText] = useState("");

  useEffect(() => () => {
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
  }, []);

  const handleVoiceManualSearch = useVoiceManualSearchHandler({
    onVoiceManualSearch,
    focusSearchOnVoiceManual,
    focusTimerRef,
    searchInputRef,
  });
  const voice = useVoiceFoodInput({
    enabled: showVoiceButton && !disabled,
    targetMealTime,
    preserveTimestampOnExit: preserveTimestampOnVoiceExit,
    onSaved: onVoiceSaved,
    onManualSearch: handleVoiceManualSearch,
  });
  const resolvedCategories = useMemo(
    () => (categories && categories.length > 0 ? categories : getStaticFoodCategories()),
    [categories],
  );
  const currentText = value !== undefined ? value : internalText;
  const handleTextChange = useCallback(
    (nextText: string) => {
      if (value === undefined) setInternalText(nextText);
      onChangeText(nextText);
    },
    [onChangeText, value],
  );
  return {
    t,
    voice,
    searchInputRef,
    isDark: colorScheme === "dark",
    isRTL: i18n.dir() === "rtl",
    isFocused,
    setIsFocused,
    isFilterOpen,
    setIsFilterOpen,
    currentText,
    resolvedCategories,
    excludedCategoryIds,
    handleTextChange,
  };
};
