import type { FoodSearchIndex, SearchableFoodInput } from "./indexBuilder";

export type SearchItemType = "food" | "drink";

export const inferSearchItemType = (
  item: Pick<SearchableFoodInput, "id" | "categoryId" | "itemType">,
): SearchItemType => {
  if (item.itemType === "drink" || item.itemType === "food") return item.itemType;
  if (item.id.startsWith("custom-drink-")) return "drink";
  if (item.id.startsWith("custom-meal-")) return "food";
  return item.categoryId === 14 ? "drink" : "food";
};

interface SearchIndexAuxiliary {
  sortedTokenMeta: FoodSearchIndex["tokenMeta"];
  substringBuckets: Map<string, FoodSearchIndex["tokenMeta"]>;
  fuzzyBucketsByScriptLength: Map<string, FoodSearchIndex["tokenMeta"]>;
  entryKeyTypes: Map<string, SearchItemType>;
}

type TokenMetaList = FoodSearchIndex["tokenMeta"];

const searchIndexAuxCache = new WeakMap<FoodSearchIndex, SearchIndexAuxiliary>();

const compareTokenMeta = (
  left: TokenMetaList[number],
  right: TokenMetaList[number],
): number => {
  if (left.token < right.token) return -1;
  if (left.token > right.token) return 1;
  return 0;
};

const appendBucketValue = <T>(
  buckets: Map<string, T[]>,
  key: string,
  value: T,
): void => {
  const bucket = buckets.get(key);
  if (bucket) {
    bucket.push(value);
    return;
  }
  buckets.set(key, [value]);
};

const appendFuzzyBucket = (
  buckets: Map<string, TokenMetaList>,
  vocabMeta: TokenMetaList[number],
): void => {
  const scriptKey = `${vocabMeta.isArabic ? "ar" : "latin"}:${vocabMeta.alStripped.length}`;
  appendBucketValue(buckets, scriptKey, vocabMeta);
};

const appendSubstringBuckets = (
  buckets: Map<string, TokenMetaList>,
  vocabMeta: TokenMetaList[number],
): void => {
  if (vocabMeta.token.length < 3) return;
  const seenTrigrams = new Set<string>();
  for (let start = 0; start <= vocabMeta.token.length - 3; start++) {
    const trigram = vocabMeta.token.slice(start, start + 3);
    if (seenTrigrams.has(trigram)) continue;
    seenTrigrams.add(trigram);
    appendBucketValue(buckets, trigram, vocabMeta);
  }
};

const buildEntryKeyTypes = (
  entries: FoodSearchIndex["entries"],
): Map<string, SearchItemType> => {
  const entryKeyTypes = new Map<string, SearchItemType>();
  for (const entry of entries) {
    const itemType = inferSearchItemType(entry.raw);
    entryKeyTypes.set(`${itemType}:${entry.raw.id}`, itemType);
  }
  return entryKeyTypes;
};

const buildSearchIndexAuxiliary = (
  index: FoodSearchIndex,
): SearchIndexAuxiliary => {
  const sortedTokenMeta = [...index.tokenMeta].sort(compareTokenMeta);
  const substringBuckets = new Map<string, TokenMetaList>();
  const fuzzyBucketsByScriptLength = new Map<string, TokenMetaList>();
  for (const vocabMeta of index.tokenMeta) {
    appendFuzzyBucket(fuzzyBucketsByScriptLength, vocabMeta);
    appendSubstringBuckets(substringBuckets, vocabMeta);
  }
  return {
    sortedTokenMeta,
    substringBuckets,
    fuzzyBucketsByScriptLength,
    entryKeyTypes: buildEntryKeyTypes(index.entries),
  };
};

export const getSearchIndexAuxiliary = (
  index: FoodSearchIndex,
): SearchIndexAuxiliary => {
  let auxiliary = searchIndexAuxCache.get(index);
  if (!auxiliary) {
    auxiliary = buildSearchIndexAuxiliary(index);
    searchIndexAuxCache.set(index, auxiliary);
  }
  return auxiliary;
};
