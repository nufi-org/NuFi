import React, { type ComponentRef } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { orderItems } from "@/src/modes/ordering";
import {
  resolveInputTextStyle,
  resolveLeadingIconColor,
  resolveSearchContainerClass,
  resolveSearchContainerStyle,
} from "./searchBarFieldStyles";

interface SearchBarFieldProps {
  currentText: string;
  disabled: boolean;
  isDark: boolean;
  isFocused: boolean;
  isRTL: boolean;
  hasActiveFilter: boolean;
  excludedCount: number;
  showVoiceButton: boolean;
  isListening: boolean;
  inputRef: React.RefObject<ComponentRef<typeof TextInput> | null>;
  barMinHeight: number;
  actionSize: number;
  iconSize: number;
  fontSize: number;
  actionGap: number;
  actionOrder: readonly string[];
  responsiveSize: (size: number, options: { min: number; max: number }) => number;
  onFocus: () => void;
  onBlur: () => void;
  onChangeText: (text: string) => void;
  onClear: () => void;
  onOpenFilter: () => void;
  onVoicePress: () => void;
  onVoiceLongPress: () => void;
}

const SearchLeadingIcon = ({ isFocused, hasText, isDark, iconSize }: {
  isFocused: boolean;
  hasText: boolean;
  isDark: boolean;
  iconSize: number;
}) => (
  <View className="items-center justify-center px-1.5">
    <Ionicons
      name="search-outline"
      size={iconSize}
      color={resolveLeadingIconColor({ isFocused, hasText, isDark })}
    />
  </View>
);

const ClearSearchButton = ({ isDark, disabled, actionSize, responsiveSize, onClear }: {
  isDark: boolean;
  disabled: boolean;
  actionSize: number;
  responsiveSize: SearchBarFieldProps["responsiveSize"];
  onClear: () => void;
}) => {
  const { t } = useTranslation();
  if (disabled) return null;
  return (
    <Pressable
      onPress={onClear}
      testID="foods-search-clear-btn"
      accessibilityRole="button"
      accessibilityLabel={t("foods.search.clearSearch")}
      className="items-center justify-center rounded-xl"
      style={{ width: actionSize, height: actionSize }}
    >
      <Ionicons
        name="close-circle"
        size={responsiveSize(18, { min: 16, max: 21 })}
        color={isDark ? "#9CA3AF" : "#6B7280"}
      />
    </Pressable>
  );
};

function resolveFilterVisuals(
  isDark: boolean,
  isRTL: boolean,
  hasActiveFilter: boolean,
) {
  return {
    className: `relative items-center justify-center rounded-xl ${
      hasActiveFilter ? "bg-emerald-500" : "bg-white dark:bg-gray-800"
    }`,
    borderWidth: hasActiveFilter ? 0 : 1,
    borderColor: isDark ? "#374151" : "#E5E7EB",
    iconColor: hasActiveFilter ? "#FFFFFF" : isDark ? "#E5E7EB" : "#374151",
    badgeStyle: {
      minWidth: 16,
      height: 16,
      top: -4,
      right: isRTL ? undefined : -4,
      left: isRTL ? -4 : undefined,
    },
  };
}

const FilterBadge = ({ excludedCount, style }: {
  excludedCount: number;
  style: Record<string, number | undefined>;
}) => (
  <View
    testID="foods-category-filter-badge"
    className="absolute items-center justify-center rounded-full bg-amber-500 px-1"
    style={style}
  >
    <Text className="text-[10px] font-bold text-white">{excludedCount}</Text>
  </View>
);

const FilterActionButton = ({ isDark, isRTL, disabled, hasActiveFilter, excludedCount, actionSize, responsiveSize, onOpen }: {
  isDark: boolean;
  isRTL: boolean;
  disabled: boolean;
  hasActiveFilter: boolean;
  excludedCount: number;
  actionSize: number;
  responsiveSize: SearchBarFieldProps["responsiveSize"];
  onOpen: () => void;
}) => {
  const { t } = useTranslation();
  const visuals = resolveFilterVisuals(isDark, isRTL, hasActiveFilter);
  return (
    <Pressable
      onPress={() => {
        if (!disabled) onOpen();
      }}
      disabled={disabled}
      testID="foods-category-filter-btn"
      accessibilityRole="button"
      accessibilityLabel={t("foods.search.filterButton")}
      className={visuals.className}
      style={{
        width: actionSize,
        height: actionSize,
        borderWidth: visuals.borderWidth,
        borderColor: visuals.borderColor,
      }}
    >
      <Ionicons
        name="options-outline"
        size={responsiveSize(18, { min: 17, max: 21 })}
        color={visuals.iconColor}
      />
      {hasActiveFilter ? (
        <FilterBadge excludedCount={excludedCount} style={visuals.badgeStyle} />
      ) : null}
    </Pressable>
  );
};

const VoiceActionButton = ({ isDark, disabled, isListening, actionSize, actionGap, responsiveSize, onPress, onLongPress }: {
  isDark: boolean;
  disabled: boolean;
  isListening: boolean;
  actionSize: number;
  actionGap: number;
  responsiveSize: SearchBarFieldProps["responsiveSize"];
  onPress: () => void;
  onLongPress: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      testID="foods-voice-input-btn"
      accessibilityRole="button"
      accessibilityLabel={isListening ? t("voice.listening") : t("voice.microphone")}
      className={`items-center justify-center rounded-xl ${
        isListening ? "bg-red-600" : "bg-blue-50 dark:bg-blue-950/70"
      }`}
      style={{
        width: actionSize,
        height: actionSize,
        marginStart: actionGap,
      }}
    >
      <Ionicons
        name={isListening ? "mic" : "mic-outline"}
        size={responsiveSize(19, { min: 17, max: 22 })}
        color={isListening ? "#FFFFFF" : isDark ? "#60A5FA" : "#2563EB"}
      />
    </Pressable>
  );
};

const CameraActionButton = ({ disabled, actionSize, actionGap, responsiveSize }: {
  disabled: boolean;
  actionSize: number;
  actionGap: number;
  responsiveSize: SearchBarFieldProps["responsiveSize"];
}) => {
  const { t } = useTranslation();
  return (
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
        marginStart: actionGap,
      }}
    >
      <Ionicons
        name="scan-outline"
        size={responsiveSize(19, { min: 17, max: 22 })}
        color="#10B981"
      />
    </Pressable>
  );
};

const SearchBarFieldComponent = (props: SearchBarFieldProps) => {
  const { t } = useTranslation();
  const {
    currentText, disabled, isDark, isFocused, isRTL, hasActiveFilter,
    excludedCount, showVoiceButton, isListening, inputRef, barMinHeight,
    actionSize, iconSize, fontSize, actionGap, actionOrder, responsiveSize,
  } = props;
  const actionNodes: Record<string, React.ReactNode> = {
    filter: (
      <FilterActionButton
        key="filter"
        isDark={isDark}
        isRTL={isRTL}
        disabled={disabled}
        hasActiveFilter={hasActiveFilter}
        excludedCount={excludedCount}
        actionSize={actionSize}
        responsiveSize={responsiveSize}
        onOpen={props.onOpenFilter}
      />
    ),
    voice: showVoiceButton ? (
      <VoiceActionButton
        key="voice"
        isDark={isDark}
        disabled={disabled}
        isListening={isListening}
        actionSize={actionSize}
        actionGap={actionGap}
        responsiveSize={responsiveSize}
        onPress={props.onVoicePress}
        onLongPress={props.onVoiceLongPress}
      />
    ) : null,
    camera: (
      <CameraActionButton
        key="camera"
        disabled={disabled}
        actionSize={actionSize}
        actionGap={actionGap}
        responsiveSize={responsiveSize}
      />
    ),
  };
  const orderedActions = orderItems(actionOrder, [
    "filter",
    "voice",
    "camera",
  ] as const);
  return (
    <View
      testID="foods-search-bar-container"
      className={`flex-row items-center rounded-2xl border px-2.5 ${resolveSearchContainerClass(isFocused)}`}
      style={resolveSearchContainerStyle({ isFocused, isDark, isRTL, barMinHeight })}
    >
      <SearchLeadingIcon
        isFocused={isFocused}
        hasText={currentText.length > 0}
        isDark={isDark}
        iconSize={iconSize}
      />
      <TextInput
        ref={inputRef}
        testID="foods-search-input"
        value={currentText}
        onChangeText={props.onChangeText}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
        editable={!disabled}
        placeholder={t("home.addMeal.SEARCH_FOOD")}
        placeholderTextColor={isDark ? "#9CA3AF" : "#6B7280"}
        returnKeyType="search"
        accessibilityLabel={t("home.addMeal.SEARCH_FOOD")}
        className="min-w-0 flex-1 px-1.5 py-2 font-medium text-gray-900 dark:text-white"
        style={{
          ...resolveInputTextStyle({ fontSize, isRTL }),
          ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : {}),
        }}
      />
      {currentText.length > 0 ? (
        <ClearSearchButton
          isDark={isDark}
          disabled={disabled}
          actionSize={actionSize}
          responsiveSize={responsiveSize}
          onClear={props.onClear}
        />
      ) : null}
      <View
        className="mx-1.5 bg-gray-300 dark:bg-gray-700"
        style={{ width: 1, height: responsiveSize(22, { min: 18, max: 26 }) }}
      />
      {orderedActions.map((actionId) => actionNodes[actionId] ?? null)}
    </View>
  );
};

export const SearchBarField = React.memo(SearchBarFieldComponent);
SearchBarField.displayName = "SearchBarField";

export type { SearchBarFieldProps };
