import type { WidgetGridSize } from "@/src/utils/scaling";
import { useProportionalScale } from "@/src/utils/scaling";

export function useAiRecommendationLayout(params: {
  compact: boolean;
  size: WidgetGridSize;
  isRtl: boolean;
}) {
  const { responsiveSize, gridDefaultSize } = useProportionalScale();
  const chevronName: "chevron-back" | "chevron-forward" = params.isRtl
    ? "chevron-back"
    : "chevron-forward";
  const heroScoreSize = Math.round(
    gridDefaultSize(params.compact ? 42 : 56, params.size, {
      min: 36,
      max: 64,
    }),
  );
  const heroTitleSize = Math.round(
    responsiveSize(params.compact ? 15 : 18, { min: 14, max: 22 }),
  );
  return { chevronName, heroScoreSize, heroTitleSize };
}

export type AiRecommendationLayout = ReturnType<
  typeof useAiRecommendationLayout
>;
