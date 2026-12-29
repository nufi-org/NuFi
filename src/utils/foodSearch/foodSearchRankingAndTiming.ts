import { resolveRecordConsumedDay } from "../consumedAt";
import {
  damerauLevenshtein,
  foldSimilarLetters,
  normalizeSearchText,
} from "../foodSearchEngine";

export const DEFAULT_TIME_WINDOW_MINUTES = 180;

export interface FoodTimeReference {
  referenceDate: Date;
  timeZoneKey?: string;
}

export interface TimingHistoryRecord {
  foodId: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: readonly string[];
  timestamp: string;
  day: string;
  mealOrder: number;
  mealTime?: string;
}

const VALID_EXPLICIT_MEAL_TIMES = new Set([
  "breakfast",
  "lunch",
  "dinner",
  "meal_4",
  "meal_5",
  "meal_6",
  "snack",
  "quick_meal",
  "pre_workout",
  "post_workout",
  "drink",
]);

const EXPLICIT_MEAL_ORDER_MAP: Readonly<Record<string, number>> = {
  breakfast: 1,
  lunch: 2,
  dinner: 3,
  meal_4: 4,
  meal_5: 5,
  meal_6: 6,
};

const hasDateParts = ({
  year,
  month,
  day,
}: {
  year: string | undefined;
  month: string | undefined;
  day: string | undefined;
}): boolean => {
  if (!year) return false;
  if (!month) return false;
  return Boolean(day);
};

const formatTimeZoneDateKey = ({
  date,
  timeZoneKey,
}: {
  date: Date;
  timeZoneKey: string;
}): string | undefined => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZoneKey,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (!hasDateParts({ year, month, day })) return undefined;
    return `${year}-${month}-${day}`;
  } catch {
    return undefined;
  }
};

export const localDateKey = (
  date: Date,
  timeZoneKey?: string,
): string => {
  if (timeZoneKey) {
    const formatted = formatTimeZoneDateKey({ date, timeZoneKey });
    if (formatted) return formatted;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const isWithinLocalTimeWindow = (
  entryTimestamp: string | Date,
  now: Date,
  windowHours = 3,
): boolean => {
  const entryDate =
    entryTimestamp instanceof Date ? entryTimestamp : new Date(entryTimestamp);
  if (!Number.isFinite(entryDate.getTime()) || !Number.isFinite(now.getTime())) {
    return false;
  }
  const entryMinutes = entryDate.getHours() * 60 + entryDate.getMinutes();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const diffMinutes = Math.abs(nowMinutes - entryMinutes);
  const circularDiff = Math.min(diffMinutes, 1440 - diffMinutes);
  return circularDiff <= Math.round(windowHours * 60);
};

const isValidDate = (value: Date | undefined): value is Date => {
  if (!(value instanceof Date)) return false;
  return Number.isFinite(value.getTime());
};

const isLocalMidnight = ({ date }: { date: Date }): boolean => {
  if (date.getHours() !== 0) return false;
  if (date.getMinutes() !== 0) return false;
  if (date.getSeconds() !== 0) return false;
  return date.getMilliseconds() === 0;
};

const isUtcMidnight = ({ date }: { date: Date }): boolean => {
  if (date.getUTCHours() !== 0) return false;
  if (date.getUTCMinutes() !== 0) return false;
  if (date.getUTCSeconds() !== 0) return false;
  return date.getUTCMilliseconds() === 0;
};

export const resolveLogTimestamp = (date: Date, loggedAt?: Date): Date => {
  if (isValidDate(loggedAt)) {
    return loggedAt;
  }
  const localMidnight = isLocalMidnight({ date });
  const utcMidnight = isUtcMidnight({ date });
  if (!localMidnight && !utcMidnight) {
    return date;
  }

  const now = new Date();
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds(),
  );
};

export const computeMealOrderForDay = (
  meals: {
    day?: string;
    createdAt?: string;
    loggedAt?: string;
    consumedAt?: string;
    timezone?: string;
    utcOffsetMinutes?: number;
    mealTime?: string;
  }[],
  day: string,
): number => {
  const countOnDay = meals.filter(
    (meal) =>
      meal.mealTime !== "supplements" && resolveRecordConsumedDay(meal) === day,
  ).length;
  return countOnDay + 1;
};

export const normalizeExplicitMealTime = (
  mealTime?: string,
): string | undefined =>
  mealTime && VALID_EXPLICIT_MEAL_TIMES.has(mealTime) ? mealTime : undefined;

const resolveTimeReference = ({
  timeRef,
}: {
  timeRef: FoodTimeReference | Date;
}): FoodTimeReference =>
  timeRef instanceof Date ? { referenceDate: timeRef } : timeRef;

const collectTodayMealStats = ({
  entries,
  todayKey,
}: {
  entries: readonly Pick<TimingHistoryRecord, "day" | "mealOrder" | "timestamp">[];
  todayKey: string;
}): { maxOrderToday: number; distinctTimestamps: Set<string> } => {
  let maxOrderToday = 0;
  const distinctTimestamps = new Set<string>();
  for (const entry of entries) {
    if (entry.day !== todayKey) continue;
    if (
      typeof entry.mealOrder === "number" &&
      entry.mealOrder > maxOrderToday
    ) {
      maxOrderToday = entry.mealOrder;
    }
    distinctTimestamps.add(entry.timestamp);
  }
  return { maxOrderToday, distinctTimestamps };
};

const resolveExplicitMealOrder = ({
  explicitMealTime,
}: {
  explicitMealTime?: string;
}): number | null => {
  if (!explicitMealTime) return null;
  const mapped = EXPLICIT_MEAL_ORDER_MAP[explicitMealTime];
  return mapped ?? null;
};

export const computeCurrentMealOrder = (
  entries: readonly Pick<TimingHistoryRecord, "day" | "mealOrder" | "timestamp">[],
  timeRef: FoodTimeReference | Date,
  explicitMealTime?: string,
): number => {
  const ref = resolveTimeReference({ timeRef });
  const todayKey = localDateKey(ref.referenceDate, ref.timeZoneKey);
  const { maxOrderToday, distinctTimestamps } = collectTodayMealStats({
    entries,
    todayKey,
  });

  if (maxOrderToday > 0 || distinctTimestamps.size > 0) {
    return Math.max(maxOrderToday, distinctTimestamps.size) + 1;
  }
  const explicitOrder = resolveExplicitMealOrder({ explicitMealTime });
  return explicitOrder ?? 1;
};

export const matchesMealContext = ({
  entry,
  explicitMealTime,
  currentMealOrder,
}: {
  entry: Pick<TimingHistoryRecord, "mealTime" | "mealOrder">;
  explicitMealTime?: string;
  currentMealOrder: number;
}): boolean => {
  if (explicitMealTime && entry.mealTime) {
    return entry.mealTime === explicitMealTime;
  }
  return entry.mealOrder === currentMealOrder;
};

export const isOrderedSubsequence = (
  needle: string,
  haystack: string,
): boolean => {
  if (!needle || needle.length > haystack.length) return false;
  if (needle.length >= 3 && needle[0] !== haystack[0]) return false;
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (needle[ni] === haystack[hi]) ni++;
  }
  return ni === needle.length;
};

const matchesTokenDirectional = ({
  queryPart,
  targetPart,
}: {
  queryPart: string;
  targetPart: string;
}): boolean => {
  if (targetPart.includes(queryPart)) return true;
  if (targetPart.length < 3) return false;
  return queryPart.includes(targetPart);
};

const isWithinEditDistance = ({
  qFold,
  tFold,
}: {
  qFold: string;
  tFold: string;
}): boolean => {
  const maxLen = Math.max(qFold.length, tFold.length);
  const maxDist = qFold.length <= 4 ? 1 : maxLen <= 7 ? 2 : 3;
  return damerauLevenshtein(qFold, tFold, maxDist) <= maxDist;
};

const tokenPairMatches = ({
  qToken,
  qFold,
  tNorm,
  tFold,
}: {
  qToken: string;
  qFold: string;
  tNorm: string;
  tFold: string;
}): boolean => {
  if (matchesTokenDirectional({ queryPart: qToken, targetPart: tNorm })) {
    return true;
  }
  if (matchesTokenDirectional({ queryPart: qFold, targetPart: tFold })) {
    return true;
  }
  if (qFold.length >= 3 && isOrderedSubsequence(qFold, tFold)) {
    return true;
  }
  return isWithinEditDistance({ qFold, tFold });
};

function tokenMatchesTarget({
  qToken,
  qFold,
  targetTokens,
  foldedTargets,
}: {
  qToken: string;
  qFold: string;
  targetTokens: readonly string[];
  foldedTargets: readonly string[];
}): boolean {
  for (let i = 0; i < targetTokens.length; i++) {
    if (
      tokenPairMatches({
        qToken,
        qFold,
        tNorm: targetTokens[i],
        tFold: foldedTargets[i],
      })
    ) {
      return true;
    }
  }
  return false;
}

export const matchesHistoryQuery = (
  entry: Pick<TimingHistoryRecord, "name" | "name_en" | "name_ar" | "aliases">,
  normQuery: string,
): boolean => {
  const searchable = normalizeSearchText(
    `${entry.name} ${entry.name_en ?? ""} ${entry.name_ar ?? ""} ${(entry.aliases ?? []).join(" ")}`,
  );
  if (!searchable) return false;
  if (searchable.includes(normQuery)) return true;

  const queryTokens = normQuery.split(" ").filter(Boolean);
  const targetTokens = searchable.split(" ").filter(Boolean);
  if (queryTokens.length === 0 || targetTokens.length === 0) return false;

  const foldedTargets = targetTokens.map((tok) => foldSimilarLetters(tok));
  return queryTokens.every((qToken) => {
    const qFold = foldSimilarLetters(qToken);
    return tokenMatchesTarget({
      qToken,
      qFold,
      targetTokens,
      foldedTargets,
    });
  });
};

export interface RankedHistoryBucket<T extends TimingHistoryRecord> {
  latest: T;
  totalCount: number;
  tier1Count: number;
  timeWindowCount: number;
  sameMealCount: number;
}

const resolveBucketTier = ({
  tier1Count,
  timeWindowCount,
  sameMealCount,
}: {
  tier1Count: number;
  timeWindowCount: number;
  sameMealCount: number;
}): 1 | 2 | 3 => {
  if (tier1Count > 0) return 1;
  if (timeWindowCount > 0 || sameMealCount > 0) return 2;
  return 3;
};

const resolveTier2SubRank = ({
  timeWindowCount,
  sameMealCount,
}: {
  timeWindowCount: number;
  sameMealCount: number;
}): number => {
  if (timeWindowCount > 0) return 2;
  if (sameMealCount > 0) return 1;
  return 0;
};

const resolveSortFrequency = ({
  tier,
  tier1Count,
  totalCount,
}: {
  tier: 1 | 2 | 3;
  tier1Count: number;
  totalCount: number;
}): number => (tier === 1 ? tier1Count : totalCount);

const resolveRankedBucket = <T extends TimingHistoryRecord>({
  group,
}: {
  group: RankedHistoryBucket<T>;
}): {
  group: RankedHistoryBucket<T>;
  tier: 1 | 2 | 3;
  tier2SubRank: number;
  sortFrequency: number;
} => {
  const tier = resolveBucketTier({
    tier1Count: group.tier1Count,
    timeWindowCount: group.timeWindowCount,
    sameMealCount: group.sameMealCount,
  });
  return {
    group,
    tier,
    tier2SubRank: resolveTier2SubRank({
      timeWindowCount: group.timeWindowCount,
      sameMealCount: group.sameMealCount,
    }),
    sortFrequency: resolveSortFrequency({
      tier,
      tier1Count: group.tier1Count,
      totalCount: group.totalCount,
    }),
  };
};

const compareRankedBuckets = <T extends TimingHistoryRecord>(
  a: {
    group: RankedHistoryBucket<T>;
    tier: 1 | 2 | 3;
    tier2SubRank: number;
    sortFrequency: number;
  },
  b: {
    group: RankedHistoryBucket<T>;
    tier: 1 | 2 | 3;
    tier2SubRank: number;
    sortFrequency: number;
  },
): number =>
  a.tier - b.tier ||
  b.tier2SubRank - a.tier2SubRank ||
  b.sortFrequency - a.sortFrequency ||
  b.group.totalCount - a.group.totalCount ||
  b.group.latest.timestamp.localeCompare(a.group.latest.timestamp);

export function rankHistoryBuckets<T extends TimingHistoryRecord>(
  buckets: Iterable<RankedHistoryBucket<T>>,
): {
  group: RankedHistoryBucket<T>;
  tier: 1 | 2 | 3;
  tier2SubRank: number;
  sortFrequency: number;
}[] {
  return Array.from(buckets)
    .map((group) => resolveRankedBucket({ group }))
    .sort(compareRankedBuckets);
}
