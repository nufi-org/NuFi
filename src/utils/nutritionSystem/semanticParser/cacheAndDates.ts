import type { SemanticParseResult } from "./lexiconAndNormalization";

export const MAX_PARSER_CACHE_SIZE = 250;

export const formatLocalIsoDate = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const parserCache = new Map<string, SemanticParseResult>();
let parserCacheHits = 0;
let parserCacheMisses = 0;

export const clearSemanticParserCache = (): void => {
  parserCache.clear();
  parserCacheHits = 0;
  parserCacheMisses = 0;
};

export const getSemanticParserCacheStats = (): {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
} => ({
  size: parserCache.size,
  maxSize: MAX_PARSER_CACHE_SIZE,
  hits: parserCacheHits,
  misses: parserCacheMisses,
});

export const getCachedParseResult = (
  key: string,
  rawText: string,
): SemanticParseResult | null => {
  const cached = parserCache.get(key);
  if (!cached) {
    parserCacheMisses += 1;
    return null;
  }
  parserCacheHits += 1;
  parserCache.delete(key);
  parserCache.set(key, cached);
  return {
    ...cached,
    raw_text: rawText,
    cacheHit: true,
  };
};

export const setBoundedCache = (key: string, value: SemanticParseResult): void => {
  if (parserCache.has(key)) {
    parserCache.delete(key);
  } else if (parserCache.size >= MAX_PARSER_CACHE_SIZE) {
    const oldestKey = parserCache.keys().next().value;
    if (oldestKey !== undefined) parserCache.delete(oldestKey);
  }
  parserCache.set(key, value);
};
