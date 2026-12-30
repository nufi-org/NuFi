import { lazy } from "react";

export const AiRecommendationView = lazy(
  () => import("@/src/components/AIRecommendation"),
);
export const DailyTips = lazy(() => import("@/src/components/DailyTips"));
export const Meals = lazy(() => import("@/src/components/Meals"));
export const NumberSelector = lazy(
  () => import("@/src/components/NumberSelector"),
);
export const VoiceMicButton = lazy(() =>
  import("@/src/components/VoiceMicButton").then((module) => ({
    default: module.VoiceMicButton,
  })),
);
export const WaterOverview = lazy(
  () => import("@/src/components/WaterOverview"),
);
