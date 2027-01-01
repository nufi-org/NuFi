import rawCatalog from "./catalogData.json";

export type DishCatalogBadgeCode =
  | "under_review"
  | "unconfirmed_single_source"
  | "unverified_source";

export type DishCatalogFilter = "all" | DishCatalogBadgeCode;

export interface DishCatalogItem {
  dishId: number;
  canonicalKey: string;
  englishName: string;
  arabicName: string;
  arabicNameStatus: string;
  missingSecondSource: boolean;
  badgeCode: DishCatalogBadgeCode | null;
  reasonCode: DishCatalogBadgeCode | null;
  parentEnglishName: string | null;
  parentArabicName: string | null;
  recordKind: "full" | "catalog";
}

const BADGE_CODES: readonly DishCatalogBadgeCode[] = [
  "under_review",
  "unconfirmed_single_source",
  "unverified_source",
];

const isBadgeCode = (value: string): value is DishCatalogBadgeCode =>
  BADGE_CODES.includes(value as DishCatalogBadgeCode);

const normalizeBadgeCode = (
  value: string | null,
): DishCatalogBadgeCode | null => {
  if (value === null) return null;
  if (isBadgeCode(value)) return value;
  throw new Error(`Unsupported dish catalog badge code: ${value}`);
};

const normalizeRecordKind = (value: string): "full" | "catalog" => {
  if (value === "full" || value === "catalog") return value;
  throw new Error(`Unsupported dish catalog record kind: ${value}`);
};

export const dishCatalogItems: DishCatalogItem[] = rawCatalog.map((item) => {
  const badgeCode = normalizeBadgeCode(item.badgeCode);
  const reasonCode = normalizeBadgeCode(item.reasonCode);
  if (badgeCode !== reasonCode) {
    throw new Error(`Dish catalog badge reference mismatch: ${item.canonicalKey}`);
  }
  return {
    dishId: item.dishId,
    canonicalKey: item.canonicalKey,
    englishName: item.englishName,
    arabicName: item.arabicName,
    arabicNameStatus: item.arabicNameStatus,
    missingSecondSource: item.missingSecondSource,
    badgeCode,
    reasonCode,
    parentEnglishName: item.parentEnglishName,
    parentArabicName: item.parentArabicName,
    recordKind: normalizeRecordKind(item.recordKind),
  };
});

export const getDishCatalogName = (
  item: DishCatalogItem,
  isArabic: boolean,
): string => (isArabic ? item.arabicName || item.englishName : item.englishName);

export const filterAndSortDishCatalog = (
  items: readonly DishCatalogItem[],
  filter: DishCatalogFilter,
  isArabic: boolean,
): DishCatalogItem[] =>
  items
    .filter((item) => filter === "all" || item.badgeCode === filter)
    .slice()
    .sort((left, right) =>
      getDishCatalogName(left, isArabic).localeCompare(
        getDishCatalogName(right, isArabic),
        isArabic ? "ar" : "en",
      ),
    );

export const getMissingSecondSourceDishCatalogItems = (
  searchTerm: string,
  isArabic: boolean,
): DishCatalogItem[] => {
  const normalizedQuery = searchTerm.trim().normalize("NFKC").toLocaleLowerCase();
  return dishCatalogItems
    .filter((item) => {
      if (!item.missingSecondSource) return false;
      if (!normalizedQuery) return true;
      return [item.englishName, item.arabicName].some((name) =>
        name.normalize("NFKC").toLocaleLowerCase().includes(normalizedQuery),
      );
    })
    .sort((left, right) =>
      getDishCatalogName(left, isArabic).localeCompare(
        getDishCatalogName(right, isArabic),
        isArabic ? "ar" : "en",
      ),
    );
};

export const findDishCatalogItem = (
  dishId: string | string[] | undefined,
): DishCatalogItem | undefined => {
  if (typeof dishId !== "string" || !/^\d+$/.test(dishId)) return undefined;
  const parsedId = Number(dishId);
  if (!Number.isSafeInteger(parsedId)) return undefined;
  return dishCatalogItems.find((item) => item.dishId === parsedId);
};

export const getDishCatalogBadgeKeys = (
  code: DishCatalogBadgeCode,
) => {
  switch (code) {
    case "under_review":
      return {
        label: "dishCatalog.badges.underReview.label",
        reason: "dishCatalog.badges.underReview.reason",
      } as const;
    case "unconfirmed_single_source":
      return {
        label: "dishCatalog.badges.unconfirmedSingleSource.label",
        reason: "dishCatalog.badges.unconfirmedSingleSource.reason",
      } as const;
    case "unverified_source":
      return {
        label: "dishCatalog.badges.unverifiedSource.label",
        reason: "dishCatalog.badges.unverifiedSource.reason",
      } as const;
  }
};
