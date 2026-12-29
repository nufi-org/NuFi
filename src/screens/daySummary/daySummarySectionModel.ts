import type { TFunction } from "i18next";
import type { useProportionalScale } from "@/src/utils/scaling";
import { Food, MealTime } from "@/src/screens/home/types";
import type { EditableMealItem } from "./components/EditMealItemModal";
import {
  buildLiveMealSnapshot,
  isPureMicronutrientSupplement,
  isQuickExtraMealSlot,
  normalizeLiveSlots,
  resolveMealSlotLabel,
  resolveVisibleMealSlots,
} from "@/src/utils/nutritionSystem";
import { buildMealItemViewModel } from "./daySummaryItemModel";
import type {
  DaySummaryHeaderModel,
  MealSectionViewModel,
  MealType,
} from "./daySummaryTypes";

interface SlotInclusionParams {
  visibleSlots: ReturnType<typeof resolveVisibleMealSlots>;
  meals: Record<string, Food[]> | undefined;
  type: MealTime;
}

function hasMealsForType(params: {
  meals: Record<string, Food[]> | undefined;
  type: MealTime;
}): boolean {
  return (params.meals?.[params.type]?.length ?? 0) > 0;
}

function shouldIncludeWorkoutSlot(params: SlotInclusionParams): boolean {
  if (params.visibleSlots.showWorkoutButtons) return true;
  return hasMealsForType(params);
}

function shouldIncludeOptionalSlot(params: SlotInclusionParams): boolean {
  if (params.visibleSlots.showDrinkButton) return true;
  return hasMealsForType(params);
}

export function resolveDaySummarySections(
  visibleSlots: ReturnType<typeof resolveVisibleMealSlots>,
  meals: Record<string, Food[]> | undefined,
): MealTime[] {
  const sections: MealTime[] = [...visibleSlots.mainSlots, MealTime.Snack];
  if (
    shouldIncludeWorkoutSlot({
      visibleSlots,
      meals,
      type: MealTime.PreWorkout,
    })
  ) {
    sections.push(MealTime.PreWorkout);
  }
  if (
    shouldIncludeWorkoutSlot({
      visibleSlots,
      meals,
      type: MealTime.PostWorkout,
    })
  ) {
    sections.push(MealTime.PostWorkout);
  }
  if (
    shouldIncludeOptionalSlot({
      visibleSlots,
      meals,
      type: MealTime.Drink,
    })
  ) {
    sections.push(MealTime.Drink);
  }
  if (hasMealsForType({ meals, type: MealTime.QuickMeal })) {
    sections.push(MealTime.QuickMeal);
  }
  if (visibleSlots.showSupplements) sections.push(MealTime.Supplements);
  return sections;
}

export function resolveLiveSlots(
  visibleSlots: ReturnType<typeof resolveVisibleMealSlots>,
  meals: Record<string, Food[]> | undefined,
): ReturnType<typeof normalizeLiveSlots> {
  const slots: MealTime[] = [...visibleSlots.configuredMainSlots, MealTime.Snack];
  if (
    shouldIncludeWorkoutSlot({
      visibleSlots,
      meals,
      type: MealTime.PreWorkout,
    })
  ) {
    slots.push(MealTime.PreWorkout);
  }
  if (
    shouldIncludeWorkoutSlot({
      visibleSlots,
      meals,
      type: MealTime.PostWorkout,
    })
  ) {
    slots.push(MealTime.PostWorkout);
  }
  if (
    shouldIncludeOptionalSlot({
      visibleSlots,
      meals,
      type: MealTime.Drink,
    })
  ) {
    slots.push(MealTime.Drink);
  }
  return normalizeLiveSlots(slots);
}

function resolvePositiveMultiplier(multiplier: unknown): number {
  if (typeof multiplier !== "number") return 1;
  if (multiplier <= 0) return 1;
  return multiplier;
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
    const mult = resolvePositiveMultiplier(item.multiplier);
    return sum + (Number(item.energy) || 0) * mult;
  }, 0);
}

function resolveSectionTargetKcal(
  type: MealType,
  budgetBySlot: Map<string, { target: number }>,
): number {
  if (type === MealTime.Supplements) return 0;
  return budgetBySlot.get(type)?.target ?? 0;
}

function resolveShowFlexibleText(
  isFlexibleExtra: boolean,
  targetKcal: number,
): boolean {
  if (!isFlexibleExtra) return false;
  return targetKcal <= 0;
}

interface SectionBuildParams {
  visibleSlots: ReturnType<typeof resolveVisibleMealSlots>;
  meals: Record<string, Food[]> | undefined;
  calculated: Record<string, { energy: number }>;
  budgetBySlot: Map<string, { target: number }>;
  language: string;
  timeFormat: "12h" | "24h";
  isDark: boolean;
  isRTL: boolean;
  thumbSize: number;
  actionBtnSize: number;
  addBtnSize: number;
  t: TFunction;
  onOpenEdit: (item: EditableMealItem, confirmDelete: boolean) => void;
  onAddMeal: (type: MealType) => void;
}

function buildDaySummarySection(
  params: SectionBuildParams & { type: MealType; index: number },
): MealSectionViewModel {
  const { type, index, visibleSlots, meals, t } = params;
  const slotItems = meals?.[type] ?? [];
  const consumedKcal = resolveSectionEnergy(type, slotItems, params.calculated);
  const targetKcal = resolveSectionTargetKcal(type, params.budgetBySlot);
  const shortLabel = resolveMealSlotLabel({
    mealTime: type,
    orderedMainSlots: visibleSlots.mainSlots,
    t,
    variant: "short",
  });
  const isFlexibleExtra = isQuickExtraMealSlot(type);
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
    isDark: params.isDark,
    isSupplementSection: type === MealTime.Supplements,
    isFlexibleExtra,
    showFlexibleText: resolveShowFlexibleText(isFlexibleExtra, targetKcal),
    supplementsCountText: t("Meals.SUPPLEMENTS_COUNT", {
      count: slotItems.length,
    }),
    flexibleText: t("Meals.EXTRA_LOGGED_CALORIES", {
      calories: Math.round(consumedKcal),
    }),
    consumedText: `${Math.round(consumedKcal)} `,
    targetText: `/ ${Math.round(targetKcal)} ${t("General.CAL")}`,
    addBtnSize: params.addBtnSize,
    emptyText: t("daySummary.emptySection"),
    items: slotItems.map((meal, mealIdx) =>
      buildMealItemViewModel({
        meal,
        mealTime: type,
        mealIdx,
        language: params.language,
        timeFormat: params.timeFormat,
        isDark: params.isDark,
        isRTL: params.isRTL,
        thumbSize: params.thumbSize,
        actionBtnSize: params.actionBtnSize,
        t,
        onOpenEdit: params.onOpenEdit,
      }),
    ),
    onAddMeal: () => params.onAddMeal(type),
  };
}

export function buildDaySummarySections(
  params: SectionBuildParams & { sectionTypes: MealType[] },
): MealSectionViewModel[] {
  return params.sectionTypes.map((type, index) =>
    buildDaySummarySection({ ...params, type, index }),
  );
}

function resolveShowMetaRow(
  snapshot: ReturnType<typeof buildLiveMealSnapshot>,
): boolean {
  if (snapshot.historicalSnapshotUsed) return true;
  if (snapshot.offDayMode) return true;
  return snapshot.beverageCalories > 0;
}

function resolveBeverageShareLine(
  t: TFunction,
  snapshot: ReturnType<typeof buildLiveMealSnapshot>,
): string | null {
  if (snapshot.beverageCalories <= 0) return null;
  return t("daySummary.beverageShareLine", {
    kcal: snapshot.beverageCalories,
    pct: snapshot.beverageCalorieSharePct,
  });
}

export function resolveDaySummarySizes(
  responsiveSize: ReturnType<typeof useProportionalScale>["responsiveSize"],
) {
  return {
    thumbSize: responsiveSize(56, { min: 48, max: 64 }),
    actionBtnSize: responsiveSize(34, { min: 32, max: 40 }),
    addBtnSize: responsiveSize(36, { min: 34, max: 42 }),
  };
}

export function buildDaySummaryHeaderModel(params: {
  t: TFunction;
  formattedDate: string;
  liveSnapshot: ReturnType<typeof buildLiveMealSnapshot>;
  primaryAddMealSlot: MealType;
  openAddMeal: (slot: MealType) => void;
}): DaySummaryHeaderModel {
  const { t, liveSnapshot } = params;
  return {
    headerText: t("daySummary.dayMealsHeader", { date: params.formattedDate }),
    subtitle: t("daySummary.editModeSubtitle"),
    addMealLabel: t("daySummary.addMealToDay"),
    showMetaRow: resolveShowMetaRow(liveSnapshot),
    showHistoricalBadge: liveSnapshot.historicalSnapshotUsed,
    historicalBadge: t("daySummary.historicalBadge"),
    showOffDayBadge: liveSnapshot.offDayMode,
    offDayBadge: t("daySummary.offDayBadge"),
    beverageShareLine: resolveBeverageShareLine(t, liveSnapshot),
    onAddPrimaryMeal: () => params.openAddMeal(params.primaryAddMealSlot),
  };
}
