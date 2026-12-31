import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "@/src/utils/usdaDatabase";
import type { CatalogPickerFood } from "./types";

interface CatalogPickerHeaderProps {
  title: string;
  term: string;
  isRTL: boolean;
  closeLabel: string;
  searchPlaceholder: string;
  testID: string;
  responsiveSize: (size: number) => number;
  onChangeTerm: (value: string) => void;
  onClose: () => void;
}

export const CatalogPickerHeader = ({
  title,
  term,
  isRTL,
  closeLabel,
  searchPlaceholder,
  testID,
  responsiveSize,
  onChangeTerm,
  onClose,
}: CatalogPickerHeaderProps) => {
  const tokens = useModeTokens();
  const textAlign = isRTL ? "right" : "left";
  const target = Math.max(44, tokens.targetSize);
  return (
    <>
      <View className="mb-3 flex-row items-center justify-between gap-2">
        <Text
          className="flex-1 text-lg font-bold text-zinc-900 dark:text-white"
          style={{ textAlign }}
        >
          {title}
        </Text>
        <Pressable
          testID={`${testID}-close`}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          hitSlop={10}
          onPress={onClose}
          style={{ minWidth: target, minHeight: target }}
          className="items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"
        >
          <Ionicons name="close" size={responsiveSize(20)} color="#64748B" />
        </Pressable>
      </View>
      <View className="mb-3 flex-row items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 dark:border-zinc-700 dark:bg-zinc-900">
        <Ionicons name="search" size={responsiveSize(18)} color="#64748B" />
        <TextInput
          testID={`${testID}-search`}
          value={term}
          onChangeText={onChangeTerm}
          placeholder={searchPlaceholder}
          placeholderTextColor="#94A3B8"
          className="min-h-11 flex-1 text-sm text-zinc-900 dark:text-white"
          style={{ textAlign, minHeight: Math.max(44, tokens.targetSize) }}
          autoCorrect={false}
        />
      </View>
    </>
  );
};

interface CatalogPickerResultsProps {
  items: CatalogPickerFood[];
  loading: boolean;
  failed: boolean;
  language: string;
  isRTL: boolean;
  testID: string;
  responsiveSize: (size: number) => number;
  onSelect: (food: CatalogPickerFood) => void;
}

export const CatalogPickerResults = ({
  items,
  loading,
  failed,
  language,
  isRTL,
  testID,
  responsiveSize,
  onSelect,
}: CatalogPickerResultsProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  if (loading) {
    return (
      <View className="items-center justify-center py-8">
        <ActivityIndicator color="#059669" />
        <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {t("favorites.picker.loading")}
        </Text>
      </View>
    );
  }
  if (failed) {
    return (
      <Text className="py-6 text-center text-sm text-red-600 dark:text-red-300">
        {t("favorites.picker.loadError")}
      </Text>
    );
  }
  if (items.length === 0) {
    return (
      <Text className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
        {t("favorites.picker.empty")}
      </Text>
    );
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: tokens.surfaces.modal.scrollPaddingBottom }}
    >
      {items.map((item) => (
        <CatalogPickerFoodRow
          key={item.id}
          item={item}
          language={language}
          isRTL={isRTL}
          testID={testID}
          responsiveSize={responsiveSize}
          onSelect={onSelect}
        />
      ))}
    </ScrollView>
  );
};

interface CatalogPickerFoodRowProps {
  item: CatalogPickerFood;
  language: string;
  isRTL: boolean;
  testID: string;
  responsiveSize: (size: number) => number;
  onSelect: (food: CatalogPickerFood) => void;
}

const CatalogPickerFoodRow = ({
  item,
  language,
  isRTL,
  testID,
  responsiveSize,
  onSelect,
}: CatalogPickerFoodRowProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const category = getUsdaCategoryInfo(item.categoryId, language);
  const displayName = localizeFoodDisplayName(item, language);
  const textAlign = isRTL ? "right" : "left";
  return (
    <Pressable
      testID={`${testID}-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={t("favorites.picker.selectItem", {
        name: displayName,
      })}
      onPress={() => onSelect(item)}
      style={{
        minHeight: Math.max(44, tokens.targetSize),
        paddingVertical: tokens.spacing.sm,
      }}
      className="flex-row items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800"
    >
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={2}
          className="text-sm font-semibold text-zinc-900 dark:text-white"
          style={{ textAlign }}
        >
          {displayName}
        </Text>
        <Text
          numberOfLines={1}
          className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400"
          style={{ textAlign }}
        >
          {t("favorites.picker.itemMeta", {
            category: category.name,
            value: Math.round(item.energy),
          })}
        </Text>
      </View>
      <Ionicons
        name="add-circle-outline"
        size={responsiveSize(24)}
        color="#059669"
      />
    </Pressable>
  );
};
