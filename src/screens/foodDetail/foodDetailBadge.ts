import type { Ionicons } from "@expo/vector-icons";
import type { FoodSourceBadgeModel, FoodSourceKind } from "./foodDetailTypes";

const SOURCE_BADGE_CONFIG: Record<
  FoodSourceKind,
  {
    labelKey: string;
    icon: keyof typeof Ionicons.glyphMap;
    lightColor: string;
    darkColor: string;
    containerWithImage: string;
    containerNoImage: string;
    textWithImage: string;
    textNoImage: string;
  }
> = {
  foundation: {
    labelKey: "foods.sources.foundation",
    icon: "shield-checkmark-outline",
    lightColor: "#0369A1",
    darkColor: "#7DD3FC",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-sky-100/90 px-2.5 py-0.5 dark:bg-sky-900/70",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 dark:bg-sky-900/60",
    textWithImage: "text-[11px] font-semibold text-sky-800 dark:text-sky-200",
    textNoImage: "text-xs font-semibold text-sky-800 dark:text-sky-200",
  },
  fndds: {
    labelKey: "foods.sources.fndds",
    icon: "restaurant-outline",
    lightColor: "#B45309",
    darkColor: "#FCD34D",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 dark:bg-amber-900/70",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-900/60",
    textWithImage:
      "text-[11px] font-semibold text-amber-800 dark:text-amber-200",
    textNoImage: "text-xs font-semibold text-amber-800 dark:text-amber-200",
  },
  sr_legacy: {
    labelKey: "foods.sources.srLegacy",
    icon: "library-outline",
    lightColor: "#4B5563",
    darkColor: "#D1D5DB",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-gray-200/85 px-2.5 py-0.5 dark:bg-gray-800/85",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-gray-200/80 px-2.5 py-1 dark:bg-gray-800",
    textWithImage: "text-[11px] font-medium text-gray-700 dark:text-gray-300",
    textNoImage: "text-xs font-medium text-gray-700 dark:text-gray-300",
  },
  addon: {
    labelKey: "foods.sources.addon",
    icon: "extension-puzzle-outline",
    lightColor: "#047857",
    darkColor: "#6EE7B7",
    containerWithImage:
      "mb-2 flex-row items-center gap-1 rounded-full bg-emerald-100/90 px-2.5 py-0.5 dark:bg-emerald-900/70",
    containerNoImage:
      "flex-row items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 dark:bg-emerald-900/60",
    textWithImage:
      "text-[11px] font-semibold text-emerald-800 dark:text-emerald-200",
    textNoImage: "text-xs font-semibold text-emerald-800 dark:text-emerald-200",
  },
};

const isFoodSourceKind = (value: string | undefined): value is FoodSourceKind => {
  if (!value) return false;
  return typeof SOURCE_BADGE_CONFIG[value as FoodSourceKind] !== "undefined";
};

export function resolveFoodSourceBadge(
  foodSource: string | undefined,
  isDark: boolean,
  t: (key: string) => string,
): FoodSourceBadgeModel | null {
  if (!isFoodSourceKind(foodSource)) return null;
  const spec = SOURCE_BADGE_CONFIG[foodSource];
  return {
    label: t(spec.labelKey),
    icon: spec.icon,
    iconColor: isDark ? spec.darkColor : spec.lightColor,
    containerWithImage: spec.containerWithImage,
    containerNoImage: spec.containerNoImage,
    textWithImage: spec.textWithImage,
    textNoImage: spec.textNoImage,
  };
}
