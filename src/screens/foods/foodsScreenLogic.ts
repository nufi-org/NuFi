import type { TFunction } from "i18next";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { getPreSearchFoodGroups } from "@/src/utils/foodSearchHistory";

export type FoodsListRow =
  | {
      type: "section";
      id: string;
      title: string;
      subtitle: string;
      variant: "contextual" | "history" | "popular" | "catalog";
    }
  | {
      type: "food";
      id: string;
      food: Datum;
      frequency?: number;
    };

type PreSearchGroups = ReturnType<typeof getPreSearchFoodGroups>;

const buildPopularRows = (
  foods: Datum[],
  t: TFunction,
): FoodsListRow[] => {
  if (foods.length === 0) return [];
  const rows: FoodsListRow[] = [
    {
      type: "section",
      id: "section-popular",
      title: t("foods.preSearch.popularTitle"),
      subtitle: t("foods.preSearch.popularSubtitle"),
      variant: "popular",
    },
  ];
  for (const food of foods) {
    rows.push({ type: "food", id: `popular-${food.id}`, food });
  }
  return rows;
};

const buildHistoryItemRows = ({
  items,
  idPrefix,
  t,
  section,
}: {
  items: PreSearchGroups["group1"];
  idPrefix: string;
  t: TFunction;
  section: Extract<FoodsListRow, { type: "section" }>;
}): FoodsListRow[] => {
  if (items.length === 0) return [];
  const rows: FoodsListRow[] = [section];
  for (const item of items) {
    rows.push({
      type: "food",
      id: `${idPrefix}-${item.food.id}`,
      food: item.food,
      frequency: item.frequency,
    });
  }
  return rows;
};

const buildContextualRows = (
  groups: PreSearchGroups,
  t: TFunction,
): FoodsListRow[] =>
  buildHistoryItemRows({
    items: groups.group1,
    idPrefix: "group1",
    t,
    section: {
      type: "section",
      id: `section-contextual-${groups.currentMealOrder}`,
      title: t("foods.preSearch.contextualTitle", {
        mealOrder: groups.currentMealOrder,
      }),
      subtitle: t("foods.preSearch.contextualSubtitle"),
      variant: "contextual",
    },
  });

const buildOtherHistoryRows = (
  groups: PreSearchGroups,
  t: TFunction,
): FoodsListRow[] =>
  buildHistoryItemRows({
    items: groups.group2,
    idPrefix: "group2",
    t,
    section: {
      type: "section",
      id: "section-other-history",
      title: t("foods.preSearch.otherHistoryTitle"),
      subtitle: t("foods.preSearch.otherHistorySubtitle"),
      variant: "history",
    },
  });

export const buildPreSearchRows = (params: {
  isPreSearchMode: boolean;
  evaluatedNow: Date;
  language: string;
  excludedCategoryIds: number[];
  t: TFunction;
}): FoodsListRow[] => {
  if (!params.isPreSearchMode) return [];
  const groups = getPreSearchFoodGroups({
    now: params.evaluatedNow,
    language: params.language,
    excludedCategoryIds: params.excludedCategoryIds,
  });
  if (groups.mode === "fallback") {
    return buildPopularRows(groups.fallback, params.t);
  }
  return [
    ...buildContextualRows(groups, params.t),
    ...buildOtherHistoryRows(groups, params.t),
  ];
};

const buildFoodRow = (food: Datum): FoodsListRow => ({
  type: "food",
  id: food.id,
  food,
  frequency: food.historyFrequency,
});

const buildGroupedSearchRows = (
  visibleFoods: Datum[],
  t: TFunction,
): FoodsListRow[] => {
  const rows: FoodsListRow[] = [];
  let addedHistoryHeader = false;
  let addedCatalogHeader = false;
  for (const food of visibleFoods) {
    if (food.fromHistory) {
      if (!addedHistoryHeader) {
        rows.push({
          type: "section",
          id: "section-search-history",
          title: t("foods.search.historySectionTitle"),
          subtitle: t("foods.search.historySectionSubtitle"),
          variant: "history",
        });
        addedHistoryHeader = true;
      }
    } else if (!addedCatalogHeader) {
      rows.push({
        type: "section",
        id: "section-search-catalog",
        title: t("foods.search.catalogSectionTitle"),
        subtitle: t("foods.search.catalogSectionSubtitle"),
        variant: "catalog",
      });
      addedCatalogHeader = true;
    }
    rows.push(buildFoodRow(food));
  }
  return rows;
};

export const buildDisplayedSearchRows = (params: {
  isPreSearchMode: boolean;
  results: Datum[];
  displayCount: number;
  t: TFunction;
}): FoodsListRow[] => {
  if (params.isPreSearchMode) return [];
  const visibleFoods = params.results.slice(0, params.displayCount);
  if (!visibleFoods.some((food) => food.fromHistory)) {
    return visibleFoods.map(buildFoodRow);
  }
  return buildGroupedSearchRows(visibleFoods, params.t);
};

const sectionRowsAreEquivalent = (
  previous: Extract<FoodsListRow, { type: "section" }>,
  next: Extract<FoodsListRow, { type: "section" }>,
): boolean => {
  if (previous.title !== next.title) return false;
  if (previous.subtitle !== next.subtitle) return false;
  return previous.variant === next.variant;
};

const foodRowsAreEquivalent = (
  previous: Extract<FoodsListRow, { type: "food" }>,
  next: Extract<FoodsListRow, { type: "food" }>,
): boolean => {
  if (previous.food !== next.food) return false;
  return previous.frequency === next.frequency;
};

const rowsAreEquivalent = (
  previous: FoodsListRow,
  next: FoodsListRow,
): boolean => {
  if (previous.type !== next.type) return false;
  if (previous.id !== next.id) return false;
  if (previous.type === "section") {
    if (next.type !== "section") return false;
    return sectionRowsAreEquivalent(previous, next);
  }
  if (next.type !== "food") return false;
  return foodRowsAreEquivalent(previous, next);
};

export const reuseFoodsListRows = (
  previous: readonly FoodsListRow[],
  next: FoodsListRow[],
): FoodsListRow[] => {
  if (previous.length === 0) return next;
  const previousById = new Map(previous.map((row) => [row.id, row]));
  let changed = previous.length !== next.length;
  const merged = next.map((row, index) => {
    const cached = previousById.get(row.id);
    if (cached && rowsAreEquivalent(cached, row)) {
      if (!changed && previous[index] !== cached) changed = true;
      return cached;
    }
    changed = true;
    return row;
  });
  return changed ? merged : previous as FoodsListRow[];
};

export const parseCameraResults = (
  resultsFromCamera?: string,
): unknown => {
  if (typeof resultsFromCamera !== "string") return undefined;
  if (resultsFromCamera.length === 0) return undefined;
  try {
    return JSON.parse(resultsFromCamera);
  } catch {
    return undefined;
  }
};

const hasText = (value: string): boolean => value.trim().length > 0;

const hasActiveSearchQuery = (
  searchTerm: string,
  debouncedSearchTerm: string,
): boolean => {
  if (!hasText(searchTerm)) return false;
  return hasText(debouncedSearchTerm);
};

export const resolvePreSearchMode = (params: {
  hasCameraResults: boolean;
  searchTerm: string;
  debouncedSearchTerm: string;
}): boolean => {
  if (params.hasCameraResults) return false;
  return !hasActiveSearchQuery(params.searchTerm, params.debouncedSearchTerm);
};

export const resolveExcludedCategoryKey = (ids: number[]): string =>
  ids
    .slice()
    .sort((a, b) => a - b)
    .join(",");

export const resolveUpdatedLayoutHeight = (
  nextHeight: number,
  currentHeight: number,
): number => {
  if (nextHeight <= 0) return currentHeight;
  if (Math.abs(nextHeight - currentHeight) < 2) return currentHeight;
  return nextHeight;
};

export const resolveFoodsResultsHeight = (params: {
  isCustomizeMode: boolean;
  containerHeight: number;
  searchBarHeight: number;
  windowHeight: number;
  responsiveSize: (size: number, options: { min: number; max: number }) => number;
}): number => {
  if (params.isCustomizeMode) {
    return params.responsiveSize(300, { min: 240, max: 380 });
  }
  const effectiveContainer =
    params.containerHeight > 0
      ? params.containerHeight
      : Math.max(360, Math.round(params.windowHeight * 0.78));
  return Math.max(260, effectiveContainer - params.searchBarHeight);
};

export const resolveAllCategoriesHidden = (
  categoryCount: number,
  excludedCount: number,
): boolean => {
  if (categoryCount <= 0) return false;
  return excludedCount >= categoryCount;
};
