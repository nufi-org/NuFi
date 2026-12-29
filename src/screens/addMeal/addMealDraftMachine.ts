import { format } from "date-fns";
import type { TFunction } from "i18next";
import { getDateLocale } from "@/src/i18n/dateLocale";
import type { Food as FoodType, Datum } from "@/src/query/hooks/useFoodSearch";
import type {
  IntegratedNutritionPlan,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";
import {
  buildLiveMealSnapshot,
  computeSlotListVersion,
  formatLocalDateKey,
  inferServingBucket,
  isCategoryRelevantForDrink,
  isFoodAllowedForDrinkSearch,
  normalizeItemKey,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveConfiguredMainMealSlots,
  resolveTargetSlot,
} from "@/src/utils/nutritionSystem";
import { getPreSearchFoodGroups } from "@/src/utils/foodSearchHistory";
import type { FoodToInsert } from "@/src/utils/services";
import type { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import type { MealTime } from "./constants";
import type { MealTimeMeta, SelectedMealFood } from "./selectionUtils";
import type { FoodsListRow } from "./types";

type MealSlotConfig = ReturnType<typeof normalizeLiveSlots>[number];
type MealRoutingPreferences = NonNullable<
  Parameters<typeof buildLiveMealSnapshot>[0]["preferences"]
>;
type MealRoutingDecision = ReturnType<typeof resolveTargetSlot>;
type PreSearchFoodGroups = ReturnType<typeof getPreSearchFoodGroups>;
type SearchFoodItem = Awaited<
  ReturnType<typeof searchAllFoods>
>["data"][number];

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

export interface DraftSlotOverrideState {
  explicitSlotOverride: string | null;
  overrideSlotListVersion: string;
  undoOverrideStack: (string | null)[];
}

export interface AddMealDraftResetState extends DraftSlotOverrideState {
  searchTerm: string;
  selectedItems: SelectedMealFood[];
  supplementSaveError: string | null;
  excludedCategoryIds: number[];
}

export const createInitialDraftResetState = (
  liveSlotListVersion: string,
): AddMealDraftResetState => ({
  searchTerm: "",
  selectedItems: [],
  supplementSaveError: null,
  excludedCategoryIds: [],
  explicitSlotOverride: null,
  overrideSlotListVersion: liveSlotListVersion,
  undoOverrideStack: [],
});

export const resolveStartDateParam = (
  startDate?: string | string[],
): string | undefined => (Array.isArray(startDate) ? startDate[0] : startDate);

export const resolveTargetDateKey = (
  startDateParam: string | undefined,
  entryConsumedAt: Date,
): string => {
  if (startDateParam && ISO_DATE_PREFIX_RE.test(startDateParam)) {
    return startDateParam.slice(0, 10);
  }
  return formatLocalDateKey(entryConsumedAt);
};

export const formatDateChipSafe = (date: Date, language: string): string => {
  try {
    return format(date, "MMM d", { locale: getDateLocale(language) });
  } catch {
    return format(date, "yyyy-MM-dd");
  }
};

export interface LiveSlotsConfig {
  mealsPerDay: number;
  mainMealOrder: NutritionSystemState["profile"]["mainMealOrder"];
  showWorkoutMeals: boolean;
  showDrinkShortcut: boolean;
  isDrinkMode: boolean;
  isSupplementCategory: boolean;
  mealTime: MealTime;
}

export interface DerivedLiveSlots {
  orderedMainSlots: ReturnType<typeof resolveConfiguredMainMealSlots>;
  liveSlots: MealSlotConfig[];
  liveSlotListVersion: string;
}

export const deriveLiveSlots = (config: LiveSlotsConfig): DerivedLiveSlots => {
  const orderedMainSlots = resolveConfiguredMainMealSlots(
    config.mealsPerDay,
    config.mainMealOrder,
  );
  const raw: string[] = [...orderedMainSlots, "snack"];
  if (config.showWorkoutMeals) {
    raw.push("pre_workout", "post_workout");
  }
  if (config.showDrinkShortcut || config.isDrinkMode) {
    raw.push("drink");
  }
  if (!raw.includes(config.mealTime) && !config.isSupplementCategory) {
    raw.push(config.mealTime);
  }
  const liveSlots = normalizeLiveSlots(raw);
  return {
    orderedMainSlots,
    liveSlots,
    liveSlotListVersion: computeSlotListVersion(liveSlots),
  };
};

export const resolveValidExplicitOverride = (params: {
  explicitSlotOverride: string | null;
  overrideSlotListVersion: string;
  liveSlotListVersion: string;
  liveSlots: MealSlotConfig[];
}): string | null => {
  const {
    explicitSlotOverride,
    overrideSlotListVersion,
    liveSlotListVersion,
    liveSlots,
  } = params;
  if (!explicitSlotOverride) return null;
  const stillExists = liveSlots.some((slot) => slot.id === explicitSlotOverride);
  if (overrideSlotListVersion !== liveSlotListVersion && !stillExists) {
    return null;
  }
  return stillExists ? explicitSlotOverride : null;
};

export const pushSlotOverride = (
  state: DraftSlotOverrideState,
  nextSlotId: string,
  validExplicitOverride: string | null,
  liveSlotListVersion: string,
): DraftSlotOverrideState => ({
  explicitSlotOverride: nextSlotId,
  overrideSlotListVersion: liveSlotListVersion,
  undoOverrideStack: [...state.undoOverrideStack, validExplicitOverride],
});

export const popSlotOverride = (
  state: DraftSlotOverrideState,
): DraftSlotOverrideState | null => {
  if (state.undoOverrideStack.length === 0) return null;
  const previousOverride =
    state.undoOverrideStack[state.undoOverrideStack.length - 1] ?? null;
  return {
    explicitSlotOverride: previousOverride,
    overrideSlotListVersion: state.overrideSlotListVersion,
    undoOverrideStack: state.undoOverrideStack.slice(0, -1),
  };
};

export const mapDrinkFallbackPicks = (
  items: SearchFoodItem[],
  language: string,
): Datum[] =>
  items
    .filter((item) => isFoodAllowedForDrinkSearch(item))
    .map((item) => {
      const catInfo = getUsdaCategoryInfo(item.categoryId, language);
      return {
        id: item.id,
        name: localizeFoodDisplayName(item, language),
        name_en: item.name_en,
        name_ar: item.name_ar,
        carbohydrate: item.carbohydrate,
        protein: item.protein,
        fat: item.fat,
        energy: item.energy,
        image: item.image || "",
        categoryId: item.categoryId,
        category: catInfo.name,
        category_ar: catInfo.name_ar,
      };
    });

export const buildSelectedQuantityMap = (
  selectedItems: SelectedMealFood[],
): Map<string, number> => {
  const map = new Map<string, number>();
  for (const entry of selectedItems) {
    map.set(entry.food.id, entry.quantity);
  }
  return map;
};

export const buildExcludedCategoryKey = (ids: number[]): string =>
  ids
    .slice()
    .sort((a, b) => a - b)
    .join(",");

export const computeVisibleCategories = (
  categories: FoodCategoryFilterOption[],
  isDrinkMode: boolean,
): FoodCategoryFilterOption[] =>
  isDrinkMode
    ? categories.filter((c) => isCategoryRelevantForDrink(c.id))
    : categories;

export const computeAllCategoriesHidden = (
  visibleCategories: FoodCategoryFilterOption[],
  excludedCategoryIds: number[],
): boolean =>
  visibleCategories.length > 0 &&
  excludedCategoryIds.length >= visibleCategories.length;

export const computePaginationState = (params: {
  prevSignature: string;
  prevCount: number;
  filterSignature: string;
  pageSize: number;
  totalLoaded: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
}): { nextCount: number | null; shouldFetchNext: boolean } => {
  const {
    prevSignature,
    prevCount,
    filterSignature,
    pageSize,
    totalLoaded,
    hasNextPage,
    isFetchingNextPage,
  } = params;
  const currentDisplay = prevSignature === filterSignature ? prevCount : pageSize;
  if (currentDisplay < totalLoaded) {
    return {
      nextCount: Math.min(currentDisplay + pageSize, totalLoaded),
      shouldFetchNext: false,
    };
  }
  if (hasNextPage && !isFetchingNextPage) {
    return {
      nextCount: currentDisplay + pageSize,
      shouldFetchNext: true,
    };
  }
  return { nextCount: null, shouldFetchNext: false };
};

function buildDrinkFallbackRows(params: {
  isDrinkMode: boolean;
  drinkFallbackPicks: Datum[];
  excludedCategoryIds: number[];
  mealMeta: MealTimeMeta;
  t: TFunction;
}): FoodsListRow[] | null {
  const { isDrinkMode, drinkFallbackPicks, excludedCategoryIds, mealMeta, t } = params;
  if (!isDrinkMode || drinkFallbackPicks.length === 0) return null;
  const excludedSet = new Set(excludedCategoryIds);
  const filteredDrinks = drinkFallbackPicks.filter(
    (food) => food.categoryId === undefined || !excludedSet.has(food.categoryId),
  );
  if (filteredDrinks.length === 0) return null;
  const rows: FoodsListRow[] = [{
    type: "section",
    id: "section-drink-popular",
    title: t(mealMeta.preSearchTitleKey),
    subtitle: t(mealMeta.preSearchSubtitleKey),
    variant: "contextual",
  }];
  for (const food of filteredDrinks) {
    rows.push({ type: "food", id: `drink-popular-${food.id}`, food });
  }
  return rows;
}

function buildFallbackPopularRows(params: {
  groups: PreSearchFoodGroups;
  t: TFunction;
}): FoodsListRow[] {
  const { groups, t } = params;
  if (groups.fallback.length === 0) return [];
  const rows: FoodsListRow[] = [{
    type: "section",
    id: "section-popular",
    title: t("foods.preSearch.popularTitle"),
    subtitle: t("foods.preSearch.popularSubtitle"),
    variant: "popular",
  }];
  for (const food of groups.fallback) {
    rows.push({ type: "food", id: `popular-${food.id}`, food });
  }
  return rows;
}

function buildFallbackPreSearchRows(params: {
  groups: PreSearchFoodGroups;
  isDrinkMode: boolean;
  drinkFallbackPicks: Datum[];
  excludedCategoryIds: number[];
  mealMeta: MealTimeMeta;
  t: TFunction;
}): FoodsListRow[] {
  const drinkRows = buildDrinkFallbackRows(params);
  if (drinkRows) return drinkRows;
  return buildFallbackPopularRows({ groups: params.groups, t: params.t });
}

function buildGroupedHistoryRows(params: {
  items: PreSearchFoodGroups["group1"];
  id: string;
  title: string;
  subtitle: string;
  variant: "contextual" | "history";
  idPrefix: string;
  t: TFunction;
}): FoodsListRow[] {
  const { items, id, title, subtitle, variant, idPrefix, t } = params;
  if (items.length === 0) return [];
  const rows: FoodsListRow[] = [{ type: "section", id, title, subtitle, variant }];
  for (const item of items) {
    rows.push({
      type: "food",
      id: `${idPrefix}-${item.food.id}`,
      food: item.food,
      frequency: item.frequency,
    });
  }
  return rows;
}

export const buildPreSearchRows = (params: {
  groups: PreSearchFoodGroups;
  isDrinkMode: boolean;
  drinkFallbackPicks: Datum[];
  excludedCategoryIds: number[];
  mealMeta: MealTimeMeta;
  t: TFunction;
}): FoodsListRow[] => {
  const { groups, mealMeta, t } = params;
  if (groups.mode === "fallback") return buildFallbackPreSearchRows(params);
  return [
    ...buildGroupedHistoryRows({
      items: groups.group1,
      id: `section-contextual-${mealMeta.mealTime}`,
      title: t(mealMeta.preSearchTitleKey),
      subtitle: t(mealMeta.preSearchSubtitleKey),
      variant: "contextual",
      idPrefix: "group1",
      t,
    }),
    ...buildGroupedHistoryRows({
      items: groups.group2,
      id: "section-other-history",
      title: t("foods.preSearch.otherHistoryTitle"),
      subtitle: t("foods.preSearch.otherHistorySubtitle"),
      variant: "history",
      idPrefix: "group2",
      t,
    }),
  ];
};

export const buildDisplayedSearchRows = (params: {
  results: FoodType[];
  displayCount: number;
  t: TFunction;
}): FoodsListRow[] => {
  const { results, displayCount, t } = params;
  const visibleFoods = results.slice(0, displayCount);
  const hasHistoryMatches = visibleFoods.some((food) => food.fromHistory);
  if (!hasHistoryMatches) {
    return visibleFoods.map((food) => ({
      type: "food",
      id: food.id,
      food,
      frequency: food.historyFrequency,
    }));
  }

  const rows: FoodsListRow[] = [];
  let addedHistoryHeader = false;
  let addedCatalogHeader = false;

  for (const food of visibleFoods) {
    if (food.fromHistory && !addedHistoryHeader) {
      rows.push({
        type: "section",
        id: "section-search-history",
        title: t("foods.search.historySectionTitle"),
        subtitle: t("foods.search.historySectionSubtitle"),
        variant: "history",
      });
      addedHistoryHeader = true;
    } else if (!food.fromHistory && !addedCatalogHeader) {
      rows.push({
        type: "section",
        id: "section-search-catalog",
        title: t("foods.search.catalogSectionTitle"),
        subtitle: t("foods.search.catalogSectionSubtitle"),
        variant: "catalog",
      });
      addedCatalogHeader = true;
    }
    rows.push({
      type: "food",
      id: food.id,
      food,
      frequency: food.historyFrequency,
    });
  }

  return rows;
};

export interface MealDraftDerivationInput {
  nutritionState: NutritionSystemState;
  nutritionPlan: IntegratedNutritionPlan;
  targetDateKey: string;
  todayDateKey: string;
  liveSlots: MealSlotConfig[];
  liveSlotListVersion: string;
  dayMeals: Parameters<typeof buildLiveMealSnapshot>[0]["mealsBySlot"];
  waterMl: number;
  routingPrefs: MealRoutingPreferences;
  selectedItems: SelectedMealFood[];
  explicitSlotOverride: string | null;
  overrideSlotListVersion: string;
  isSupplementCategory: boolean;
  mealTime: MealTime;
  entryConsumedAt: Date;
  evaluatedNow: Date;
}

export interface DerivedMealDraftState {
  validExplicitOverride: string | null;
  primarySelectedKey: string | null;
  hasLearnedPrefForSelected: boolean;
  routingDecision: MealRoutingDecision | null;
  effectiveMealTime: MealTime;
  liveSnapshot: LiveMealSnapshot;
}

export const deriveMealDraftState = (
  input: MealDraftDerivationInput,
): DerivedMealDraftState => {
  const activeTargets = resolveActiveDailyTargets(
    input.nutritionState,
    input.nutritionPlan,
    input.targetDateKey,
  );
  const validExplicitOverride = resolveValidExplicitOverride({
    explicitSlotOverride: input.explicitSlotOverride,
    overrideSlotListVersion: input.overrideSlotListVersion,
    liveSlotListVersion: input.liveSlotListVersion,
    liveSlots: input.liveSlots,
  });

  const snapshotBase = {
    date: input.targetDateKey,
    todayDate: input.todayDateKey,
    dailyGoalKcal: activeTargets.targetCalories,
    liveSlots: input.liveSlots,
    mealsBySlot: input.dayMeals,
    preferences: input.routingPrefs,
    waterMl: input.waterMl,
    waterTargetMl: activeTargets.hydrationTargetMl,
    isDraft: true as const,
  };
  const baseLiveSnapshot = buildLiveMealSnapshot(snapshotBase);

  const primaryEntry = input.selectedItems[0] ?? null;
  const primarySelectedKey = primaryEntry
    ? normalizeItemKey(primaryEntry.food)
    : null;
  const hasLearnedPrefForSelected = Boolean(
    primarySelectedKey &&
      input.routingPrefs.learnedPreferences?.[primarySelectedKey],
  );

  const routingDecision =
    !input.isSupplementCategory && primaryEntry
      ? resolveTargetSlot({
          food: {
            ...primaryEntry.food,
            multiplier: primaryEntry.quantity,
          },
          liveSlots: baseLiveSnapshot.orderedSlots,
          slotBudgets: baseLiveSnapshot.slotBudgets,
          learnedPreferences: input.routingPrefs.learnedPreferences,
          explicitOverrideSlotId: validExplicitOverride,
          lastMainMealSlotId: input.mealTime,
          actualTimeIso: input.entryConsumedAt.toISOString(),
          now: input.evaluatedNow,
          offDayMode: baseLiveSnapshot.offDayMode,
          strictNoOverflow: baseLiveSnapshot.strictNoOverflow,
        })
      : null;

  const effectiveMealTime = (validExplicitOverride ??
    routingDecision?.destinationSlot ??
    input.mealTime) as MealTime;

  const liveSnapshot = routingDecision
    ? buildLiveMealSnapshot({ ...snapshotBase, routingPreview: routingDecision })
    : baseLiveSnapshot;

  return {
    validExplicitOverride,
    primarySelectedKey,
    hasLearnedPrefForSelected,
    routingDecision,
    effectiveMealTime,
    liveSnapshot,
  };
};

export type MealDraftValidationResult =
  | { ok: true }
  | { ok: false; reason: "empty" | "pending" };

export const validateMealSaveDraft = (
  selectedItems: SelectedMealFood[],
  isPending: boolean,
): MealDraftValidationResult => {
  if (selectedItems.length === 0) {
    return { ok: false, reason: "empty" };
  }
  if (isPending) {
    return { ok: false, reason: "pending" };
  }
  return { ok: true };
};

export interface CommitMealDraftPayload {
  day: string;
  date: Date;
  consumedAt: string;
  timezone?: string;
  utcOffsetMinutes?: number;
}

export interface CommittedMealDraftSummary {
  historicalSnapshot: {
    date: string;
    dailyGoalKcal: number;
    slotTargets: Record<string, number>;
    snapshotVersion: string;
    capturedAt: string;
    isLocked: boolean;
  };
  routingRecords: {
    itemKey: string;
    slotId: MealTime;
    timestampMs: number;
    servingBucket: ReturnType<typeof inferServingBucket>;
    isPostSaveEdit: false;
  }[];
  insertPayload: {
    foods: FoodToInsert[];
    mealTime: MealTime;
    date: Date;
    consumedAt: string;
    timezone?: string;
    utcOffsetMinutes?: number;
  };
}

export const buildCommitMealDraftSummary = (params: {
  selectedItems: SelectedMealFood[];
  effectiveMealTime: MealTime;
  liveSnapshot: LiveMealSnapshot;
  payload: CommitMealDraftPayload;
  todayDateKey: string;
  nowIso: string;
}): CommittedMealDraftSummary => {
  const {
    selectedItems,
    effectiveMealTime,
    liveSnapshot,
    payload,
    todayDateKey,
    nowIso,
  } = params;

  const slotTargets: Record<string, number> = {};
  for (const budget of liveSnapshot.slotBudgets) {
    slotTargets[budget.slotId] = budget.target;
  }

  const tsMs = payload.date.getTime();
  const routingRecords: CommittedMealDraftSummary["routingRecords"] = [];
  const foods: FoodToInsert[] = [];

  for (const entry of selectedItems) {
    foods.push({ id: entry.food.id, multiplier: entry.quantity });
    const itemKey = normalizeItemKey(entry.food);
    if (itemKey) {
      routingRecords.push({
        itemKey,
        slotId: effectiveMealTime,
        timestampMs: tsMs,
        servingBucket: inferServingBucket(entry.quantity, entry.food.energy),
        isPostSaveEdit: false,
      });
    }
  }

  return {
    historicalSnapshot: {
      date: payload.day,
      dailyGoalKcal: liveSnapshot.referenceGoalKcal,
      slotTargets,
      snapshotVersion: liveSnapshot.snapshotVersion,
      capturedAt: nowIso,
      isLocked: payload.day < todayDateKey,
    },
    routingRecords,
    insertPayload: {
      foods,
      mealTime: effectiveMealTime,
      date: payload.date,
      consumedAt: payload.consumedAt,
      timezone: payload.timezone,
      utcOffsetMinutes: payload.utcOffsetMinutes,
    },
  };
};
