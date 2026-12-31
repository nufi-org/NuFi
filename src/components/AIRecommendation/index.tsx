import React, { memo } from "react";
import { Text, View } from "react-native";
import type { WidgetGridSize } from "@/src/utils/scaling";
import { InlineStateCard } from "@/src/components/shared/UiStates";
import { useModeTokens } from "@/src/modes/useModeTokens";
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
import { useRecommendationCardModel } from "./recommendationViewModel";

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
  const card = useRecommendationCardModel({ date, compact, size });
  const tokens = useModeTokens();

  const content = (() => {
    switch (card.kind) {
      case "loading":
        return <AiLoadingCard status={card.status} />;
      case "disabled":
        return (
          <InlineStateCard
            testID={card.meta.testID}
            iconName={card.meta.iconName}
            iconColor={card.meta.iconColor}
            title={card.title}
            body={card.body}
            tone={card.meta.tone}
          />
        );
      case "error":
        return <AiErrorCard status={card.status} onRetry={card.onRetry} />;
      case "empty":
        return (
          <InlineStateCard
            testID={card.meta.testID}
            iconName={card.meta.iconName}
            iconColor={card.meta.iconColor}
            title={card.title}
            body={card.body}
            action={{
              label: card.actionLabel,
              onPress: card.onRetry,
              testID: card.meta.actionTestID,
            }}
            tone={card.meta.tone}
          />
        );
      case "compact":
        return (
          <AiCompactWidget
            model={card.compactModel}
            onPress={card.onOpenCompact}
          />
        );
      case "report": {
        const { sections, actions, status } = card;
        return (
          <View testID="ai-recommendation-report" className="gap-4">
            {status.isPartial ? (
              <View
                testID="ai-recommendation-partial-notice"
                accessibilityLiveRegion={card.partialNoticeAccessibilityLiveRegion}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/30"
              >
                <Text className="text-xs font-medium text-amber-800 dark:text-amber-200">
                  {status.partialNotice}
                </Text>
              </View>
            ) : null}
            <AiHeaderSection
              model={sections.headerModel}
              onRefresh={actions.onRefetch}
              onOpenBadge={actions.onOpenContextBadge}
            />
            <AiOverviewSection model={sections.overviewModel} />
            <AiPillarsSection model={sections.pillarsModel} />
            <AiTargetsSection model={sections.targetsModel} />
            <AiRecommendationsSection model={sections.recommendationsModel} />
            <AiFoodQualitySection
              model={sections.foodQualityModel}
              onLogMeal={actions.onOpenLogMeal}
            />
            {sections.liveSyncModel ? (
              <AiLiveSyncSection model={sections.liveSyncModel} />
            ) : null}
            <AiHistorySection model={sections.historyModel} />
          </View>
        );
      }
      default:
        return null;
    }
  })();

  return (
    <View
      testID="ai-recommendation-root"
      style={{ direction: tokens.direction, gap: tokens.spacing.xs }}
    >
      {content}
    </View>
  );
});

export default AiRecommendationView;
