import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import Animated, { FadeIn } from "react-native-reanimated";
import type {
  DaySummaryHeaderModel,
  MealItemViewModel,
  MealSectionViewModel,
} from "./daySummaryModel";

export const DaySummaryHeaderBar = ({
  model,
}: {
  model: DaySummaryHeaderModel;
}) => (
  <View
    testID="day-summary-header-bar"
    className="flex-row items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/40"
  >
    <View className="flex-1 gap-0.5">
      <Text className="text-base font-bold text-emerald-950 dark:text-emerald-100">
        {model.headerText}
      </Text>
      <Text className="text-xs text-emerald-800/90 dark:text-emerald-200/80">
        {model.subtitle}
      </Text>
      {model.showMetaRow ? (
        <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
          {model.showHistoricalBadge ? (
            <View className="rounded-full bg-slate-200 px-2 py-0.5 dark:bg-zinc-700">
              <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-200">
                {model.historicalBadge}
              </Text>
            </View>
          ) : null}
          {model.showOffDayBadge ? (
            <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950/60">
              <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                {model.offDayBadge}
              </Text>
            </View>
          ) : null}
          {model.beverageShareLine ? (
            <View className="rounded-full bg-sky-100 px-2 py-0.5 dark:bg-sky-950/60">
              <Text className="text-[10px] font-semibold text-sky-800 dark:text-sky-200">
                {model.beverageShareLine}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
    <Pressable
      testID="day-summary-add-meal-btn"
      accessibilityRole="button"
      accessibilityLabel={model.addMealLabel}
      onPress={model.onAddPrimaryMeal}
      className="flex-row items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 active:opacity-85 dark:bg-emerald-500"
    >
      <Ionicons name="add" size={16} color="#FFFFFF" />
      <Text className="text-xs font-bold text-white">{model.addMealLabel}</Text>
    </Pressable>
  </View>
);

const MealItemThumbnail = ({ item }: { item: MealItemViewModel }) => {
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

export const MealItem = ({
  itemViewModel,
  onEdit,
  onDelete,
}: {
  itemViewModel: MealItemViewModel;
  onEdit: () => void;
  onDelete: () => void;
}) => (
  <View className="mt-2.5 flex-row items-center gap-2 rounded-xl border border-gray-200/80 bg-white p-2.5 dark:border-gray-700/80 dark:bg-gray-900/60">
    <Pressable
      testID={`day-summary-item-${itemViewModel.id}`}
      accessibilityRole="button"
      accessibilityLabel={itemViewModel.editItemA11y}
      onPress={onEdit}
      className="flex-1 flex-row items-center gap-2.5 active:opacity-85"
    >
      <MealItemThumbnail item={itemViewModel} />

      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text
            numberOfLines={1}
            style={{ textAlign: itemViewModel.isRTL ? "right" : "left" }}
            className="flex-1 text-sm font-bold text-black dark:text-white"
          >
            {itemViewModel.title}
          </Text>
          <View className="flex-row items-center gap-1.5">
            <View className="rounded-md bg-emerald-50 px-1.5 py-0.5 dark:bg-emerald-950/60">
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
              >
                {itemViewModel.quantityBadge}
              </Text>
            </View>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-xs font-semibold text-gray-700 dark:text-gray-200"
            >
              {itemViewModel.badgeText}
            </Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <Text
            numberOfLines={1}
            style={{ textAlign: itemViewModel.isRTL ? "right" : "left" }}
            className="shrink text-[11px] font-medium text-gray-500 dark:text-gray-400"
          >
            {itemViewModel.category}
          </Text>
          {itemViewModel.consumedTimeBadge ? (
            <View
              testID={`day-summary-item-time-${itemViewModel.id}`}
              accessibilityLabel={itemViewModel.timeBadgeA11y ?? undefined}
              className="flex-row items-center gap-0.5"
            >
              <Ionicons
                name="time-outline"
                size={11}
                color={itemViewModel.isDark ? "#9CA3AF" : "#6B7280"}
              />
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[11px] font-medium text-gray-500 dark:text-gray-400"
              >
                {itemViewModel.consumedTimeBadge}
              </Text>
            </View>
          ) : null}
        </View>

        <Text
          numberOfLines={1}
          style={{
            textAlign: itemViewModel.isRTL ? "right" : "left",
            fontVariant: ["tabular-nums"],
          }}
          className="text-[11px] text-gray-600 dark:text-gray-300"
        >
          {itemViewModel.macrosOrDescription}
        </Text>
      </View>
    </Pressable>

    <View className="flex-row items-center gap-1">
      <Pressable
        testID={`day-summary-edit-item-${itemViewModel.id}`}
        accessibilityRole="button"
        accessibilityLabel={itemViewModel.editItemA11y}
        onPress={onEdit}
        style={{
          width: itemViewModel.actionBtnSize,
          height: itemViewModel.actionBtnSize,
        }}
        className="items-center justify-center rounded-lg bg-gray-100 active:opacity-75 dark:bg-gray-800"
      >
        <Ionicons
          name="create-outline"
          size={17}
          color={itemViewModel.isDark ? "#34D399" : "#059669"}
        />
      </Pressable>
      <Pressable
        testID={`day-summary-delete-item-${itemViewModel.id}`}
        accessibilityRole="button"
        accessibilityLabel={itemViewModel.deleteItemA11y}
        onPress={onDelete}
        style={{
          width: itemViewModel.actionBtnSize,
          height: itemViewModel.actionBtnSize,
        }}
        className="items-center justify-center rounded-lg bg-red-50 active:opacity-75 dark:bg-red-950/50"
      >
        <Ionicons
          name="trash-outline"
          size={16}
          color={itemViewModel.isDark ? "#F87171" : "#DC2626"}
        />
      </Pressable>
    </View>
  </View>
);

export const MealSection = ({
  section,
  onAddMeal,
}: {
  section: MealSectionViewModel;
  onAddMeal: () => void;
}) => (
  <Animated.View
    className="p-0"
    entering={FadeIn.duration(180).delay(Math.min(section.index, 4) * 45)}
  >
    <View className="flex flex-col rounded-xl border border-gray-200/70 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-800">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1">
          <Text className="text-lg font-bold text-green-700 dark:text-lime-400">
            {section.title}
          </Text>

          <View className="mt-1 flex-row items-center gap-2">
            <Ionicons
              name={section.isSupplementSection ? "medkit-outline" : "flame"}
              size={16}
              color={section.isDark ? "#E5E7EB" : "#111827"}
            />
            {section.isSupplementSection ? (
              <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                {section.supplementsCountText}
              </Text>
            ) : section.showFlexibleText ? (
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-sm font-semibold text-gray-900 dark:text-white"
              >
                {section.flexibleText}
              </Text>
            ) : (
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-base font-semibold text-gray-900 dark:text-white"
              >
                {section.consumedText}
                <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {section.targetText}
                </Text>
              </Text>
            )}
          </View>
        </View>

        <Pressable
          testID={`day-summary-add-${section.type}`}
          accessibilityRole="button"
          accessibilityLabel={section.addButtonA11y}
          onPress={onAddMeal}
          style={{ width: section.addBtnSize, height: section.addBtnSize }}
          className="items-center justify-center rounded-xl bg-emerald-600 active:opacity-85 dark:bg-emerald-500"
        >
          <Ionicons name="add" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      {section.items.length === 0 ? (
        <Text className="mt-3 text-xs text-gray-500 dark:text-gray-400">
          {section.emptyText}
        </Text>
      ) : (
        section.items.map((item) => (
          <MealItem
            key={item.key}
            itemViewModel={item}
            onEdit={item.onEdit}
            onDelete={item.onDelete}
          />
        ))
      )}
    </View>
  </Animated.View>
);
