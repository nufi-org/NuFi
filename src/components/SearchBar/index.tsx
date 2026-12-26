import React, { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";
import type { MealTime } from "@/src/screens/home/types";
import {
  FoodCategoryFilterOption,
  getStaticFoodCategories,
} from "@/src/utils/usdaDatabase";
import { VoicePreviewModal } from "@/src/components/VoicePreviewModal";
import { VoiceUndoToast } from "@/src/components/VoicePreviewModal/VoiceUndoToast";
import { useVoiceFoodInput } from "@/src/hooks/useVoiceFoodInput";
import FoodCategoryFilterModal from "./FoodCategoryFilterModal";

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
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [internalText, setInternalText] = useState("");

  useEffect(() => {
    return () => {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, []);

  const handleVoiceManualSearch =
    onVoiceManualSearch || focusSearchOnVoiceManual
      ? () => {
          onVoiceManualSearch?.();
          if (focusTimerRef.current) {
            clearTimeout(focusTimerRef.current);
          }
          focusTimerRef.current = setTimeout(() => {
            focusTimerRef.current = null;
            searchInputRef.current?.focus();
          }, 50);
        }
      : undefined;
  const voice = useVoiceFoodInput({
    enabled: showVoiceButton && !disabled,
    targetMealTime,
    preserveTimestampOnExit: preserveTimestampOnVoiceExit,
    onSaved: onVoiceSaved,
    onManualSearch: handleVoiceManualSearch,
  });

  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const currentText = value !== undefined ? value : internalText;
  const resolvedCategories = useMemo(
    () =>
      categories && categories.length > 0
        ? categories
        : getStaticFoodCategories(),
    [categories],
  );
  const excludedCount = excludedCategoryIds.length;
  const hasActiveFilter = excludedCount > 0;

  const handleTextChange = (nextText: string) => {
    if (value === undefined) {
      setInternalText(nextText);
    }
    onChangeText(nextText);
  };

  const handleClearSearch = () => {
    handleTextChange("");
  };

  const barMinHeight = responsiveSize(48, { min: 44, max: 56 });
  const actionSize = responsiveSize(36, { min: 34, max: 42 });
  const iconSize = responsiveSize(20, { min: 18, max: 23 });
  const fontSize = responsiveSize(15, { min: 14, max: 17 });

  return (
    <View className="w-full bg-white px-3 pb-2 pt-2 dark:bg-black">
      <View
        testID="foods-search-bar-container"
        className={`flex-row items-center rounded-2xl border px-2.5 ${
          isFocused
            ? "border-emerald-500 bg-white dark:border-emerald-400 dark:bg-gray-900"
            : "border-gray-200 bg-gray-100/90 dark:border-gray-800 dark:bg-gray-900"
        }`}
        style={{
          minHeight: barMinHeight,
          direction: isRTL ? "rtl" : "ltr",
          shadowColor: isFocused ? "#10B981" : "#0F172A",
          shadowOffset: { width: 0, height: isFocused ? 4 : 2 },
          shadowOpacity: isDark ? 0.28 : isFocused ? 0.14 : 0.06,
          shadowRadius: isFocused ? 10 : 6,
          elevation: isFocused ? 4 : 2,
        }}
      >
        {/* Leading search icon */}
        <View className="items-center justify-center px-1.5">
          <Ionicons
            name="search-outline"
            size={iconSize}
            color={
              isFocused || currentText.length > 0
                ? "#10B981"
                : isDark
                  ? "#9CA3AF"
                  : "#6B7280"
            }
          />
        </View>

        {/* Search input */}
        <TextInput
          ref={searchInputRef}
          testID="foods-search-input"
          value={currentText}
          onChangeText={handleTextChange}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          editable={!disabled}
          placeholder={t("home.addMeal.SEARCH_FOOD")}
          placeholderTextColor={isDark ? "#9CA3AF" : "#6B7280"}
          returnKeyType="search"
          accessibilityLabel={t("home.addMeal.SEARCH_FOOD")}
          className="min-w-0 flex-1 px-1.5 py-2 font-medium text-gray-900 dark:text-white"
          style={{
            minWidth: 0,
            fontSize,
            textAlign: isRTL ? "right" : "left",
            ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : {}),
          }}
        />

        {/* Clear search button */}
        {currentText.length > 0 && !disabled ? (
          <Pressable
            onPress={handleClearSearch}
            testID="foods-search-clear-btn"
            accessibilityRole="button"
            accessibilityLabel={t("foods.search.clearSearch")}
            className="items-center justify-center rounded-xl p-1.5"
          >
            <Ionicons
              name="close-circle"
              size={responsiveSize(18, { min: 16, max: 21 })}
              color={isDark ? "#9CA3AF" : "#6B7280"}
            />
          </Pressable>
        ) : null}

        {/* Vertical divider */}
        <View
          className="mx-1.5 bg-gray-300 dark:bg-gray-700"
          style={{ width: 1, height: responsiveSize(22, { min: 18, max: 26 }) }}
        />

        {/* Compact category filter button */}
        <Pressable
          onPress={() => {
            if (!disabled) setIsFilterOpen(true);
          }}
          disabled={disabled}
          testID="foods-category-filter-btn"
          accessibilityRole="button"
          accessibilityLabel={t("foods.search.filterButton")}
          className={`relative items-center justify-center rounded-xl ${
            hasActiveFilter
              ? "bg-emerald-500"
              : "bg-white dark:bg-gray-800"
          }`}
          style={{
            width: actionSize,
            height: actionSize,
            borderWidth: hasActiveFilter ? 0 : 1,
            borderColor: isDark ? "#374151" : "#E5E7EB",
          }}
        >
          <Ionicons
            name="options-outline"
            size={responsiveSize(18, { min: 17, max: 21 })}
            color={
              hasActiveFilter ? "#FFFFFF" : isDark ? "#E5E7EB" : "#374151"
            }
          />
          {hasActiveFilter ? (
            <View
              testID="foods-category-filter-badge"
              className="absolute -right-1 -top-1 items-center justify-center rounded-full bg-amber-500 px-1"
              style={{ minWidth: 16, height: 16 }}
            >
              <Text className="text-[10px] font-bold text-white">
                {excludedCount}
              </Text>
            </View>
          ) : null}
        </Pressable>

        {/* Voice input button (reuses Home VoiceMicButton logic) */}
        {showVoiceButton ? (
          <Pressable
            onPress={() => {
              if (!disabled) voice.onMicPress();
            }}
            onLongPress={() => {
              if (!disabled) voice.openTextInput();
            }}
            disabled={disabled}
            testID="foods-voice-input-btn"
            accessibilityRole="button"
            accessibilityLabel={
              voice.isListening ? t("voice.listening") : t("voice.microphone")
            }
            className={`items-center justify-center rounded-xl ${
              voice.isListening
                ? "bg-red-600"
                : "bg-blue-50 dark:bg-blue-950/70"
            }`}
            style={{
              width: actionSize,
              height: actionSize,
              marginLeft: isRTL ? 0 : 6,
              marginRight: isRTL ? 6 : 0,
            }}
          >
            <Ionicons
              name={voice.isListening ? "mic" : "mic-outline"}
              size={responsiveSize(19, { min: 17, max: 22 })}
              color={
                voice.isListening
                  ? "#FFFFFF"
                  : isDark
                    ? "#60A5FA"
                    : "#2563EB"
              }
            />
          </Pressable>
        ) : null}

        {/* Camera scan button */}
        <Pressable
          onPress={() => {
            if (!disabled) router.push("/camera");
          }}
          disabled={disabled}
          testID="foods-camera-scan-btn"
          accessibilityRole="button"
          accessibilityLabel={t("foods.search.openCamera")}
          className="items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/70"
          style={{
            width: actionSize,
            height: actionSize,
            marginLeft: isRTL ? 0 : 6,
            marginRight: isRTL ? 6 : 0,
          }}
        >
          <Ionicons
            name="scan-outline"
            size={responsiveSize(19, { min: 17, max: 22 })}
            color="#10B981"
          />
        </Pressable>
      </View>

      <FoodCategoryFilterModal
        visible={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        categories={resolvedCategories}
        excludedCategoryIds={excludedCategoryIds}
        onToggleCategory={(id) => onToggleCategory?.(id)}
        onSelectAll={() => onSelectAllCategories?.()}
        onClearAll={() => onClearAllCategories?.()}
      />

      {showVoiceButton ? (
        <>
          <VoicePreviewModal
            visible={voice.modalVisible}
            flowState={voice.flowState}
            spokenText={voice.spokenText}
            parseResult={voice.parseResult}
            items={voice.items}
            errorKind={voice.errorKind}
            errorMessage={voice.errorMessage}
            permissionCanAskAgain={voice.permissionCanAskAgain}
            isSaving={voice.isSaving}
            editingTranscript={voice.editingTranscript}
            targetMealLabel={targetMealLabel}
            selectedMealTime={voice.selectedMealTime}
            detectedTimeLabel={voice.detectedTimeLabel}
            onChangeMealTime={voice.setSelectedMealTime}
            onChangeItemMealSlot={voice.updateItemMealSlot}
            onSetEditingTranscript={voice.setEditingTranscript}
            onOpenTextInput={voice.openTextInput}
            onStopListening={voice.stopListening}
            onSkipPreview={voice.skipPreview}
            onCancel={voice.cancelFlow}
            onRetry={voice.startListening}
            onManualSearch={voice.openManualSearch}
            onReparseTranscript={(text) => {
              void voice.reparseTranscript(text);
            }}
            onUpdateQuantity={voice.updateItemQuantity}
            onSwitchPortion={voice.switchItemPortion}
            onSelectAlternative={voice.selectAlternative}
            onAddCompanionSuggestion={voice.addCompanionSuggestion}
            onApplyFollowUp={voice.applyFollowUpCommand}
            onRemoveItem={voice.removeItem}
            onConfirmSave={() => {
              void voice.handleConfirmSave();
            }}
          />
          <VoiceUndoToast
            undoState={voice.undoState}
            onUndo={() => {
              void voice.handleUndoSave();
            }}
            onDismiss={voice.dismissUndo}
          />
        </>
      ) : null}
    </View>
  );
};

export default SearchBar;
