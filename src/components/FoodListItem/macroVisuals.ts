export const MACRO_BAR_COLORS = {
  protein: "#EF4444",
  carbs: "#10B981",
  fat: "#F59E0B",
} as const;

export type DominantMacro = "protein" | "carbs" | "fat" | "balanced";

export interface MacroCalorieShares {
  hasMacros: boolean;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  dominantMacro: DominantMacro;
}

export const computeMacroCalorieShares = ({
  protein,
  carbohydrate,
  fat,
}: {
  protein?: number;
  carbohydrate?: number;
  fat?: number;
}): MacroCalorieShares => {
  const pKcal = Math.max(0, Number(protein) || 0) * 4;
  const cKcal = Math.max(0, Number(carbohydrate) || 0) * 4;
  const fKcal = Math.max(0, Number(fat) || 0) * 9;
  const totalKcal = pKcal + cKcal + fKcal;

  if (totalKcal <= 0) {
    return {
      hasMacros: false,
      proteinPct: 0,
      carbsPct: 0,
      fatPct: 0,
      dominantMacro: "balanced",
    };
  }

  const proteinPct = Math.round((pKcal / totalKcal) * 100);
  const carbsPct = Math.round((cKcal / totalKcal) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  let dominantMacro: DominantMacro = "balanced";
  if (pKcal > cKcal && pKcal > fKcal && proteinPct >= 40) {
    dominantMacro = "protein";
  } else if (cKcal > pKcal && cKcal > fKcal && carbsPct >= 40) {
    dominantMacro = "carbs";
  } else if (fKcal > pKcal && fKcal > cKcal && fatPct >= 40) {
    dominantMacro = "fat";
  }

  return {
    hasMacros: true,
    proteinPct,
    carbsPct,
    fatPct,
    dominantMacro,
  };
};

export const formatCalorieValue = (calories: number | undefined): string => {
  if (typeof calories !== "number" || !Number.isFinite(calories)) return "0";
  return String(Math.round(Math.max(0, calories)));
};

export const formatMacroValue = (grams: number | undefined): string => {
  if (typeof grams !== "number" || !Number.isFinite(grams) || grams <= 0) {
    return "0";
  }
  return String(Math.round(grams * 10) / 10);
};
