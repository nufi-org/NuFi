import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import type { MealItemViewModel } from "./daySummaryModel";

export const MealItemThumbnail = ({ item }: { item: MealItemViewModel }) => {
  if (item.isSupplement) {
    return (
      <View
        style={{ width: item.thumbSize, height: item.thumbSize }}
        className="items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60"
      >
        <Ionicons
          name="medkit-outline"
          size={24}
          color={item.isDark ? "#2DD4BF" : "#0F766E"}
        />
      </View>
    );
  }
  if (item.lowResImage) {
    return (
      <Image
        source={{ uri: item.lowResImage }}
        style={{
          width: item.thumbSize,
          height: item.thumbSize,
          borderWidth: 1,
          borderColor: "#00000020",
          borderRadius: 8,
        }}
      />
    );
  }
  return (
    <View
      style={{ width: item.thumbSize, height: item.thumbSize }}
      className="items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50"
    >
      <Ionicons
        name="restaurant-outline"
        size={22}
        color={item.isDark ? "#34D399" : "#059669"}
      />
    </View>
  );
};

const textAlignStyle = (isRTL: boolean) => ({
  textAlign: isRTL ? ("right" as const) : ("left" as const),
});

export const MealItemTitleRow = ({ item }: { item: MealItemViewModel }) => (
  <View className="flex-row items-center justify-between gap-2">
    <Text
      numberOfLines={1}
      style={textAlignStyle(item.isRTL)}
      className="flex-1 text-sm font-bold text-black dark:text-white"
    >
      {item.title}
    </Text>
    <View className="flex-row items-center gap-1.5">
      <View className="rounded-md bg-emerald-50 px-1.5 py-0.5 dark:bg-emerald-950/60">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
        >
          {item.quantityBadge}
        </Text>
      </View>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className="text-xs font-semibold text-gray-700 dark:text-gray-200"
      >
        {item.badgeText}
      </Text>
    </View>
  </View>
);

export const MealItemMetaRow = ({ item }: { item: MealItemViewModel }) => (
  <View className="flex-row items-center gap-2">
    <Text
      numberOfLines={1}
      style={textAlignStyle(item.isRTL)}
      className="shrink text-[11px] font-medium text-gray-500 dark:text-gray-400"
    >
      {item.category}
    </Text>
    {item.consumedTimeBadge ? (
      <View
        testID={`day-summary-item-time-${item.id}`}
        accessibilityLabel={item.timeBadgeA11y ?? undefined}
        className="flex-row items-center gap-0.5"
      >
        <Ionicons
          name="time-outline"
          size={11}
          color={item.isDark ? "#9CA3AF" : "#6B7280"}
        />
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-[11px] font-medium text-gray-500 dark:text-gray-400"
        >
          {item.consumedTimeBadge}
        </Text>
      </View>
    ) : null}
  </View>
);

export const MealItemActions = ({
  item,
  onEdit,
  onDelete,
}: {
  item: MealItemViewModel;
  onEdit: () => void;
  onDelete: () => void;
}) => (
  <View className="flex-row items-center gap-1">
    <Pressable
      testID={`day-summary-edit-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={item.editItemA11y}
      onPress={onEdit}
      style={{ width: item.actionBtnSize, height: item.actionBtnSize }}
      className="items-center justify-center rounded-lg bg-gray-100 active:opacity-75 dark:bg-gray-800"
    >
      <Ionicons
        name="create-outline"
        size={17}
        color={item.isDark ? "#34D399" : "#059669"}
      />
    </Pressable>
    <Pressable
      testID={`day-summary-delete-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={item.deleteItemA11y}
      onPress={onDelete}
      style={{ width: item.actionBtnSize, height: item.actionBtnSize }}
      className="items-center justify-center rounded-lg bg-red-50 active:opacity-75 dark:bg-red-950/50"
    >
      <Ionicons
        name="trash-outline"
        size={16}
        color={item.isDark ? "#F87171" : "#DC2626"}
      />
    </Pressable>
  </View>
);

export const mealItemDescStyle = (item: MealItemViewModel) => ({
  ...textAlignStyle(item.isRTL),
  fontVariant: ["tabular-nums"] as const,
});
