export interface MacroCalorieShares {
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  hasMacros: boolean;
  dominantMacro: "protein" | "carbs" | "fat" | "balanced";
}

export const MACRO_BAR_COLORS = {
  protein: "#E11D48", // Rose 600 — crisp distinction for protein
  carbs: "#10B981", // Emerald 500 — aligns with NuFi primary
  fat: "#F59E0B", // Amber 500 — warm contrast for dietary fats
} as const;

const clampNonNegative = (value: number): number =>
  Number.isFinite(value) && value > 0 ? value : 0;

/**
 * Computes proportional caloric shares (4 kcal/g protein, 4 kcal/g carbs, 9 kcal/g fat)
 * so the 3-segment macro bar provides immediate pre-attentive differentiation.
 */
export function computeMacroCalorieShares({
  protein,
  carbohydrate,
  fat,
}: {
  protein: number;
  carbohydrate: number;
  fat: number;
}): MacroCalorieShares {
  const safeProtein = clampNonNegative(protein);
  const safeCarbs = clampNonNegative(carbohydrate);
  const safeFat = clampNonNegative(fat);

  const pCal = safeProtein * 4;
  const cCal = safeCarbs * 4;
  const fCal = safeFat * 9;
  const totalCal = pCal + cCal + fCal;

  if (totalCal <= 0) {
    return {
      proteinPct: 0,
      carbsPct: 0,
      fatPct: 0,
      hasMacros: false,
      dominantMacro: "balanced",
    };
  }

  const proteinPct = (pCal / totalCal) * 100;
  const carbsPct = (cCal / totalCal) * 100;
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  let dominantMacro: MacroCalorieShares["dominantMacro"] = "balanced";
  if (pCal >= cCal && pCal >= fCal && proteinPct >= 40) {
    dominantMacro = "protein";
  } else if (cCal >= pCal && cCal >= fCal && carbsPct >= 40) {
    dominantMacro = "carbs";
  } else if (fCal >= pCal && fCal >= cCal && fatPct >= 40) {
    dominantMacro = "fat";
  }

  return {
    proteinPct,
    carbsPct,
    fatPct,
    hasMacros: true,
    dominantMacro,
  };
}

/**
 * Rounds macro grams to at most 1 decimal place for steady, low-strain vertical scanning.
 */
export function formatMacroValue(value: number): string {
  const safe = clampNonNegative(value);
  const rounded = Math.round(safe * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded.toFixed(1)}`;
}

/**
 * Rounds calorie values cleanly to an integer string for instant focal readability.
 */
export function formatCalorieValue(value: number): string {
  const safe = clampNonNegative(value);
  return `${Math.round(safe)}`;
}
