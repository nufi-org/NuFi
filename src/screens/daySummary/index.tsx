import AnimatedFloatingButton from "@/src/components/AnimatedFloatingButton";
import ScreenView from "@/src/components/ScreenView";
import { getDateLocale } from "@/src/i18n/dateLocale";
import useMealMutations from "@/src/query/hooks/useMealMutations";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import { Food, MealTime } from "@/src/screens/home/types";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import { formatTimeForDisplay, parseValidDate } from "@/src/utils/consumedAt";
import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";
import {
  buildLiveMealSnapshot,
  formatLocalDateKey,
  inferServingBucket,
  isPureMicronutrientSupplement,
  isQuickExtraMealSlot,
  normalizeItemKey,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveMealSlotLabel,
  resolveVisibleMealSlots,
} from "@/src/utils/nutritionSystem";
import {
  incrementPostSaveMovesCount,
  recordCommittedMealRouting,
  useAddMealRoutingStore,
} from "@/src/screens/addMeal/mealRoutingStore";
import { useProportionalScale } from "@/src/utils/scaling";
import { FoodToInsert, LoggedMealItemRef } from "@/src/utils/services";
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import {
  EditableMealItem,
  EditMealItemModal,
} from "./components/EditMealItemModal";

type DaySummaryProps = {
  startDate: string;
  endDate: string;
};

type MealType = MealTime;

const parseLocalDateKey = (value?: string): Date => {
  if (value && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.slice(0, 10).split("-").map(Number);
    const candidate = new Date(y, m - 1, d);
    if (
      candidate.getFullYear() === y &&
      candidate.getMonth() === m - 1 &&
      candidate.getDate() === d
    ) {
      return candidate;
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const MealItem = ({
  meal,
  mealTime,
  onEdit,
  onRequestDelete,
}: {
  meal: Food;
  mealTime: MealTime;
  onEdit: (item: EditableMealItem) => void;
  onRequestDelete: (item: EditableMealItem) => void;
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { timeFormat } = useEntryTimestamp();
  const { responsiveSize } = useProportionalScale();
  const localized = resolveLocalizedMealFood(meal, {
    language: i18n.language,
    t,
  });

  const thumbSize = responsiveSize(56, { min: 48, max: 64 });
  const actionBtnSize = responsiveSize(34, { min: 32, max: 40 });
  const badgeText =
    localized.rightBadgeText ??
    `${localized.scaledCalories} ${t("General.CAL")}`;

  const scaledProtein = Math.round((meal.protein || 0) * localized.multiplier);
  const scaledCarbs = Math.round(
    (meal.carbohydrate || 0) * localized.multiplier,
  );
  const scaledFat = Math.round((meal.total_fat || 0) * localized.multiplier);

  const editablePayload: EditableMealItem = { ...meal, mealTime };
  const consumedDateObj = parseValidDate(meal.consumedAt ?? meal.loggedAt);
  const consumedTimeBadge = consumedDateObj
    ? formatTimeForDisplay(consumedDateObj, timeFormat, {
        am: t("consumedAt.am"),
        pm: t("consumedAt.pm"),
      })
    : null;

  return (
    <View className="mt-2.5 flex-row items-center gap-2 rounded-xl border border-gray-200/80 bg-white p-2.5 dark:border-gray-700/80 dark:bg-gray-900/60">
      <Pressable
        testID={`day-summary-item-${meal.id}`}
        accessibilityRole="button"
        accessibilityLabel={t("daySummary.editItemA11y", {
          name: localized.title,
        })}
        onPress={() => onEdit(editablePayload)}
        className="flex-1 flex-row items-center gap-2.5 active:opacity-85"
      >
        {localized.isSupplement ? (
          <View
            style={{ width: thumbSize, height: thumbSize }}
            className="items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60"
          >
            <Ionicons
              name="medkit-outline"
              size={24}
              color={isDark ? "#2DD4BF" : "#0F766E"}
            />
          </View>
        ) : meal.lowResImage ? (
          <Image
            source={{ uri: meal.lowResImage }}
            style={{
              width: thumbSize,
              height: thumbSize,
              borderWidth: 1,
              borderColor: "#00000020",
              borderRadius: 8,
            }}
          />
        ) : (
          <View
            style={{ width: thumbSize, height: thumbSize }}
            className="items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50"
          >
            <Ionicons
              name="restaurant-outline"
              size={22}
              color={isDark ? "#34D399" : "#059669"}
            />
          </View>
        )}

        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center justify-between gap-2">
            <Text
              numberOfLines={1}
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="flex-1 text-sm font-bold text-black dark:text-white"
            >
              {localized.title}
            </Text>
            <View className="flex-row items-center gap-1.5">
              <View className="rounded-md bg-emerald-50 px-1.5 py-0.5 dark:bg-emerald-950/60">
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                >
                  {t("daySummary.quantityBadge", {
                    multiplier: localized.multiplier,
                  })}
                </Text>
              </View>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-xs font-semibold text-gray-700 dark:text-gray-200"
              >
                {badgeText}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-2">
            <Text
              numberOfLines={1}
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="shrink text-[11px] font-medium text-gray-500 dark:text-gray-400"
            >
              {localized.category}
            </Text>
            {consumedTimeBadge ? (
              <View
                testID={`day-summary-item-time-${meal.id}`}
                accessibilityLabel={t("consumedAt.timeBadgeA11y", {
                  time: consumedTimeBadge,
                })}
                className="flex-row items-center gap-0.5"
              >
                <Ionicons
                  name="time-outline"
                  size={11}
                  color={isDark ? "#9CA3AF" : "#6B7280"}
                />
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="text-[11px] font-medium text-gray-500 dark:text-gray-400"
                >
                  {consumedTimeBadge}
                </Text>
              </View>
            ) : null}
          </View>

          <Text
            numberOfLines={1}
            style={{
              textAlign: isRTL ? "right" : "left",
              fontVariant: ["tabular-nums"],
            }}
            className="text-[11px] text-gray-600 dark:text-gray-300"
          >
            {localized.isSupplement
              ? localized.mainDescription
              : t("daySummary.macrosLine", {
                  protein: scaledProtein,
                  carbs: scaledCarbs,
                  fat: scaledFat,
                })}
          </Text>
        </View>
      </Pressable>

      <View className="flex-row items-center gap-1">
        <Pressable
          testID={`day-summary-edit-item-${meal.id}`}
          accessibilityRole="button"
          accessibilityLabel={t("daySummary.editItemA11y", {
            name: localized.title,
          })}
          onPress={() => onEdit(editablePayload)}
          style={{ width: actionBtnSize, height: actionBtnSize }}
          className="items-center justify-center rounded-lg bg-gray-100 active:opacity-75 dark:bg-gray-800"
        >
          <Ionicons
            name="create-outline"
            size={17}
            color={isDark ? "#34D399" : "#059669"}
          />
        </Pressable>
        <Pressable
          testID={`day-summary-delete-item-${meal.id}`}
          accessibilityRole="button"
          accessibilityLabel={t("daySummary.deleteItemA11y", {
            name: localized.title,
          })}
          onPress={() => onRequestDelete(editablePayload)}
          style={{ width: actionBtnSize, height: actionBtnSize }}
          className="items-center justify-center rounded-lg bg-red-50 active:opacity-75 dark:bg-red-950/50"
        >
          <Ionicons
            name="trash-outline"
            size={16}
            color={isDark ? "#F87171" : "#DC2626"}
          />
        </Pressable>
      </View>
    </View>
  );
};

const MealSection = ({
  type,
  meals,
  orderedMainSlots,
  consumedKcal,
  targetKcal,
  index,
  onAddMeal,
  onEditItem,
  onDeleteItem,
}: {
  type: MealType;
  meals: Food[];
  orderedMainSlots: MealTime[];
  consumedKcal: number;
  targetKcal: number;
  index: number;
  onAddMeal: (type: MealType) => void;
  onEditItem: (item: EditableMealItem) => void;
  onDeleteItem: (item: EditableMealItem) => void;
}) => {
  const { colorScheme } = useColorScheme();
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const isDark = colorScheme === "dark";
  const isSupplementSection = type === MealTime.Supplements;
  const isFlexibleExtra = isQuickExtraMealSlot(type);
  const consumedText = `${Math.round(consumedKcal)} `;
  const targetText = `/ ${Math.round(targetKcal)} ${t("General.CAL")}`;
  const flexibleText = t("Meals.EXTRA_LOGGED_CALORIES", {
    calories: Math.round(consumedKcal),
  });
  const addBtnSize = responsiveSize(36, { min: 34, max: 42 });
  const sectionTitle = resolveMealSlotLabel({
    mealTime: type,
    orderedMainSlots,
    t,
    variant: "full",
  });
  const shortLabel = resolveMealSlotLabel({
    mealTime: type,
    orderedMainSlots,
    t,
    variant: "short",
  });

  return (
    <Animated.View
      className="p-0"
      entering={FadeIn.duration(180).delay(Math.min(index, 4) * 45)}
    >
      <View className="flex flex-col rounded-xl border border-gray-200/70 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-800">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1">
            <Text className="text-lg font-bold text-green-700 dark:text-lime-400">
              {sectionTitle}
            </Text>

            <View className="mt-1 flex-row items-center gap-2">
              <Ionicons
                name={isSupplementSection ? "medkit-outline" : "flame"}
                size={16}
                color={isDark ? "#E5E7EB" : "#111827"}
              />
              {isSupplementSection ? (
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                  {t("Meals.SUPPLEMENTS_COUNT", { count: meals.length })}
                </Text>
              ) : isFlexibleExtra && targetKcal <= 0 ? (
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="text-sm font-semibold text-gray-900 dark:text-white"
                >
                  {flexibleText}
                </Text>
              ) : (
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="text-base font-semibold text-gray-900 dark:text-white"
                >
                  {consumedText}
                  <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    {targetText}
                  </Text>
                </Text>
              )}
            </View>
          </View>

          <Pressable
            testID={`day-summary-add-${type}`}
            accessibilityRole="button"
            accessibilityLabel={t("daySummary.addSectionItem", {
              meal: shortLabel,
            })}
            onPress={() => onAddMeal(type)}
            style={{ width: addBtnSize, height: addBtnSize }}
            className="items-center justify-center rounded-xl bg-emerald-600 active:opacity-85 dark:bg-emerald-500"
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        {meals.length === 0 ? (
          <Text className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {t("daySummary.emptySection")}
          </Text>
        ) : (
          meals.map((meal, mealIdx) => (
            <MealItem
              key={
                meal.storedMealId
                  ? `${meal.storedMealId}-${meal.storedFoodIndex ?? mealIdx}`
                  : `${meal.id}-${mealIdx}`
              }
              meal={meal}
              mealTime={type}
              onEdit={onEditItem}
              onRequestDelete={onDeleteItem}
            />
          ))
        )}
      </View>
    </Animated.View>
  );
};

const DaySummary = ({ startDate, endDate }: DaySummaryProps) => {
  const { t, i18n } = useTranslation();
  const effectiveStartDate =
    startDate && /^\d{4}-\d{2}-\d{2}/.test(startDate)
      ? startDate.slice(0, 10)
      : format(new Date(), "yyyy-MM-dd");
  const effectiveEndDate =
    endDate && /^\d{4}-\d{2}-\d{2}/.test(endDate)
      ? endDate.slice(0, 10)
      : effectiveStartDate;

  const formattedDate = format(parseLocalDateKey(effectiveStartDate), "PPP", {
    locale: getDateLocale(i18n.language),
  });

  const { meals } = useMeals({
    startDate: effectiveStartDate,
    endDate: effectiveEndDate,
  });
  const { water } = useWater({ date: effectiveStartDate });
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs whenever state or meal/water signal revision changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );
  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    effectiveStartDate,
  );
  const visibleSlots = resolveVisibleMealSlots({
    mealsPerDay: nutritionState.profile.mealsPerDay,
    mainMealOrder: nutritionState.profile.mainMealOrder,
    takesSupplements: nutritionState.profile.takesSupplements,
    doesExercise: nutritionState.profile.doesExercise,
    showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
    loggedMealsByType: meals,
    keepLoggedSupplements: true,
  });
  const routingStore = useAddMealRoutingStore();
  const todayDateKey = formatLocalDateKey(new Date());
  const liveSlots = normalizeLiveSlots([
    ...visibleSlots.configuredMainSlots,
    MealTime.Snack,
    ...(visibleSlots.showWorkoutButtons ||
    (meals?.[MealTime.PreWorkout]?.length ?? 0) > 0
      ? [MealTime.PreWorkout]
      : []),
    ...(visibleSlots.showWorkoutButtons ||
    (meals?.[MealTime.PostWorkout]?.length ?? 0) > 0
      ? [MealTime.PostWorkout]
      : []),
    ...(visibleSlots.showDrinkButton ||
    (meals?.[MealTime.Drink]?.length ?? 0) > 0
      ? [MealTime.Drink]
      : []),
  ]);
  const liveSnapshot = buildLiveMealSnapshot({
    date: effectiveStartDate,
    todayDate: todayDateKey,
    dailyGoalKcal: activeTargets.targetCalories,
    liveSlots,
    mealsBySlot: meals,
    preferences: routingStore.prefs,
    waterMl: water?.daily_total ?? appSignals.todayWaterMl,
    waterTargetMl: activeTargets.hydrationTargetMl,
    dailyLogs: appSignals.dailyLogs,
    isDraft: false,
  });
  const budgetBySlot = new Map(
    liveSnapshot.slotBudgets.map((b) => [b.slotId, b]),
  );
  const calculated = calculateTotalCalories(meals as Record<string, Food[]>);
  const daySummarySections: MealTime[] = [
    ...visibleSlots.mainSlots,
    MealTime.Snack,
    ...(visibleSlots.showWorkoutButtons ||
    (meals?.[MealTime.PreWorkout]?.length ?? 0) > 0
      ? [MealTime.PreWorkout]
      : []),
    ...(visibleSlots.showWorkoutButtons ||
    (meals?.[MealTime.PostWorkout]?.length ?? 0) > 0
      ? [MealTime.PostWorkout]
      : []),
    ...(visibleSlots.showDrinkButton ||
    (meals?.[MealTime.Drink]?.length ?? 0) > 0
      ? [MealTime.Drink]
      : []),
    ...((meals?.[MealTime.QuickMeal]?.length ?? 0) > 0
      ? [MealTime.QuickMeal]
      : []),
    ...(visibleSlots.showSupplements ? [MealTime.Supplements] : []),
  ];
  const primaryAddMealSlot =
    visibleSlots.configuredMainSlots[0] ?? MealTime.Breakfast;

  const {
    updateQuantity,
    moveMealType,
    updateConsumedAt,
    replaceFood,
    deleteMealItem,
    isPending,
  } = useMealMutations();

  const [selectedItem, setSelectedItem] = useState<EditableMealItem | null>(
    null,
  );
  const [modalConfirmDelete, setModalConfirmDelete] = useState(false);

  const handleOpenAddMeal = (mealTime: MealType) => {
    router.push({
      pathname: "/addMeal",
      params: {
        mealTime,
        startDate: effectiveStartDate,
        endDate: effectiveEndDate,
      },
    });
  };

  const buildItemRef = (item: EditableMealItem): LoggedMealItemRef => ({
    storedMealId: item.storedMealId,
    storedFoodIndex: item.storedFoodIndex,
    foodId: item.id,
    day: item.loggedDay ?? effectiveStartDate,
    mealTime: item.mealTime,
  });

  const closeModal = () => {
    setSelectedItem(null);
    setModalConfirmDelete(false);
  };

  const handleSaveEdit = async ({
    multiplier,
    mealTime,
    consumedAt,
  }: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }) => {
    if (!selectedItem) return;
    let ref = buildItemRef(selectedItem);
    const currentMultiplier =
      typeof selectedItem.multiplier === "number" &&
      selectedItem.multiplier > 0
        ? selectedItem.multiplier
        : 1;

    if (Math.abs(multiplier - currentMultiplier) > 0.001) {
      await updateQuantity({ ref, multiplier });
    }
    const prevTsRaw = selectedItem.consumedAt ?? selectedItem.loggedAt;
    const prevMs = prevTsRaw ? Date.parse(prevTsRaw) : NaN;
    if (!Number.isFinite(prevMs) || Math.abs(consumedAt.getTime() - prevMs) > 30_000) {
      const updated = await updateConsumedAt({
        ref,
        consumedAt,
      });
      if (updated?.targetMealId && updated.targetMealId !== ref.storedMealId) {
        ref = {
          ...ref,
          storedMealId: updated.targetMealId,
          storedFoodIndex: 0,
        };
      }
      if (updated?.nextDay) {
        ref = { ...ref, day: updated.nextDay };
      }
    }
    if (mealTime !== selectedItem.mealTime) {
      await moveMealType({ ref, targetMealTime: mealTime });
      const key = normalizeItemKey(selectedItem);
      if (key) {
        recordCommittedMealRouting({
          itemKey: key,
          slotId: mealTime,
          timestampMs: consumedAt.getTime(),
          servingBucket: inferServingBucket(multiplier, selectedItem.energy),
          isPostSaveEdit: true,
        });
      }
      incrementPostSaveMovesCount();
    }
    closeModal();
  };

  const handleReplaceItem = async ({
    replacementFood,
    targetMealTime,
  }: {
    replacementFood: FoodToInsert;
    targetMealTime: MealTime;
  }) => {
    if (!selectedItem) return;
    const ref = buildItemRef(selectedItem);
    await replaceFood({ ref, replacementFood, targetMealTime });
    closeModal();
  };

  const handleDeleteItem = async () => {
    if (!selectedItem) return;
    const ref = buildItemRef(selectedItem);
    await deleteMealItem({ ref });
    closeModal();
  };

  return (
    <View className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View className="gap-3 p-4 pb-24">
          <View
            testID="day-summary-header-bar"
            className="flex-row items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/40"
          >
            <View className="flex-1 gap-0.5">
              <Text className="text-base font-bold text-emerald-950 dark:text-emerald-100">
                {t("daySummary.dayMealsHeader", { date: formattedDate })}
              </Text>
              <Text className="text-xs text-emerald-800/90 dark:text-emerald-200/80">
                {t("daySummary.editModeSubtitle")}
              </Text>
              {liveSnapshot.historicalSnapshotUsed ||
              liveSnapshot.offDayMode ||
              liveSnapshot.beverageCalories > 0 ? (
                <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                  {liveSnapshot.historicalSnapshotUsed ? (
                    <View className="rounded-full bg-slate-200 px-2 py-0.5 dark:bg-zinc-700">
                      <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-200">
                        {t("daySummary.historicalBadge")}
                      </Text>
                    </View>
                  ) : null}
                  {liveSnapshot.offDayMode ? (
                    <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950/60">
                      <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                        {t("daySummary.offDayBadge")}
                      </Text>
                    </View>
                  ) : null}
                  {liveSnapshot.beverageCalories > 0 ? (
                    <View className="rounded-full bg-sky-100 px-2 py-0.5 dark:bg-sky-950/60">
                      <Text className="text-[10px] font-semibold text-sky-800 dark:text-sky-200">
                        {t("daySummary.beverageShareLine", {
                          kcal: liveSnapshot.beverageCalories,
                          pct: liveSnapshot.beverageCalorieSharePct,
                        })}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
            <Pressable
              testID="day-summary-add-meal-btn"
              accessibilityRole="button"
              accessibilityLabel={t("daySummary.addMealToDay")}
              onPress={() => handleOpenAddMeal(primaryAddMealSlot)}
              className="flex-row items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 active:opacity-85 dark:bg-emerald-500"
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text className="text-xs font-bold text-white">
                {t("daySummary.addMealToDay")}
              </Text>
            </Pressable>
          </View>

          {daySummarySections.map((type, index) => {
            const slotItems = meals?.[type] ?? [];
            const slotEnergy =
              type === MealTime.Supplements
                ? 0
                : (calculated as Record<string, { energy: number }>)[type]
                    ?.energy ??
                  slotItems.reduce((sum, item) => {
                    if (isPureMicronutrientSupplement(item)) return sum;
                    const mult =
                      typeof item.multiplier === "number" && item.multiplier > 0
                        ? item.multiplier
                        : 1;
                    return sum + (Number(item.energy) || 0) * mult;
                  }, 0);
            const slotTarget =
              type === MealTime.Supplements
                ? 0
                : (budgetBySlot.get(type)?.target ?? 0);
            return (
              <MealSection
                key={type}
                type={type}
                meals={slotItems}
                orderedMainSlots={visibleSlots.mainSlots}
                consumedKcal={slotEnergy}
                targetKcal={slotTarget}
                index={index}
                onAddMeal={handleOpenAddMeal}
                onEditItem={(item) => {
                  setModalConfirmDelete(false);
                  setSelectedItem(item);
                }}
                onDeleteItem={(item) => {
                  setModalConfirmDelete(true);
                  setSelectedItem(item);
                }}
              />
            );
          })}
        </View>
      </ScreenView>

      <AnimatedFloatingButton
        onButtonPress={() => {
          router.push(
            `/aiRecommendation?startDate=${effectiveStartDate}&endDate=${effectiveEndDate}`,
          );
        }}
      />

      <EditMealItemModal
        visible={Boolean(selectedItem)}
        item={selectedItem}
        dateLabel={formattedDate}
        isPending={isPending}
        initialConfirmDelete={modalConfirmDelete}
        onClose={closeModal}
        onSave={handleSaveEdit}
        onReplace={handleReplaceItem}
        onDelete={handleDeleteItem}
      />
    </View>
  );
};

export default DaySummary;
