import { useMemo, useState } from "react";
import { format } from "date-fns";
import { router } from "expo-router";
import type { TFunction } from "i18next";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { getDateLocale } from "@/src/i18n/dateLocale";
import useMealMutations from "@/src/query/hooks/useMealMutations";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import {
  incrementPostSaveMovesCount,
  recordCommittedMealRouting,
  useAddMealRoutingStore,
} from "@/src/screens/addMeal/mealRoutingStore";
import { Food, MealTime } from "@/src/screens/home/types";
import { calculateTotalCalories } from "@/src/screens/home/utils";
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
import { useProportionalScale } from "@/src/utils/scaling";
import { FoodToInsert, LoggedMealItemRef } from "@/src/utils/services";
import type { EditableMealItem } from "./components/EditMealItemModal";

export type MealType = MealTime;

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

export function parseLocalDateKey(value?: string): Date {
  if (value && ISO_DATE_PREFIX_RE.test(value)) {
    const [y, m, d] = value.slice(0, 10).split("-").map(Number);
    const candidate = new Date(y, m - 1, d, 12, 0, 0, 0);
    if (
      candidate.getFullYear() === y &&
      candidate.getMonth() === m - 1 &&
      candidate.getDate() === d
    ) {
      return candidate;
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
}

export function buildItemRef(
  item: EditableMealItem,
  fallbackDay: string,
): LoggedMealItemRef {
  return {
    storedMealId: item.storedMealId,
    storedFoodIndex: item.storedFoodIndex,
    foodId: item.id,
    day: item.loggedDay ?? fallbackDay,
    mealTime: item.mealTime,
  };
}

export type SaveEditValidationResult =
  | {
      status: "valid";
      multiplier: number;
      mealTime: MealTime;
      consumedAt: Date;
    }
  | { status: "invalid"; reason: "no_item" | "invalid_multiplier" | "invalid_date" };

export function validateSaveEditPayload(
  selectedItem: EditableMealItem | null,
  payload: { multiplier: number; mealTime: MealTime; consumedAt: Date },
): SaveEditValidationResult {
  if (!selectedItem) {
    return { status: "invalid", reason: "no_item" };
  }
  if (!Number.isFinite(payload.multiplier) || payload.multiplier <= 0) {
    return { status: "invalid", reason: "invalid_multiplier" };
  }
  if (
    !(payload.consumedAt instanceof Date) ||
    !Number.isFinite(payload.consumedAt.getTime())
  ) {
    return { status: "invalid", reason: "invalid_date" };
  }
  return { status: "valid", ...payload };
}

export type MutationCommandResult =
  | { status: "valid" }
  | { status: "invalid"; reason: string };

export interface MealItemViewModel {
  key: string;
  id: string;
  title: string;
  category: string;
  badgeText: string;
  quantityBadge: string;
  macrosOrDescription: string;
  consumedTimeBadge: string | null;
  timeBadgeA11y: string | null;
  editItemA11y: string;
  deleteItemA11y: string;
  isSupplement: boolean;
  lowResImage?: string;
  thumbSize: number;
  actionBtnSize: number;
  isDark: boolean;
  isRTL: boolean;
  onEdit: () => void;
  onReplace: () => void;
  onDelete: () => void;
}

export interface MealSectionViewModel {
  type: MealType;
  index: number;
  title: string;
  addButtonA11y: string;
  isDark: boolean;
  isSupplementSection: boolean;
  isFlexibleExtra: boolean;
  showFlexibleText: boolean;
  supplementsCountText: string;
  flexibleText: string;
  consumedText: string;
  targetText: string;
  addBtnSize: number;
  emptyText: string;
  items: MealItemViewModel[];
  onAddMeal: () => void;
}

export interface DaySummaryHeaderModel {
  headerText: string;
  subtitle: string;
  addMealLabel: string;
  showMetaRow: boolean;
  showHistoricalBadge: boolean;
  historicalBadge: string;
  showOffDayBadge: boolean;
  offDayBadge: string;
  beverageShareLine: string | null;
  onAddPrimaryMeal: () => void;
}

function resolveDaySummarySections(
  visibleSlots: ReturnType<typeof resolveVisibleMealSlots>,
  meals: Record<string, Food[]> | undefined,
): MealTime[] {
  return [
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
    ...(visibleSlots.showDrinkButton || (meals?.[MealTime.Drink]?.length ?? 0) > 0
      ? [MealTime.Drink]
      : []),
    ...((meals?.[MealTime.QuickMeal]?.length ?? 0) > 0
      ? [MealTime.QuickMeal]
      : []),
    ...(visibleSlots.showSupplements ? [MealTime.Supplements] : []),
  ];
}

function resolveSectionEnergy(
  type: MealTime,
  slotItems: Food[],
  calculated: Record<string, { energy: number }>,
): number {
  if (type === MealTime.Supplements) return 0;
  if (calculated[type]?.energy !== undefined) {
    return calculated[type].energy;
  }
  return slotItems.reduce((sum, item) => {
    if (isPureMicronutrientSupplement(item)) return sum;
    const mult =
      typeof item.multiplier === "number" && item.multiplier > 0
        ? item.multiplier
        : 1;
    return sum + (Number(item.energy) || 0) * mult;
  }, 0);
}

function buildMealItemViewModel(params: {
  meal: Food;
  mealTime: MealTime;
  mealIdx: number;
  language: string;
  timeFormat: "12h" | "24h";
  isDark: boolean;
  isRTL: boolean;
  thumbSize: number;
  actionBtnSize: number;
  t: TFunction;
  onOpenEdit: (item: EditableMealItem, confirmDelete: boolean) => void;
}): MealItemViewModel {
  const {
    meal,
    mealTime,
    mealIdx,
    language,
    timeFormat,
    isDark,
    isRTL,
    thumbSize,
    actionBtnSize,
    t,
    onOpenEdit,
  } = params;
  const localized = resolveLocalizedMealFood(meal, { language, t });
  const scaledProtein = Math.round((meal.protein || 0) * localized.multiplier);
  const scaledCarbs = Math.round((meal.carbohydrate || 0) * localized.multiplier);
  const scaledFat = Math.round((meal.total_fat || 0) * localized.multiplier);
  const consumedDateObj = parseValidDate(meal.consumedAt ?? meal.loggedAt);
  const consumedTimeBadge = consumedDateObj
    ? formatTimeForDisplay(consumedDateObj, timeFormat, {
        am: t("consumedAt.am"),
        pm: t("consumedAt.pm"),
      })
    : null;
  const editablePayload: EditableMealItem = { ...meal, mealTime };

  return {
    key: meal.storedMealId
      ? `${meal.storedMealId}-${meal.storedFoodIndex ?? mealIdx}`
      : `${meal.id}-${mealIdx}`,
    id: meal.id,
    title: localized.title,
    category: localized.category,
    badgeText:
      localized.rightBadgeText ??
      `${localized.scaledCalories} ${t("General.CAL")}`,
    quantityBadge: t("daySummary.quantityBadge", {
      multiplier: localized.multiplier,
    }),
    macrosOrDescription: localized.isSupplement
      ? localized.mainDescription
      : t("daySummary.macrosLine", {
          protein: scaledProtein,
          carbs: scaledCarbs,
          fat: scaledFat,
        }),
    consumedTimeBadge,
    timeBadgeA11y: consumedTimeBadge
      ? t("consumedAt.timeBadgeA11y", { time: consumedTimeBadge })
      : null,
    editItemA11y: t("daySummary.editItemA11y", { name: localized.title }),
    deleteItemA11y: t("daySummary.deleteItemA11y", { name: localized.title }),
    isSupplement: localized.isSupplement,
    lowResImage: meal.lowResImage,
    thumbSize,
    actionBtnSize,
    isDark,
    isRTL,
    onEdit: () => onOpenEdit(editablePayload, false),
    onReplace: () => onOpenEdit(editablePayload, false),
    onDelete: () => onOpenEdit(editablePayload, true),
  };
}

export function useDaySummaryController({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { timeFormat } = useEntryTimestamp();
  const { responsiveSize } = useProportionalScale();

  const effectiveStartDate =
    startDate && ISO_DATE_PREFIX_RE.test(startDate)
      ? startDate.slice(0, 10)
      : format(new Date(), "yyyy-MM-dd");
  const effectiveEndDate =
    endDate && ISO_DATE_PREFIX_RE.test(endDate)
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
    ...(visibleSlots.showDrinkButton || (meals?.[MealTime.Drink]?.length ?? 0) > 0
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
  const budgetBySlot = new Map(liveSnapshot.slotBudgets.map((b) => [b.slotId, b]));
  const calculated = calculateTotalCalories(meals as Record<string, Food[]>);
  const sectionTypes = resolveDaySummarySections(visibleSlots, meals);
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

  const openAddMeal = (mealTime: MealType) => {
    router.push({
      pathname: "/addMeal",
      params: {
        mealTime,
        startDate: effectiveStartDate,
        endDate: effectiveEndDate,
      },
    });
  };

  const openAiRecommendation = () => {
    router.push(
      `/aiRecommendation?startDate=${effectiveStartDate}&endDate=${effectiveEndDate}`,
    );
  };

  const closeModal = () => {
    setSelectedItem(null);
    setModalConfirmDelete(false);
  };

  const openItemEditor = (item: EditableMealItem, confirmDelete: boolean) => {
    setModalConfirmDelete(confirmDelete);
    setSelectedItem(item);
  };

  const handleSaveEdit = async (payload: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }): Promise<void> => {
    const validated = validateSaveEditPayload(selectedItem, payload);
    if (validated.status === "invalid" || !selectedItem) return;

    let ref = buildItemRef(selectedItem, effectiveStartDate);
    const currentMultiplier =
      typeof selectedItem.multiplier === "number" &&
      selectedItem.multiplier > 0
        ? selectedItem.multiplier
        : 1;

    if (Math.abs(validated.multiplier - currentMultiplier) > 0.001) {
      await updateQuantity({ ref, multiplier: validated.multiplier });
    }

    const prevTsRaw = selectedItem.consumedAt ?? selectedItem.loggedAt;
    const prevMs = prevTsRaw ? Date.parse(prevTsRaw) : Number.NaN;
    if (
      !Number.isFinite(prevMs) ||
      Math.abs(validated.consumedAt.getTime() - prevMs) > 30_000
    ) {
      const updated = await updateConsumedAt({
        ref,
        consumedAt: validated.consumedAt,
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

    if (validated.mealTime !== selectedItem.mealTime) {
      await moveMealType({ ref, targetMealTime: validated.mealTime });
      const key = normalizeItemKey(selectedItem);
      if (key) {
        recordCommittedMealRouting({
          itemKey: key,
          slotId: validated.mealTime,
          timestampMs: validated.consumedAt.getTime(),
          servingBucket: inferServingBucket(
            validated.multiplier,
            selectedItem.energy,
          ),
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
  }): Promise<void> => {
    if (!selectedItem || !replacementFood?.id) return;
    const ref = buildItemRef(selectedItem, effectiveStartDate);
    await replaceFood({ ref, replacementFood, targetMealTime });
    closeModal();
  };

  const handleDeleteItem = async (): Promise<void> => {
    if (!selectedItem) return;
    const ref = buildItemRef(selectedItem, effectiveStartDate);
    await deleteMealItem({ ref });
    closeModal();
  };

  const headerModel: DaySummaryHeaderModel = {
    headerText: t("daySummary.dayMealsHeader", { date: formattedDate }),
    subtitle: t("daySummary.editModeSubtitle"),
    addMealLabel: t("daySummary.addMealToDay"),
    showMetaRow:
      liveSnapshot.historicalSnapshotUsed ||
      liveSnapshot.offDayMode ||
      liveSnapshot.beverageCalories > 0,
    showHistoricalBadge: liveSnapshot.historicalSnapshotUsed,
    historicalBadge: t("daySummary.historicalBadge"),
    showOffDayBadge: liveSnapshot.offDayMode,
    offDayBadge: t("daySummary.offDayBadge"),
    beverageShareLine:
      liveSnapshot.beverageCalories > 0
        ? t("daySummary.beverageShareLine", {
            kcal: liveSnapshot.beverageCalories,
            pct: liveSnapshot.beverageCalorieSharePct,
          })
        : null,
    onAddPrimaryMeal: () => openAddMeal(primaryAddMealSlot),
  };

  const thumbSize = responsiveSize(56, { min: 48, max: 64 });
  const actionBtnSize = responsiveSize(34, { min: 32, max: 40 });
  const addBtnSize = responsiveSize(36, { min: 34, max: 42 });

  const sections: MealSectionViewModel[] = sectionTypes.map((type, index) => {
    const slotItems = meals?.[type] ?? [];
    const consumedKcal = resolveSectionEnergy(
      type,
      slotItems,
      calculated as Record<string, { energy: number }>,
    );
    const targetKcal =
      type === MealTime.Supplements ? 0 : (budgetBySlot.get(type)?.target ?? 0);
    const shortLabel = resolveMealSlotLabel({
      mealTime: type,
      orderedMainSlots: visibleSlots.mainSlots,
      t,
      variant: "short",
    });

    return {
      type,
      index,
      title: resolveMealSlotLabel({
        mealTime: type,
        orderedMainSlots: visibleSlots.mainSlots,
        t,
        variant: "full",
      }),
      addButtonA11y: t("daySummary.addSectionItem", { meal: shortLabel }),
      isDark,
      isSupplementSection: type === MealTime.Supplements,
      isFlexibleExtra: isQuickExtraMealSlot(type),
      showFlexibleText: isQuickExtraMealSlot(type) && targetKcal <= 0,
      supplementsCountText: t("Meals.SUPPLEMENTS_COUNT", {
        count: slotItems.length,
      }),
      flexibleText: t("Meals.EXTRA_LOGGED_CALORIES", {
        calories: Math.round(consumedKcal),
      }),
      consumedText: `${Math.round(consumedKcal)} `,
      targetText: `/ ${Math.round(targetKcal)} ${t("General.CAL")}`,
      addBtnSize,
      emptyText: t("daySummary.emptySection"),
      items: slotItems.map((meal, mealIdx) =>
        buildMealItemViewModel({
          meal,
          mealTime: type,
          mealIdx,
          language: i18n.language,
          timeFormat,
          isDark,
          isRTL,
          thumbSize,
          actionBtnSize,
          t,
          onOpenEdit: openItemEditor,
        }),
      ),
      onAddMeal: () => openAddMeal(type),
    };
  });

  return {
    headerModel,
    sections,
    openAiRecommendation,
    modalProps: {
      visible: Boolean(selectedItem),
      item: selectedItem,
      dateLabel: formattedDate,
      isPending,
      initialConfirmDelete: modalConfirmDelete,
      onClose: closeModal,
      onSave: handleSaveEdit,
      onReplace: handleReplaceItem,
      onDelete: handleDeleteItem,
    },
  };
}
