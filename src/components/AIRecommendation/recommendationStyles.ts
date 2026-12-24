import type {
  FoodImpactTone,
  FoodQualityTier,
  RecommendationPriority,
  ScenarioTone,
} from "@/src/utils/aiRecommendations";

export const getScenarioToneClasses = (tone: ScenarioTone) => {
  switch (tone) {
    case "critical":
      return {
        container:
          "border-rose-300 bg-rose-50 dark:border-rose-800/70 dark:bg-rose-950/50",
        text: "text-rose-800 dark:text-rose-200",
        icon: "#E11D48",
        iconName: "alert-circle" as const,
      };
    case "warning":
      return {
        container:
          "border-amber-300 bg-amber-50 dark:border-amber-800/70 dark:bg-amber-950/50",
        text: "text-amber-900 dark:text-amber-200",
        icon: "#D97706",
        iconName: "warning-outline" as const,
      };
    case "positive":
      return {
        container:
          "border-emerald-300 bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/50",
        text: "text-emerald-900 dark:text-emerald-200",
        icon: "#059669",
        iconName: "checkmark-circle-outline" as const,
      };
    default:
      return {
        container:
          "border-sky-200 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/40",
        text: "text-sky-900 dark:text-sky-200",
        icon: "#0284C7",
        iconName: "information-circle-outline" as const,
      };
  }
};

export const getPriorityClasses = (priority: RecommendationPriority) => {
  switch (priority) {
    case "high":
      return {
        card: "border-rose-200 bg-white dark:border-rose-900/50 dark:bg-zinc-900",
        badge: "bg-rose-100 dark:bg-rose-950/70",
        badgeText: "text-rose-800 dark:text-rose-300",
        accent: "#E11D48",
      };
    case "medium":
      return {
        card: "border-amber-200 bg-white dark:border-amber-900/50 dark:bg-zinc-900",
        badge: "bg-amber-100 dark:bg-amber-950/70",
        badgeText: "text-amber-800 dark:text-amber-300",
        accent: "#D97706",
      };
    default:
      return {
        card: "border-emerald-200 bg-white dark:border-emerald-900/50 dark:bg-zinc-900",
        badge: "bg-emerald-100 dark:bg-emerald-950/70",
        badgeText: "text-emerald-800 dark:text-emerald-300",
        accent: "#059669",
      };
  }
};

export const getFoodTierStyle = (tier: FoodQualityTier) => {
  switch (tier) {
    case "whole_nutrient_dense":
      return {
        badge: "bg-emerald-100 dark:bg-emerald-950/70",
        text: "text-emerald-800 dark:text-emerald-300",
      };
    case "ultra_processed_limit":
      return {
        badge: "bg-rose-100 dark:bg-rose-950/70",
        text: "text-rose-800 dark:text-rose-300",
      };
    case "processed_caution":
      return {
        badge: "bg-amber-100 dark:bg-amber-950/70",
        text: "text-amber-800 dark:text-amber-300",
      };
    case "context_dependent":
      return {
        badge: "bg-sky-100 dark:bg-sky-950/70",
        text: "text-sky-800 dark:text-sky-300",
      };
    case "unverified":
      return {
        badge: "bg-slate-200 dark:bg-zinc-800",
        text: "text-slate-700 dark:text-slate-300",
      };
    case "supplement":
      return {
        badge: "bg-indigo-100 dark:bg-indigo-950/70",
        text: "text-indigo-800 dark:text-indigo-300",
      };
    default:
      return {
        badge: "bg-gray-200 dark:bg-zinc-800",
        text: "text-gray-800 dark:text-gray-200",
      };
  }
};

export const getFoodImpactStyle = (tone: FoodImpactTone) => {
  switch (tone) {
    case "positive":
      return {
        badge: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800/60",
        text: "text-emerald-800 dark:text-emerald-300",
        icon: "sparkles" as const,
        color: "#059669",
      };
    case "caution":
      return {
        badge: "bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-800/60",
        text: "text-rose-800 dark:text-rose-300",
        icon: "alert-circle-outline" as const,
        color: "#E11D48",
      };
    default:
      return {
        badge: "bg-gray-50 border-gray-200 dark:bg-zinc-800/80 dark:border-zinc-700",
        text: "text-gray-700 dark:text-gray-300",
        icon: "remove-circle-outline" as const,
        color: "#6B7280",
      };
  }
};

export const getBarColorClass = (value: number) => {
  if (value >= 7.5) return "bg-emerald-500 dark:bg-emerald-400";
  if (value >= 5) return "bg-amber-500 dark:bg-amber-400";
  return "bg-rose-500 dark:bg-rose-400";
};
