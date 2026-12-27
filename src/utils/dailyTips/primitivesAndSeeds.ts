import type { Food } from "@/src/screens/home/types";
import type { TimeOfDayPhase } from "@/src/utils/aiRecommendations/types";
import type { PersonalizedDailyTip } from "./types";

export const MAX_DEFAULT_TIPS = 5;

export const getFoodText = (food: Food): string =>
  [
    food.name ?? "",
    food.name_en ?? "",
    food.name_ar ?? "",
    food.foodName ?? "",
    food.main_food_description ?? "",
    food.main_food_description_ar ?? "",
    food.category_description ?? "",
  ]
    .join(" ")
    .toLowerCase();

export const hashDateSeed = (dateIso: string): number => {
  let hash = 0;
  for (let i = 0; i < dateIso.length; i += 1) {
    hash = Math.trunc(hash * 31 + dateIso.charCodeAt(i));
  }
  return Math.abs(hash);
};

export const getOptionalNumber = (food: Food, key: string): number => {
  const val = (food as unknown as Record<string, unknown>)[key];
  const n = Number(val ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const round1 = (val: number): number => Math.round(val * 10) / 10;

export const phaseWeight = (
  currentPhase: TimeOfDayPhase,
  preferred: readonly TimeOfDayPhase[],
): number => {
  if (currentPhase === "past_day") return 0;
  return preferred.includes(currentPhase) ? 16 : 0;
};

export const phaseBoost = (
  phase: TimeOfDayPhase,
  preferred: readonly TimeOfDayPhase[],
  bonus = 10,
): number => {
  if (phase === "past_day") return 0;
  return preferred.includes(phase) ? bonus : 0;
};

const rotationScore = (id: string, cleanDate: string, seed: number): number =>
  (hashDateSeed(`${id}:${cleanDate}`) + seed) % 97;

export const rankAndDeduplicateTips = (
  candidates: readonly PersonalizedDailyTip[],
  cleanDate: string,
  seed: number,
  retiredSet: ReadonlySet<string>,
): PersonalizedDailyTip[] => {
  const ranked = [...candidates].sort((a, b) => {
    const diff = b.priorityScore - a.priorityScore;
    if (Math.abs(diff) > 3) return diff;
    const hashA = rotationScore(a.id, cleanDate, seed);
    const hashB = rotationScore(b.id, cleanDate, seed);
    return hashB !== hashA ? hashB - hashA : diff;
  });

  const seen = new Set<string>();
  const unique: PersonalizedDailyTip[] = [];
  for (const tip of ranked) {
    if (seen.has(tip.id) || retiredSet.has(tip.id)) continue;
    seen.add(tip.id);
    unique.push(tip);
  }
  return unique;
};

export const selectDiverseTips = (
  uniqueRanked: readonly PersonalizedDailyTip[],
  maxTips: number,
): PersonalizedDailyTip[] => {
  if (maxTips > 5 || uniqueRanked.length === 0) {
    return uniqueRanked.slice(0, maxTips);
  }

  const first = uniqueRanked[0];
  const result: PersonalizedDailyTip[] = [first];
  const pickedIds = new Set<string>([first.id]);
  const pickedCategories = new Set<string>([first.category]);
  const minDiversityScore = first.priorityScore - 34;

  for (const tip of uniqueRanked) {
    if (result.length >= maxTips) break;
    if (
      pickedIds.has(tip.id) ||
      pickedCategories.has(tip.category) ||
      tip.priorityScore < minDiversityScore
    ) {
      continue;
    }
    pickedIds.add(tip.id);
    pickedCategories.add(tip.category);
    result.push(tip);
  }

  for (const tip of uniqueRanked) {
    if (result.length >= maxTips) break;
    if (pickedIds.has(tip.id)) continue;
    pickedIds.add(tip.id);
    result.push(tip);
  }

  return result;
};
