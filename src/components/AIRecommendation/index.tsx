import React, { memo } from "react";
import { Text, View } from "react-native";
import type { WidgetGridSize } from "@/src/utils/scaling";
import { InlineStateCard } from "@/src/components/shared/UiStates";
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

  if (statusModel.degradationKind === "loading") {
    return <AiLoadingCard status={statusModel} />;
  }

  if (statusModel.degradationKind === "disabled") {
    return (
      <InlineStateCard
        testID="ai-recommendation-disabled"
        iconName="pause-circle-outline"
        iconColor="#64748B"
        title={statusModel.disabledTitle}
        body={statusModel.disabledBody}
        tone="neutral"
      />
    );
  }

  if (
    statusModel.degradationKind === "timeout" ||
    statusModel.degradationKind === "network-error"
  ) {
    return <AiErrorCard status={statusModel} onRetry={actionsModel.onRefetch} />;
  }

  if (
    statusModel.degradationKind === "empty" ||
    !compactModel ||
    !headerModel ||
    !overviewModel ||
    !pillarsModel ||
    !recommendationsModel ||
    !foodQualityModel ||
    !historyModel
  ) {
    return (
      <InlineStateCard
        testID="ai-recommendation-empty"
        iconName="sparkles-outline"
        iconColor="#059669"
        title={statusModel.emptyTitle}
        body={statusModel.emptyBody}
        action={{
          label: statusModel.retryLabel,
          onPress: actionsModel.onRefetch,
          testID: "ai-recommendation-empty-refresh",
        }}
        tone="neutral"
      />
    );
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
      {statusModel.isPartial ? (
        <View
          testID="ai-recommendation-partial-notice"
          accessibilityLiveRegion="polite"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/30"
        >
          <Text className="text-xs font-medium text-amber-800 dark:text-amber-200">
            {statusModel.partialNotice}
          </Text>
        </View>
      ) : null}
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
