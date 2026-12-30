import React from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import LottieView from "lottie-react-native";
import { useTranslation } from "react-i18next";
import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import FoodListItem from "@/src/components/FoodListItem";
import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import type { FoodToInsert } from "@/src/utils/services";
import { SupplementEntrySection } from "./components/SupplementEntrySection";
import type { FoodsListRow } from "./types";
import {
  formatQuantityValue,
  type MealTimeMeta,
} from "./selectionUtils";

export interface AddMealContextBarProps {
  mealMeta: MealTimeMeta;
  mealLabelEmoji: string;
  isRTL: boolean;
}

const AddMealContextBarComponent: React.FC<AddMealContextBarProps> = ({
  mealMeta,
  mealLabelEmoji,
  isRTL,
}) => {
  const { t } = useTranslation();

  return (
    <View
      testID="add-meal-context-bar"
      className="flex-row items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1 dark:border-zinc-900 dark:bg-black"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
    >
      <View
        className={`min-w-0 shrink flex-row items-center gap-1.5 rounded-full border px-2.5 py-1 ${mealMeta.badgeBgClass} ${mealMeta.badgeBorderClass}`}
      >
        <Ionicons
          name={mealMeta.iconName}
          size={14}
          color={mealMeta.accentColor}
        />
        <Text
          numberOfLines={1}
          className={`shrink text-xs font-bold ${mealMeta.badgeTextClass}`}
        >
          {t("home.addMeal.ADDING_TO_MEAL", { meal: mealLabelEmoji })}
        </Text>
      </View>

      <FocusHighlight id="consumed_at" borderRadius={999}>
        <ConsumedAtChip testID="add-meal-consumed-at-chip" />
      </FocusHighlight>
    </View>
  );
};

function resolveSectionAppearance(
  variant: "contextual" | "history" | "catalog" | "popular",
  mealMeta: MealTimeMeta,
): { iconName: keyof typeof Ionicons.glyphMap; iconColor: string } {
  if (variant === "contextual") {
    return { iconName: mealMeta.iconName, iconColor: mealMeta.accentColor };
  }
  if (variant === "history") return { iconName: "restaurant-outline", iconColor: "#059669" };
  if (variant === "catalog") return { iconName: "library-outline", iconColor: "#64748B" };
  return { iconName: "flame-outline", iconColor: "#F59E0B" };
}

export interface AddMealRowItemProps {
  item: FoodsListRow;
  mealMeta: MealTimeMeta;
  isRTL: boolean;
  selectedQuantityMap: Map<string, number>;
  onFoodPress: (food: FoodType) => void;
  onLongPress: (food: FoodType) => void;
  onIncrementFood: (food: FoodType) => void;
  onDecrementFood: (food: FoodType) => void;
}

const AddMealRowItemComponent: React.FC<AddMealRowItemProps> = ({
  item,
  mealMeta,
  isRTL,
  selectedQuantityMap,
  onFoodPress,
  onLongPress,
  onIncrementFood,
  onDecrementFood,
}) => {
  const { t } = useTranslation();

  if (item.type === "section") {
    const { iconName, iconColor } = resolveSectionAppearance(item.variant, mealMeta);

    return (
      <View
        className="px-3.5 pb-1.5 pt-3.5"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
      >
        <View className="flex-row items-center gap-2">
          <Ionicons name={iconName} size={17} color={iconColor} />
          <Text
            className="flex-1 text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100"
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {item.title}
          </Text>
        </View>
        <Text
          className="mt-0.5 text-xs text-slate-500 dark:text-slate-400"
          style={{ textAlign: isRTL ? "right" : "left" }}
        >
          {item.subtitle}
        </Text>
      </View>
    );
  }

  const selectedQty = selectedQuantityMap.get(item.food.id);
  const quantityDisplay =
    selectedQty !== undefined
      ? t("home.addMeal.SERVING_MULTIPLIER", {
          qty: formatQuantityValue(selectedQty),
          grams: Math.round(selectedQty * 100),
        })
      : undefined;

  return (
    <FoodListItem
      food={item.food}
      frequency={item.frequency}
      onPress={onFoodPress}
      onLongPress={onLongPress}
      selectedQuantity={selectedQty}
      quantityDisplay={quantityDisplay}
      onIncrementQuantity={onIncrementFood}
      onDecrementQuantity={onDecrementFood}
    />
  );
};

export interface AddMealEmptyStateProps {
  emptyAnimSize: number;
  isPreSearchMode: boolean;
  isError: boolean;
  isLoading: boolean;
  allCategoriesHidden: boolean;
}

const AddMealEmptyStateComponent: React.FC<AddMealEmptyStateProps> = ({
  emptyAnimSize,
  isPreSearchMode,
  isError,
  isLoading,
  allCategoriesHidden,
}) => {
  const { t } = useTranslation();

  return (
    <View className="flex-1 items-center justify-center px-6 py-6">
      <LottieView
        source={EmptyLottieGreen}
        autoPlay
        loop
        style={{ width: emptyAnimSize, height: emptyAnimSize }}
        webStyle={{ width: emptyAnimSize, height: emptyAnimSize }}
      />
      <Text className="text-center text-lg font-semibold text-gray-500 dark:text-gray-400">
        {!isPreSearchMode && isError
          ? t("foods.fetchError")
          : !isPreSearchMode && isLoading
            ? t("foods.loading")
            : allCategoriesHidden
              ? t("foods.search.allHiddenHint")
              : t("foods.noResults")}
      </Text>
    </View>
  );
};

export interface AddMealSupplementsViewProps {
  isPending: boolean;
  effectiveSupplementSaveError: string | null;
  onSaveSupplements: (foods: FoodToInsert[]) => void;
  onInvalidDate: () => void;
}

const AddMealSupplementsViewComponent: React.FC<AddMealSupplementsViewProps> = ({
  isPending,
  effectiveSupplementSaveError,
  onSaveSupplements,
  onInvalidDate,
}) => {
  const { t } = useTranslation();
  const supplementHeaderText = `${t("home.addMeal.ADD_SUPPLEMENT_HEADER")} / ${t("Meals.SUPPLEMENTS")}`;

  return (
    <View style={{ flex: 1 }} className="bg-white dark:bg-black">
      <View style={{ flex: 1 }} className="flex-col gap-2 p-4">
        <Text className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          {supplementHeaderText}
        </Text>

        <View className="gap-1.5">
          <ConsumedAtChip
            variant="form"
            testID="add-supplement-consumed-at-chip"
          />
        </View>

        <SupplementEntrySection
          dateValid
          isSaving={isPending}
          saveErrorMessage={effectiveSupplementSaveError}
          onInvalidDate={onInvalidDate}
          onSave={onSaveSupplements}
        />
      </View>
    </View>
  );
};

const areRowHandlersEqual = (prev: AddMealRowItemProps, next: AddMealRowItemProps) =>
  prev.onFoodPress === next.onFoodPress &&
  prev.onLongPress === next.onLongPress &&
  prev.onIncrementFood === next.onIncrementFood &&
  prev.onDecrementFood === next.onDecrementFood;

const areRowStaticPropsEqual = (prev: AddMealRowItemProps, next: AddMealRowItemProps) =>
  prev.item === next.item &&
  prev.mealMeta === next.mealMeta &&
  prev.isRTL === next.isRTL;

const areAddMealRowPropsEqual = (
  prev: AddMealRowItemProps,
  next: AddMealRowItemProps,
): boolean => {
  if (!areRowStaticPropsEqual(prev, next)) return false;
  if (!areRowHandlersEqual(prev, next)) return false;
  if (next.item.type === "section") return true;
  const foodId = next.item.food.id;
  return (
    prev.selectedQuantityMap.get(foodId) ===
    next.selectedQuantityMap.get(foodId)
  );
};

export const AddMealContextBar = React.memo(AddMealContextBarComponent);
AddMealContextBar.displayName = "AddMealContextBar";
export const AddMealRowItem = React.memo(
  AddMealRowItemComponent,
  areAddMealRowPropsEqual,
);
AddMealRowItem.displayName = "AddMealRowItem";
export const AddMealEmptyState = React.memo(AddMealEmptyStateComponent);
AddMealEmptyState.displayName = "AddMealEmptyState";
export const AddMealSupplementsView = React.memo(AddMealSupplementsViewComponent);
AddMealSupplementsView.displayName = "AddMealSupplementsView";
