import { translateText } from "@/src/i18n";
import useMe from "@/src/query/hooks/useMe";
import useMealMutations from "@/src/query/hooks/useMealMutations";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import {
  absorbDeltaFromSlot,
  incrementPostSaveMovesCount,
  recordCommittedMealRouting,
  resetCalorieDistribution,
  setSlotTargetOverride,
  toggleLockSlot,
  toggleOffDayMode,
  useAddMealRoutingStore,
} from "@/src/screens/addMeal/mealRoutingStore";
import { EditMealItemModal, type EditableMealItem } from "@/src/screens/daySummary/components/EditMealItemModal";
import { Food, MealTime } from "@/src/screens/home/types";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";
import {
  buildLiveMealSnapshot,
  clearLiveMealSnapshotCache,
  formatLocalDateKey,
  inferServingBucket,
  isQuickExtraMealSlot,
  normalizeItemKey,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveMealSlotLabel,
  resolveVisibleMealSlots,
  type TranslateFn,
} from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FoodToInsert, LoggedMealItemRef } from "@/src/utils/services";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, {
  LightSpeedInLeft,
  LightSpeedInRight,
} from "react-native-reanimated";
import IconButton from "../IconButton";
import { FocusHighlight } from "../FocusHighlight";
import { MealSectionProps, MealsProps } from "./types";

const MAX_RECORDS_TO_SHOW = 3;

const resolveDisplaySlotTitle = (
  mealType: MealTime,
  slotLabelOverride: string | undefined,
  orderedMainSlots: readonly MealTime[],
  t: TranslateFn,
): string => {
  if (slotLabelOverride && slotLabelOverride.trim()) {
    return slotLabelOverride.trim();
  }
  const known = resolveMealSlotLabel({
    mealTime: mealType,
    orderedMainSlots,
    t,
    variant: "full",
  });
  return known || String(mealType);
};

// Header component for each meal section showing title, live target/consumed/delta, lock, inline rebalance, and add button
const MealHeader = ({
  title,
  calories,
  targetCalories = 0,
  deltaCalories = 0,
  isLocked = false,
  isPastDay = false,
  mealTime,
  startDate,
  endDate,
  isSupplementCategory,
  isFlexibleExtra = false,
  itemCount = 0,
  isEditorOpen = false,
  onToggleLock,
  onToggleEditor,
  onApplyTarget,
  onAbsorbDelta,
}: MealsProps) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";

  const roundedCalories = Math.round(calories);
  const roundedTarget = Math.round(targetCalories);
  const roundedDelta = Math.round(deltaCalories);

  const [targetDraft, setTargetDraft] = useState<string | null>(null);
  const targetInput = isEditorOpen
    ? (targetDraft ?? String(Math.max(0, roundedTarget)))
    : String(Math.max(0, roundedTarget));

  const handleAddMeal = () => {
    router.push({
      pathname: `/addMeal`,
      params: { mealTime, startDate, endDate },
    });
  };

  const headerBadgeText = isSupplementCategory
    ? t("Meals.SUPPLEMENTS_COUNT", { count: itemCount })
    : roundedTarget > 0
      ? t("Meals.SLOT_BUDGET_PROGRESS", {
          consumed: roundedCalories,
          target: roundedTarget,
        })
      : isFlexibleExtra
        ? t("Meals.EXTRA_LOGGED_CALORIES", { calories: roundedCalories })
        : `${roundedCalories} ${t("General.CAL")}`;

  const deltaText = isSupplementCategory
    ? null
    : roundedDelta > 0
      ? t("Meals.SLOT_DELTA_POS", { delta: roundedDelta })
      : roundedDelta < 0
        ? t("Meals.SLOT_DELTA_NEG", { delta: roundedDelta })
        : t("MealsLive.SLOT_DELTA_ZERO");

  const parsedTarget = Number(targetInput.replace(/[^\d.]/g, ""));
  const canApplyTarget =
    Number.isFinite(parsedTarget) && parsedTarget >= 0 && parsedTarget <= 20000;

  return (
    <View>
      <View
        testID={`meal-section-header-${mealTime}`}
        className="flex-row items-center justify-between gap-2 rounded-lg bg-gray-100 px-2 py-1.5 dark:bg-gray-700"
      >
        <View className="min-w-0 flex-1">
          <Text
            style={{ textAlign: isRTL ? "right" : "left" }}
            className="text-base font-semibold text-gray-900 dark:text-gray-100"
          >
            {title}
          </Text>
          <View className="mt-0.5 flex-row flex-wrap items-center gap-1.5">
            <Text
              testID={`meal-slot-progress-${mealTime}`}
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-xs font-medium text-gray-500 dark:text-gray-300"
            >
              {headerBadgeText}
            </Text>
            {deltaText ? (
              <Text
                testID={`meal-slot-delta-${mealTime}`}
                style={{ fontVariant: ["tabular-nums"] }}
                className={`text-[11px] font-bold ${
                  roundedDelta > 0
                    ? "text-amber-700 dark:text-amber-300"
                    : roundedDelta < 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-slate-500 dark:text-slate-300"
                }`}
              >
                {translateText("· ")}
                {deltaText}
              </Text>
            ) : null}
            {isLocked ? (
              <View
                testID={`meal-slot-locked-${mealTime}`}
                className="rounded-md bg-emerald-100 px-1.5 py-0.5 dark:bg-emerald-950/70"
              >
                <Text className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                  {t("Meals.SLOT_LOCKED_SHORT")}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View className="flex-row items-center gap-1">
          {!isSupplementCategory && !isPastDay && onToggleLock ? (
            <Pressable
              testID={`meal-lock-btn-${mealTime}`}
              accessibilityRole="button"
              accessibilityLabel={
                isLocked
                  ? t("MealsLive.UNLOCK_SLOT_A11Y", { slot: title })
                  : t("MealsLive.LOCK_SLOT_A11Y", { slot: title })
              }
              onPress={() => onToggleLock(mealTime)}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              style={{ minWidth: 38, minHeight: 38 }}
              className={`items-center justify-center rounded-lg px-2 ${
                isLocked
                  ? "bg-emerald-100 dark:bg-emerald-950/70"
                  : "bg-gray-200/70 dark:bg-gray-600/60"
              }`}
            >
              <Ionicons
                name={isLocked ? "lock-closed" : "lock-open-outline"}
                size={15}
                color={
                  isLocked
                    ? isDark
                      ? "#6EE7B7"
                      : "#047857"
                    : isDark
                      ? "#D1D5DB"
                      : "#4B5563"
                }
              />
            </Pressable>
          ) : null}

          {!isSupplementCategory && !isPastDay && onToggleEditor ? (
            <Pressable
              testID={`meal-rebalance-btn-${mealTime}`}
              accessibilityRole="button"
              accessibilityLabel={t("MealsLive.EDIT_TARGET_A11Y", {
                slot: title,
              })}
              onPress={() => {
                setTargetDraft(null);
                onToggleEditor(mealTime);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              style={{ minWidth: 38, minHeight: 38 }}
              className={`items-center justify-center rounded-lg px-2 ${
                isEditorOpen
                  ? "bg-sky-100 dark:bg-sky-950/70"
                  : "bg-gray-200/70 dark:bg-gray-600/60"
              }`}
            >
              <Ionicons
                name="options-outline"
                size={15}
                color={
                  isEditorOpen
                    ? isDark
                      ? "#7DD3FC"
                      : "#0369A1"
                    : isDark
                      ? "#D1D5DB"
                      : "#4B5563"
                }
              />
            </Pressable>
          ) : null}

          <IconButton
            testID={`meal-add-btn-${mealTime}`}
            icon={
              <Ionicons
                name="add"
                size={18}
                color={isDark ? "white" : "black"}
              />
            }
            onPress={handleAddMeal}
          />
        </View>
      </View>

      {isEditorOpen && !isSupplementCategory && !isPastDay ? (
        <View
          testID={`meal-slot-editor-${mealTime}`}
          className="mt-1 flex-row flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-2 dark:border-sky-800/60 dark:bg-sky-950/30"
        >
          <Text className="text-[11px] font-semibold text-sky-900 dark:text-sky-200">
            {t("MealsLive.TARGET_INPUT_LABEL")}
          </Text>
          <TextInput
            testID={`meal-target-input-${mealTime}`}
            value={targetInput}
            onChangeText={setTargetDraft}
            keyboardType="numeric"
            accessibilityLabel={t("MealsLive.TARGET_INPUT_LABEL")}
            style={{ fontVariant: ["tabular-nums"], minWidth: 72 }}
            className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-center text-xs font-bold text-gray-900 dark:border-sky-700 dark:bg-gray-900 dark:text-white"
          />
          <Pressable
            testID={`meal-target-apply-${mealTime}`}
            accessibilityRole="button"
            disabled={!canApplyTarget}
            onPress={() => {
              if (canApplyTarget && onApplyTarget) {
                setTargetDraft(null);
                onApplyTarget(mealTime, Math.round(parsedTarget));
              }
            }}
            className={`rounded-lg px-2.5 py-1.5 ${
              canApplyTarget
                ? "bg-sky-600 active:opacity-85"
                : "bg-sky-600/40"
            }`}
          >
            <Text className="text-[11px] font-bold text-white">
              {t("MealsLive.APPLY_TARGET")}
            </Text>
          </Pressable>

          {roundedDelta !== 0 && onAbsorbDelta ? (
            <Pressable
              testID={`meal-absorb-btn-${mealTime}`}
              accessibilityRole="button"
              onPress={() => onAbsorbDelta(mealTime, roundedDelta)}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 active:opacity-85 dark:border-amber-700/70 dark:bg-amber-950/40"
            >
              <Text className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                {t("MealsLive.ABSORB_DELTA", {
                  delta: roundedDelta > 0 ? `+${roundedDelta}` : roundedDelta,
                })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

// Individual meal item showing food or supplement details
type MealItemProps = {
  itemId: string;
  title: string;
  calories: number;
  image: string;
  description: string;
  rightBadgeText?: string;
  isSupplementItem?: boolean;
  onPress: () => void;
};

const MealItem = ({
  itemId,
  title,
  calories,
  image,
  description,
  rightBadgeText,
  isSupplementItem,
  onPress,
}: MealItemProps) => {
  const MemorizedImage = useMemo(() => Image, []);
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const mealImageSize = responsiveSize(60, { min: 52, max: 72 });
  const suppIconBoxSize = responsiveSize(44, { min: 38, max: 52 });

  const trailingText = rightBadgeText ?? `${calories} ${t("General.CAL")}`;

  return (
    <Animated.View entering={isRTL ? LightSpeedInRight : LightSpeedInLeft}>
      <Pressable
        testID={`meal-item-${itemId}`}
        accessibilityRole="button"
        accessibilityLabel={t("MealsLive.EDIT_ITEM_A11Y", { name: title })}
        onPress={onPress}
        className="flex-row items-center justify-between px-4 py-3 active:opacity-80"
      >
        <View className="flex-1 flex-row items-center">
          {isSupplementItem ? (
            <View
              style={{
                width: suppIconBoxSize,
                height: suppIconBoxSize,
                marginEnd: 10,
              }}
              className="items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60"
            >
              <Ionicons
                name="medkit-outline"
                size={20}
                color={colorScheme === "dark" ? "#2DD4BF" : "#0F766E"}
              />
            </View>
          ) : image ? (
            <MemorizedImage
              source={{ uri: image }}
              style={{
                width: mealImageSize,
                height: mealImageSize,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: "#00000030",
                marginEnd: 8,
              }}
            />
          ) : null}
          <View className="flex-1">
            <Text
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="text-md w-3/4 font-semibold text-gray-900 dark:text-gray-100"
              numberOfLines={1}
            >
              {title}
            </Text>
            <Text
              style={{ textAlign: isRTL ? "right" : "left" }}
              className="text-md text-gray-400 dark:text-gray-300"
              numberOfLines={1}
            >
              {description}
            </Text>
          </View>
        </View>
        <Text className="text-xs font-semibold tabular-nums text-gray-500 dark:text-gray-300">
          {trailingText}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

// Shown when no meals are recorded
const NoRecords = () => {
  const { t } = useTranslation();
  return (
    <View className="flex flex-col justify-center px-4 py-3">
      <Text className="text-md text-gray-900 dark:text-gray-100">
        {t("Meals.NO_RECORDS")}
      </Text>
    </View>
  );
};

// Shows count of additional records beyond display limit (navigates to full Day Summary)
const MoreRecords = ({
  count,
  onPress,
}: {
  count: number;
  onPress: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="mb-2 flex flex-col justify-center rounded-lg bg-gray-100 px-4 py-3 opacity-60 active:opacity-80 dark:bg-gray-700"
    >
      <Text className="text-md text-gray-900 dark:text-gray-100">
        {t("Meals.MORE_RECORDS", { count })}
      </Text>
    </Pressable>
  );
};

// Section component for each meal slot driven by LiveMealSnapshot
const MealSection = ({
  mealType,
  slotLabelOverride,
  orderedMainSlots,
  meals,
  consumedFromSnapshot,
  energyNeed,
  deltaCalories = 0,
  isLocked = false,
  isPastDay = false,
  isEditorOpen = false,
  onToggleLock,
  onToggleEditor,
  onApplyTarget,
  onAbsorbDelta,
  onEditItem,
  startDate,
  endDate,
}: MealSectionProps & {
  orderedMainSlots: readonly MealTime[];
}) => {
  const { t, i18n } = useTranslation();
  const isSupplementSection = mealType === MealTime.Supplements;
  const isFlexibleExtra = isQuickExtraMealSlot(mealType);

  const sectionTitle = resolveDisplaySlotTitle(
    mealType,
    slotLabelOverride,
    orderedMainSlots,
    t,
  );
  const mealData = meals[mealType] || [];
  const loggedCaloriesSum =
    typeof consumedFromSnapshot === "number" && !isSupplementSection
      ? consumedFromSnapshot
      : mealData.reduce((sum, item) => {
          const mult =
            typeof item.multiplier === "number" && item.multiplier > 0
              ? item.multiplier
              : 1;
          return sum + (Number(item.energy) || 0) * mult;
        }, 0);
  const sortedMeals = (
    isSupplementSection
      ? [...mealData]
      : [...mealData].sort((a, b) => b.energy - a.energy)
  ).slice(0, MAX_RECORDS_TO_SHOW);

  const handleOpenDaySummary = () => {
    router.push(`/daySummary?startDate=${startDate}&endDate=${endDate}`);
  };

  return (
    <View testID={`meal-section-${mealType}`} className="mb-1">
      <MealHeader
        title={sectionTitle}
        calories={loggedCaloriesSum}
        targetCalories={isSupplementSection ? 0 : energyNeed}
        deltaCalories={isSupplementSection ? 0 : deltaCalories}
        isLocked={isLocked}
        isPastDay={isPastDay}
        mealTime={mealType}
        startDate={startDate}
        endDate={endDate}
        isSupplementCategory={isSupplementSection}
        isFlexibleExtra={isFlexibleExtra}
        itemCount={mealData.length}
        isEditorOpen={isEditorOpen}
        onToggleLock={onToggleLock}
        onToggleEditor={onToggleEditor}
        onApplyTarget={onApplyTarget}
        onAbsorbDelta={onAbsorbDelta}
      />

      {mealData.length === 0 ? (
        <NoRecords />
      ) : (
        sortedMeals.map((meal, idx) => {
          const localized = resolveLocalizedMealFood(meal, {
            language: i18n.language,
            t,
          });
          const isSuppItem = isSupplementSection || localized.isSupplement;
          const itemKey = meal.storedMealId
            ? `${meal.storedMealId}-${meal.storedFoodIndex ?? idx}`
            : `${meal.id}-${idx}`;

          return (
            <MealItem
              key={itemKey}
              itemId={meal.id}
              title={localized.title}
              calories={localized.scaledCalories}
              image={meal.lowResImage}
              description={localized.mealsListDescription}
              rightBadgeText={localized.rightBadgeText}
              isSupplementItem={isSuppItem}
              onPress={() => {
                if (onEditItem) {
                  onEditItem(meal, mealType);
                } else {
                  handleOpenDaySummary();
                }
              }}
            />
          );
        })
      )}

      {mealData.length > MAX_RECORDS_TO_SHOW && (
        <MoreRecords
          count={mealData.length - MAX_RECORDS_TO_SHOW}
          onPress={handleOpenDaySummary}
        />
      )}
    </View>
  );
};

// Main Meals component wired directly to LiveMealSnapshot
const Meals = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const todayDateKey = formatLocalDateKey(new Date());
  const effectiveDate =
    startDate && /^\d{4}-\d{2}-\d{2}/.test(startDate)
      ? startDate.slice(0, 10)
      : todayDateKey;

  const { meals } = useMeals({ startDate, endDate });
  const { water } = useWater({ date: effectiveDate });
  const { me } = useMe();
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

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(nutritionState, nutritionPlan, effectiveDate),
    [nutritionState, nutritionPlan, effectiveDate],
  );

  const totalCalories =
    activeTargets.targetCalories > 0
      ? activeTargets.targetCalories
      : me?.nutritionalNeed?.calories || 0;

  const visibleSlots = useMemo(
    () =>
      resolveVisibleMealSlots({
        mealsPerDay: nutritionState.profile.mealsPerDay,
        mainMealOrder: nutritionState.profile.mainMealOrder,
        takesSupplements: nutritionState.profile.takesSupplements,
        doesExercise: nutritionState.profile.doesExercise,
        showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
        loggedMealsByType: meals,
        keepLoggedSupplements: true,
      }),
    [
      meals,
      nutritionState.profile.doesExercise,
      nutritionState.profile.mainMealOrder,
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.showWorkoutMeals,
      nutritionState.profile.takesSupplements,
    ],
  );

  const routingStore = useAddMealRoutingStore();

  const liveSlots = useMemo(() => {
    const extraLoggedKeys = Object.entries(meals ?? {})
      .filter(
        ([slotId, list]) =>
          slotId !== MealTime.Supplements &&
          Array.isArray(list) &&
          list.length > 0,
      )
      .map(([slotId]) => slotId);

    const workoutSlots: string[] = [];
    if (
      visibleSlots.showWorkoutButtons ||
      (meals?.[MealTime.PreWorkout]?.length ?? 0) > 0
    ) {
      workoutSlots.push(MealTime.PreWorkout);
    }
    if (
      visibleSlots.showWorkoutButtons ||
      (meals?.[MealTime.PostWorkout]?.length ?? 0) > 0
    ) {
      workoutSlots.push(MealTime.PostWorkout);
    }

    return normalizeLiveSlots([
      ...visibleSlots.mainSlots,
      MealTime.Snack,
      ...workoutSlots,
      ...(visibleSlots.showDrinkButton ? [MealTime.Drink] : []),
      ...((meals?.[MealTime.QuickMeal]?.length ?? 0) > 0
        ? [MealTime.QuickMeal]
        : []),
      ...extraLoggedKeys,
    ]);
  }, [
    meals,
    visibleSlots.mainSlots,
    visibleSlots.showDrinkButton,
    visibleSlots.showWorkoutButtons,
  ]);

  const liveSnapshot = useMemo(
    () =>
      buildLiveMealSnapshot({
        date: effectiveDate,
        todayDate: todayDateKey,
        dailyGoalKcal: totalCalories,
        liveSlots,
        mealsBySlot: meals,
        preferences: routingStore.prefs,
        waterMl: water?.daily_total ?? appSignals.todayWaterMl,
        waterTargetMl: activeTargets.hydrationTargetMl,
        dailyLogs: appSignals.dailyLogs,
        isDraft: false,
      }),
    [
      activeTargets.hydrationTargetMl,
      appSignals.dailyLogs,
      appSignals.todayWaterMl,
      effectiveDate,
      liveSlots,
      meals,
      routingStore.prefs,
      todayDateKey,
      totalCalories,
      water?.daily_total,
    ],
  );

  const [openEditorSlotId, setOpenEditorSlotId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<EditableMealItem | null>(
    null,
  );

  const {
    updateQuantity,
    moveMealType,
    updateConsumedAt,
    replaceFood,
    deleteMealItem,
    isPending,
  } = useMealMutations();

  const handleOpenQuickSlot = (mealTime: MealTime) => {
    router.push({
      pathname: `/addMeal`,
      params: { mealTime, startDate, endDate },
    });
  };

  const handleToggleEditor = (slotId: string) => {
    setOpenEditorSlotId((prev) => (prev === slotId ? null : slotId));
  };

  const handleApplySlotTarget = (slotId: string, nextTarget: number) => {
    setSlotTargetOverride(slotId, nextTarget);
    setOpenEditorSlotId(null);
  };

  const handleAbsorbSlotDelta = (slotId: string, deltaKcal: number) => {
    const currentTargets: Record<string, number> = {};
    liveSnapshot.slotBudgets.forEach((b) => {
      currentTargets[b.slotId] = b.target;
    });
    absorbDeltaFromSlot({
      sourceSlotId: slotId,
      deltaKcal,
      dailyGoalKcal: liveSnapshot.referenceGoalKcal,
      slots: liveSnapshot.orderedSlots,
      currentTargets,
    });
    setOpenEditorSlotId(null);
  };

  const buildItemRef = (item: EditableMealItem): LoggedMealItemRef => ({
    storedMealId: item.storedMealId,
    storedFoodIndex: item.storedFoodIndex,
    foodId: item.id,
    day: item.loggedDay ?? effectiveDate,
    mealTime: item.mealTime,
  });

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
    if (
      !Number.isFinite(prevMs) ||
      Math.abs(consumedAt.getTime() - prevMs) > 30_000
    ) {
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
    clearLiveMealSnapshotCache();
    setSelectedItem(null);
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
    clearLiveMealSnapshotCache();
    setSelectedItem(null);
  };

  const handleDeleteItem = async () => {
    if (!selectedItem) return;
    const ref = buildItemRef(selectedItem);
    await deleteMealItem({ ref });
    clearLiveMealSnapshotCache();
    setSelectedItem(null);
  };

  const hasCustomSplit =
    Object.keys(routingStore.prefs.slotTargetOverrides).length > 0 ||
    routingStore.prefs.lockedSlots.length > 0;

  const budgetBySlot = useMemo(
    () => new Map(liveSnapshot.slotBudgets.map((b) => [b.slotId, b])),
    [liveSnapshot.slotBudgets],
  );

  const visibleSectionBudgets = useMemo(
    () =>
      liveSnapshot.slotBudgets.filter(
        (b) =>
          b.role === "main" ||
          b.role === "custom" ||
          b.itemCount > 0 ||
          openEditorSlotId === b.slotId,
      ),
    [liveSnapshot.slotBudgets, openEditorSlotId],
  );

  const quickExtraConfigs = useMemo(() => {
    const items: {
      slotId: MealTime;
      label: string;
      icon: "cafe-outline" | "barbell-outline" | "fitness-outline" | "water-outline";
      containerClass: string;
      iconColor: string;
      titleClass: string;
      metaClass: string;
    }[] = [
      {
        slotId: MealTime.Snack,
        label: t("Meals.ADD_SNACK"),
        icon: "cafe-outline",
        containerClass:
          "border-amber-200 bg-amber-50/90 dark:border-amber-800/60 dark:bg-amber-950/40",
        iconColor: isDark ? "#FCD34D" : "#B45309",
        titleClass: "text-amber-900 dark:text-amber-200",
        metaClass: "text-amber-800/80 dark:text-amber-200/80",
      },
    ];

    if (visibleSlots.showWorkoutButtons) {
      items.push(
        {
          slotId: MealTime.PreWorkout,
          label: t("Meals.ADD_PRE_WORKOUT"),
          icon: "barbell-outline",
          containerClass:
            "border-emerald-200 bg-emerald-50/90 dark:border-emerald-800/60 dark:bg-emerald-950/40",
          iconColor: isDark ? "#6EE7B7" : "#047857",
          titleClass: "text-emerald-900 dark:text-emerald-200",
          metaClass: "text-emerald-800/80 dark:text-emerald-200/80",
        },
        {
          slotId: MealTime.PostWorkout,
          label: t("Meals.ADD_POST_WORKOUT"),
          icon: "fitness-outline",
          containerClass:
            "border-teal-200 bg-teal-50/90 dark:border-teal-800/60 dark:bg-teal-950/40",
          iconColor: isDark ? "#5EEAD4" : "#0F766E",
          titleClass: "text-teal-900 dark:text-teal-200",
          metaClass: "text-teal-800/80 dark:text-teal-200/80",
        },
      );
    }

    if (visibleSlots.showDrinkButton) {
      items.push({
        slotId: MealTime.Drink,
        label: t("Meals.ADD_DRINK"),
        icon: "water-outline",
        containerClass:
          "border-sky-200 bg-sky-50/90 dark:border-sky-800/60 dark:bg-sky-950/40",
        iconColor: isDark ? "#7DD3FC" : "#0369A1",
        titleClass: "text-sky-900 dark:text-sky-200",
        metaClass: "text-sky-800/80 dark:text-sky-200/80",
      });
    }

    return items;
  }, [
    isDark,
    t,
    visibleSlots.showDrinkButton,
    visibleSlots.showWorkoutButtons,
  ]);

  return (
    <View
      testID="meals-live-card"
      accessibilityValue={{ text: liveSnapshot.snapshotVersion }}
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="overflow-hidden rounded-lg bg-gray-50 p-2 dark:bg-gray-800"
    >
      {/* Compact live header strip for Off-Day toggle/badge, Beverage share, Overage, and Split reset */}
      <View
        testID="meals-live-header"
        className="mb-2 flex-row flex-wrap items-center justify-between gap-1.5 border-b border-gray-200/80 pb-2 dark:border-gray-700/80"
      >
        <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
          {!liveSnapshot.isPastDay ? (
            <Pressable
              testID="meals-off-day-toggle"
              accessibilityRole="button"
              accessibilityLabel={t("MealsLive.OFF_DAY_TOGGLE_A11Y")}
              onPress={() => toggleOffDayMode(liveSnapshot.date)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              style={{ minHeight: 36 }}
              className={`flex-row items-center justify-center gap-1 rounded-full border px-3 py-1.5 active:opacity-80 ${
                liveSnapshot.offDayMode
                  ? "border-indigo-300 bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/70"
                  : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
              }`}
            >
              <Ionicons
                name={
                  liveSnapshot.offDayMode ? "sparkles" : "sparkles-outline"
                }
                size={12}
                color={
                  liveSnapshot.offDayMode
                    ? isDark
                      ? "#A5B4FC"
                      : "#4338CA"
                    : isDark
                      ? "#9CA3AF"
                      : "#4B5563"
                }
              />
              <Text
                className={`text-[11px] font-bold ${
                  liveSnapshot.offDayMode
                    ? "text-indigo-900 dark:text-indigo-200"
                    : "text-gray-700 dark:text-gray-300"
                }`}
              >
                {liveSnapshot.offDayMode
                  ? t("MealsLive.OFF_DAY_ACTIVE")
                  : t("MealsLive.OFF_DAY_ENABLE")}
              </Text>
            </Pressable>
          ) : liveSnapshot.offDayMode ? (
            <View
              testID="meals-off-day-chip"
              className="rounded-full bg-indigo-100 px-2.5 py-1 dark:bg-indigo-950/70"
            >
              <Text className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                {t("MealsLive.OFF_DAY_ACTIVE")}
              </Text>
            </View>
          ) : null}

          {liveSnapshot.offDayMode && !liveSnapshot.isPastDay ? (
            <View
              testID="meals-off-day-chip"
              className="rounded-full bg-indigo-50 px-2 py-0.5 dark:bg-indigo-950/40"
            >
              <Text className="text-[10px] font-semibold text-indigo-800 dark:text-indigo-200">
                {t("Overview.OFF_DAY_BADGE")}
              </Text>
            </View>
          ) : null}

          {liveSnapshot.beverageCalories > 0 ? (
            <View
              testID="meals-beverage-share-chip"
              className="rounded-full bg-sky-100 px-2.5 py-1 dark:bg-sky-950/60"
            >
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[11px] font-semibold text-sky-900 dark:text-sky-200"
              >
                {t("MealsLive.BEVERAGE_SHARE", {
                  kcal: liveSnapshot.beverageCalories,
                  pct: liveSnapshot.beverageCalorieSharePct,
                })}
              </Text>
            </View>
          ) : null}

          {liveSnapshot.isOverDailyGoal &&
          !liveSnapshot.offDayMode &&
          liveSnapshot.realOverageKcal > 0 ? (
            <View
              testID="meals-overage-chip"
              className="rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-950/60"
            >
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[11px] font-bold text-amber-800 dark:text-amber-200"
              >
                {t("MealsLive.OVERAGE_BADGE", {
                  kcal: liveSnapshot.realOverageKcal,
                })}
              </Text>
            </View>
          ) : null}

          {liveSnapshot.hasLockedOverflow &&
          liveSnapshot.lockedOverflowKcal > 0 ? (
            <View
              testID="meals-locked-overflow-chip"
              className="rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-950/60"
            >
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[11px] font-bold text-amber-900 dark:text-amber-200"
              >
                {t("MealsLive.LOCKED_OVERFLOW", {
                  kcal: liveSnapshot.lockedOverflowKcal,
                })}
              </Text>
            </View>
          ) : null}

          {liveSnapshot.historicalSnapshotUsed ? (
            <View
              testID="meals-historical-chip"
              className="rounded-full bg-slate-200 px-2.5 py-1 dark:bg-zinc-700"
            >
              <Text className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {t("daySummary.historicalBadge")}
              </Text>
            </View>
          ) : null}
        </View>

        {!liveSnapshot.isPastDay && hasCustomSplit ? (
          <Pressable
            testID="meals-reset-distribution-btn"
            accessibilityRole="button"
            onPress={resetCalorieDistribution}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            style={{ minHeight: 36 }}
            className="items-center justify-center rounded-full border border-slate-300 bg-white px-3 py-1.5 active:opacity-80 dark:border-zinc-600 dark:bg-zinc-900"
          >
            <Text className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {t("MealsLive.RESET_DISTRIBUTION")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Main meal sections + logged extra sections rendered directly from LiveMealSnapshot */}
      {visibleSectionBudgets.map((slotBudget) => {
        const mealType = slotBudget.slotId as MealTime;
        return (
          <MealSection
            key={slotBudget.slotId}
            mealType={mealType}
            slotLabelOverride={slotBudget.label}
            orderedMainSlots={visibleSlots.mainSlots}
            meals={(meals || {}) as { [key: string]: Food[] }}
            consumedFromSnapshot={slotBudget.consumed}
            energyNeed={slotBudget.target}
            deltaCalories={slotBudget.delta}
            isLocked={slotBudget.isLocked}
            isPastDay={liveSnapshot.isPastDay}
            isEditorOpen={openEditorSlotId === slotBudget.slotId}
            onToggleLock={toggleLockSlot}
            onToggleEditor={handleToggleEditor}
            onApplyTarget={handleApplySlotTarget}
            onAbsorbDelta={handleAbsorbSlotDelta}
            onEditItem={(item, slot) =>
              setSelectedItem({ ...item, mealTime: slot })
            }
            startDate={startDate}
            endDate={endDate}
          />
        );
      })}

      {visibleSlots.showSupplements ? (
        <MealSection
          key={MealTime.Supplements}
          mealType={MealTime.Supplements}
          orderedMainSlots={visibleSlots.mainSlots}
          meals={(meals || {}) as { [key: string]: Food[] }}
          energyNeed={0}
          deltaCalories={0}
          isLocked={false}
          isPastDay={liveSnapshot.isPastDay}
          onEditItem={(item, slot) =>
            setSelectedItem({ ...item, mealTime: slot })
          }
          startDate={startDate}
          endDate={endDate}
        />
      ) : null}

      {/* Full-width classic quick additions with concise LiveMealSnapshot details beside each */}
      <View
        testID="meals-quick-extras-bar"
        className="mt-2 flex-col gap-2 border-t border-gray-200/80 pt-2 dark:border-gray-700/80"
      >
        {quickExtraConfigs.map((cfg) => {
          const slotBudget = budgetBySlot.get(cfg.slotId);
          const consumed = Math.round(slotBudget?.consumed ?? 0);
          const target = Math.round(slotBudget?.target ?? 0);
          const delta = Math.round(slotBudget?.delta ?? 0);
          const isLocked = Boolean(slotBudget?.isLocked);

          const progressLabel =
            target > 0
              ? t("Meals.SLOT_BUDGET_PROGRESS", { consumed, target })
              : t("Meals.EXTRA_LOGGED_CALORIES", { calories: consumed });
          const deltaLabel =
            delta > 0
              ? t("Meals.SLOT_DELTA_POS", { delta })
              : delta < 0
                ? t("Meals.SLOT_DELTA_NEG", { delta })
                : t("MealsLive.SLOT_DELTA_ZERO");

          const quickRow = (
            <View
              key={cfg.slotId}
              testID={`meal-quick-row-${cfg.slotId}`}
              style={{ width: "100%", minHeight: 46 }}
              className={`w-full flex-row items-center justify-between gap-2 rounded-xl border px-3 py-2 ${cfg.containerClass}`}
            >
              <Pressable
                testID={`meal-quick-add-${cfg.slotId}`}
                accessibilityRole="button"
                accessibilityLabel={cfg.label}
                onPress={() => handleOpenQuickSlot(cfg.slotId)}
                className="min-w-0 flex-1 flex-row items-center justify-between gap-2 active:opacity-80"
              >
                <View className="flex-row items-center gap-2">
                  <Ionicons name={cfg.icon} size={17} color={cfg.iconColor} />
                  <Text
                    numberOfLines={1}
                    className={`text-xs font-bold ${cfg.titleClass}`}
                  >
                    {cfg.label}
                  </Text>
                </View>

                <View
                  testID={`meal-quick-meta-${cfg.slotId}`}
                  className="flex-row flex-wrap items-center justify-end gap-1"
                >
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className={`text-[11px] font-semibold ${cfg.metaClass}`}
                  >
                    {progressLabel}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className={`text-[11px] font-bold ${
                      delta > 0
                        ? "text-amber-700 dark:text-amber-300"
                        : delta < 0
                          ? "text-emerald-700 dark:text-emerald-300"
                          : cfg.metaClass
                    }`}
                  >
                    {translateText("· ")}
                    {deltaLabel}
                  </Text>
                  {isLocked ? (
                    <View
                      testID={`meal-quick-locked-${cfg.slotId}`}
                      className="rounded-md bg-white/80 px-1.5 py-0.5 dark:bg-black/30"
                    >
                      <Text className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                        {t("Meals.SLOT_LOCKED_SHORT")}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>

              {!liveSnapshot.isPastDay ? (
                <Pressable
                  testID={`meal-quick-lock-${cfg.slotId}`}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isLocked
                      ? t("MealsLive.UNLOCK_SLOT_A11Y", { slot: cfg.label })
                      : t("MealsLive.LOCK_SLOT_A11Y", { slot: cfg.label })
                  }
                  onPress={() => toggleLockSlot(cfg.slotId)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ minWidth: 36, minHeight: 36 }}
                  className="items-center justify-center rounded-lg bg-white/70 px-1.5 active:opacity-75 dark:bg-black/25"
                >
                  <Ionicons
                    name={isLocked ? "lock-closed" : "lock-open-outline"}
                    size={13}
                    color={
                      isLocked
                        ? isDark
                          ? "#6EE7B7"
                          : "#047857"
                        : cfg.iconColor
                    }
                  />
                </Pressable>
              ) : null}
            </View>
          );

          if (cfg.slotId === "drink") {
            return (
              <FocusHighlight
                key={cfg.slotId}
                id="home-drink-shortcut"
                borderRadius={12}
              >
                {quickRow}
              </FocusHighlight>
            );
          }

          return quickRow;
        })}
      </View>

      <EditMealItemModal
        visible={Boolean(selectedItem)}
        item={selectedItem}
        dateLabel={effectiveDate}
        isPending={isPending}
        onClose={() => setSelectedItem(null)}
        onSave={handleSaveEdit}
        onReplace={handleReplaceItem}
        onDelete={handleDeleteItem}
      />
    </View>
  );
};

export default Meals;
