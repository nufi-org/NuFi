import type { TFunction } from "i18next";
import { Food, MealTime } from "@/src/screens/home/types";
import { formatTimeForDisplay, parseValidDate } from "@/src/utils/consumedAt";
import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";
import type { LoggedMealItemRef } from "@/src/utils/services";
import type { EditableMealItem } from "./components/EditMealItemModal";
import type {
  MealItemViewModel,
  SaveEditValidationResult,
} from "./daySummaryTypes";

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

function matchesDateParts(params: {
  candidate: Date;
  y: number;
  m: number;
  d: number;
}): boolean {
  const { candidate, y, m, d } = params;
  if (candidate.getFullYear() !== y) return false;
  if (candidate.getMonth() !== m - 1) return false;
  return candidate.getDate() === d;
}

export function parseLocalDateKey(value?: string): Date {
  if (value && ISO_DATE_PREFIX_RE.test(value)) {
    const [y, m, d] = value.slice(0, 10).split("-").map(Number);
    const candidate = new Date(y, m - 1, d, 12, 0, 0, 0);
    if (matchesDateParts({ candidate, y, m, d })) {
      return candidate;
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
}

export function resolveEffectiveStartDate(startDate: string): string {
  if (startDate && ISO_DATE_PREFIX_RE.test(startDate)) {
    return startDate.slice(0, 10);
  }
  return formatLocalDateFallback();
}

function formatLocalDateFallback(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function resolveEffectiveEndDate(
  endDate: string,
  effectiveStartDate: string,
): string {
  if (endDate && ISO_DATE_PREFIX_RE.test(endDate)) {
    return endDate.slice(0, 10);
  }
  return effectiveStartDate;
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

export function validateSaveEditPayload(
  selectedItem: EditableMealItem | null,
  payload: { multiplier: number; mealTime: MealTime; consumedAt: Date },
): SaveEditValidationResult {
  if (!selectedItem) {
    return { status: "invalid", reason: "no_item" };
  }
  if (!Number.isFinite(payload.multiplier)) {
    return { status: "invalid", reason: "invalid_multiplier" };
  }
  if (payload.multiplier <= 0) {
    return { status: "invalid", reason: "invalid_multiplier" };
  }
  const isValidDateInstance = payload.consumedAt instanceof Date;
  if (!isValidDateInstance) {
    return { status: "invalid", reason: "invalid_date" };
  }
  if (!Number.isFinite(payload.consumedAt.getTime())) {
    return { status: "invalid", reason: "invalid_date" };
  }
  return { status: "valid", ...payload };
}

function resolveConsumedTimeBadge(params: {
  meal: Food;
  timeFormat: "12h" | "24h";
  t: TFunction;
}): string | null {
  const consumedDateObj = parseValidDate(params.meal.consumedAt ?? params.meal.loggedAt);
  if (!consumedDateObj) return null;
  return formatTimeForDisplay(consumedDateObj, params.timeFormat, {
    am: params.t("consumedAt.am"),
    pm: params.t("consumedAt.pm"),
  });
}

function buildMealMacrosOrDescription(params: {
  meal: Food;
  localized: ReturnType<typeof resolveLocalizedMealFood>;
  t: TFunction;
}): string {
  const { meal, localized, t } = params;
  if (localized.isSupplement) return localized.mainDescription;
  const scaledProtein = Math.round((meal.protein || 0) * localized.multiplier);
  const scaledCarbs = Math.round((meal.carbohydrate || 0) * localized.multiplier);
  const scaledFat = Math.round((meal.total_fat || 0) * localized.multiplier);
  return t("daySummary.macrosLine", {
    protein: scaledProtein,
    carbs: scaledCarbs,
    fat: scaledFat,
  });
}

function buildMealItemKey(params: {
  meal: Food;
  mealIdx: number;
}): string {
  const { meal, mealIdx } = params;
  if (meal.storedMealId) {
    return `${meal.storedMealId}-${meal.storedFoodIndex ?? mealIdx}`;
  }
  return `${meal.id}-${mealIdx}`;
}

export function buildMealItemViewModel(params: {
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
  const consumedTimeBadge = resolveConsumedTimeBadge({ meal, timeFormat, t });
  const editablePayload: EditableMealItem = { ...meal, mealTime };

  return {
    key: buildMealItemKey({ meal, mealIdx }),
    id: meal.id,
    title: localized.title,
    category: localized.category,
    badgeText:
      localized.rightBadgeText ??
      `${localized.scaledCalories} ${t("General.CAL")}`,
    quantityBadge: t("daySummary.quantityBadge", {
      multiplier: localized.multiplier,
    }),
    macrosOrDescription: buildMealMacrosOrDescription({ meal, localized, t }),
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
