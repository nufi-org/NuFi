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
import { useModeTokens } from "@/src/modes/useModeTokens";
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
  const tokens = useModeTokens();

  return (
    <View
      testID="add-meal-context-bar"
      className="flex-row items-center justify-between border-b border-slate-100 bg-white dark:border-zinc-900 dark:bg-black"
      style={{
        direction: isRTL ? "rtl" : "ltr",
        gap: tokens.spacing.sm,
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.xs,
      }}
    >
      <View
        className={`min-w-0 shrink flex-row items-center rounded-full border ${mealMeta.badgeBgClass} ${mealMeta.badgeBorderClass}`}
        style={{
          gap: tokens.spacing.xs,
          paddingHorizontal: tokens.spacing.sm,
          paddingVertical: tokens.spacing.xs,
        }}
      >
        <Ionicons
          name={mealMeta.iconName}
          size={Math.round(14 * tokens.surfaces.navigation.iconScale)}
          color={mealMeta.accentColor}
        />
        <Text
          numberOfLines={1}
          className={`shrink font-bold ${mealMeta.badgeTextClass}`}
          style={{ fontSize: Math.max(11, Math.round(12 * tokens.fontScale)) }}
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
  const tokens = useModeTokens();

  if (item.type === "section") {
    const { iconName, iconColor } = resolveSectionAppearance(item.variant, mealMeta);

    return (
      <View
        style={{
          direction: isRTL ? "rtl" : "ltr",
          paddingHorizontal: tokens.spacing.md,
          paddingTop: tokens.spacing.md,
          paddingBottom: tokens.spacing.xs,
        }}
      >
        <View className="flex-row items-center" style={{ gap: tokens.spacing.sm }}>
          <Ionicons name={iconName} size={Math.round(17 * tokens.surfaces.navigation.iconScale)} color={iconColor} />
          <Text
            className="flex-1 font-bold tracking-tight text-slate-900 dark:text-slate-100"
            style={{
              textAlign: isRTL ? "right" : "left",
              fontSize: Math.max(12, Math.round(14 * tokens.fontScale)),
              lineHeight: Math.round(Math.max(12, Math.round(14 * tokens.fontScale)) * tokens.lineHeightScale),
            }}
          >
            {item.title}
          </Text>
        </View>
        <Text
          className="text-slate-500 dark:text-slate-400"
          style={{
            marginTop: tokens.spacing.xs / 2,
            textAlign: isRTL ? "right" : "left",
            fontSize: Math.max(11, Math.round(12 * tokens.fontScale)),
            lineHeight: Math.round(Math.max(11, Math.round(12 * tokens.fontScale)) * tokens.lineHeightScale),
          }}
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
      secondaryAction={{
        testID: `food-measure-${item.food.id}`,
        icon: "resize-outline",
        label: t("home.addMeal.MEASURE_FOOD"),
        onPress: () => onLongPress(item.food),
      }}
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
  const tokens = useModeTokens();

  return (
    <View
      className="flex-1 items-center justify-center"
      style={{ paddingHorizontal: tokens.spacing.xl, paddingVertical: tokens.spacing.xl }}
    >
      <LottieView
        source={EmptyLottieGreen}
        autoPlay={!tokens.reducedMotion}
        loop={!tokens.reducedMotion}
        style={{ width: emptyAnimSize, height: emptyAnimSize }}
        webStyle={{ width: emptyAnimSize, height: emptyAnimSize }}
      />
      <Text
        className="text-center font-semibold text-gray-500 dark:text-gray-400"
        style={{
          fontSize: Math.max(15, Math.round(18 * tokens.fontScale)),
          lineHeight: Math.round(Math.max(15, Math.round(18 * tokens.fontScale)) * tokens.lineHeightScale),
        }}
      >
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
  const tokens = useModeTokens();
  const supplementHeaderText = `${t("home.addMeal.ADD_SUPPLEMENT_HEADER")} / ${t("Meals.SUPPLEMENTS")}`;

  return (
    <View style={{ flex: 1 }} className="bg-white dark:bg-black">
      <View
        style={{
          flex: 1,
          flexDirection: "column",
          gap: tokens.spacing.sm,
          padding: tokens.spacing.md,
        }}
      >
        <Text
          className="font-semibold text-gray-900 dark:text-gray-100"
          style={{
            fontSize: Math.max(17, Math.round(20 * tokens.fontScale)),
            lineHeight: Math.round(Math.max(17, Math.round(20 * tokens.fontScale)) * tokens.lineHeightScale),
          }}
        >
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
