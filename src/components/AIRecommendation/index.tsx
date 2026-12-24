import React, { memo } from "react";
import { View } from "react-native";
import type { WidgetGridSize } from "@/src/utils/scaling";
import {
  AiCompactWidget,
  AiErrorCard,
  AiFoodQualitySection,
  AiHeaderSection,
  AiHistorySection,
  AiLiveSyncSection,
  AiLoadingCard,
  AiOverviewSection,
  AiPillarsSection,
  AiRecommendationsSection,
  AiTargetsSection,
} from "./AiRecommendationSections";
import { useAiRecommendationState } from "./useAiRecommendationState";

interface AiRecommendationViewProps {
  date?: string;
  compact?: boolean;
  size?: WidgetGridSize;
}

const AiRecommendationView = memo(function AiRecommendationView({
  date,
  compact = false,
  size = "full",
}: AiRecommendationViewProps) {
  const {
    statusModel,
    compactModel,
    headerModel,
    overviewModel,
    pillarsModel,
    targetsModel,
    recommendationsModel,
    foodQualityModel,
    liveSyncModel,
    historyModel,
    actionsModel,
  } = useAiRecommendationState({ date, compact, size });

  if (statusModel.kind === "loading") {
    return <AiLoadingCard status={statusModel} />;
  }

  if (
    statusModel.kind === "error" ||
    !compactModel ||
    !headerModel ||
    !overviewModel ||
    !pillarsModel ||
    !recommendationsModel ||
    !foodQualityModel ||
    !historyModel
  ) {
    return <AiErrorCard status={statusModel} onRetry={actionsModel.onRefetch} />;
  }

  if (compact) {
    return (
      <AiCompactWidget
        model={compactModel}
        onPress={actionsModel.onOpenCompact}
      />
    );
  }

  return (
    <View testID="ai-recommendation-report" className="gap-4">
      <AiHeaderSection
        model={headerModel}
        onRefresh={actionsModel.onRefetch}
        onOpenBadge={actionsModel.onOpenContextBadge}
      />
      <AiOverviewSection model={overviewModel} />
      <AiPillarsSection model={pillarsModel} />
      <AiTargetsSection model={targetsModel} />
      <AiRecommendationsSection model={recommendationsModel} />
      <AiFoodQualitySection
        model={foodQualityModel}
        onLogMeal={actionsModel.onOpenLogMeal}
      />
      {liveSyncModel ? <AiLiveSyncSection model={liveSyncModel} /> : null}
      <AiHistorySection model={historyModel} />
    </View>
  );
});

export default AiRecommendationView;
