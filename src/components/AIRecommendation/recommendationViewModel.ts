import type { WidgetGridSize } from "@/src/utils/scaling";
import { useAiRecommendationState } from "./useAiRecommendationState";
import type {
  AiActionsModel,
  AiCompactModel,
  AiDegradationKind,
  AiFoodQualityModel,
  AiHeaderModel,
  AiHistoryModel,
  AiLiveSyncModel,
  AiOverviewModel,
  AiPillarsModel,
  AiRecommendationsModel,
  AiStatusModel,
  AiTargetsModel,
} from "./aiRecommendationTypes";

export type RecommendationViewKind =
  | "loading"
  | "disabled"
  | "error"
  | "empty"
  | "compact"
  | "report";

export interface RecommendationInlineCardMeta {
  testID: string;
  iconName: "pause-circle-outline" | "sparkles-outline";
  iconColor: string;
  tone: "neutral";
  actionTestID?: string;
}

export const RECOMMENDATION_INLINE_STATE_META: Record<
  "disabled" | "empty",
  RecommendationInlineCardMeta
> = {
  disabled: {
    testID: "ai-recommendation-disabled",
    iconName: "pause-circle-outline",
    iconColor: "#64748B",
    tone: "neutral",
  },
  empty: {
    testID: "ai-recommendation-empty",
    iconName: "sparkles-outline",
    iconColor: "#059669",
    tone: "neutral",
    actionTestID: "ai-recommendation-empty-refresh",
  },
};

export const RECOMMENDATION_ALERT_PRIORITY: Record<AiDegradationKind, number> = {
  disabled: 0,
  loading: 1,
  timeout: 2,
  "network-error": 3,
  empty: 4,
  partial: 5,
  ready: 6,
};

const ERROR_DEGRADATION_KINDS = new Set<AiDegradationKind>([
  "timeout",
  "network-error",
]);

export interface RecommendationReportModels {
  headerModel: AiHeaderModel;
  overviewModel: AiOverviewModel;
  pillarsModel: AiPillarsModel;
  targetsModel: AiTargetsModel;
  recommendationsModel: AiRecommendationsModel;
  foodQualityModel: AiFoodQualityModel;
  liveSyncModel: AiLiveSyncModel | null;
  historyModel: AiHistoryModel;
}

export type RecommendationCardModel =
  | {
      kind: "loading";
      status: AiStatusModel;
    }
  | {
      kind: "disabled";
      status: AiStatusModel;
      meta: RecommendationInlineCardMeta;
      title: string;
      body: string;
    }
  | {
      kind: "error";
      status: AiStatusModel;
      onRetry: () => void;
    }
  | {
      kind: "empty";
      status: AiStatusModel;
      meta: RecommendationInlineCardMeta;
      title: string;
      body: string;
      actionLabel: string;
      onRetry: () => void;
    }
  | {
      kind: "compact";
      compactModel: AiCompactModel;
      onOpenCompact: () => void;
    }
  | {
      kind: "report";
      status: AiStatusModel;
      sections: RecommendationReportModels;
      actions: AiActionsModel;
      partialNoticeAccessibilityLiveRegion: "polite";
    };

export type AiRecommendationHookState = Pick<
  ReturnType<typeof useAiRecommendationState>,
  | "statusModel"
  | "compactModel"
  | "headerModel"
  | "overviewModel"
  | "pillarsModel"
  | "targetsModel"
  | "recommendationsModel"
  | "foodQualityModel"
  | "liveSyncModel"
  | "historyModel"
  | "actionsModel"
>;

const hasCompleteReportModels = (
  state: AiRecommendationHookState,
): state is AiRecommendationHookState & {
  compactModel: AiCompactModel;
  headerModel: AiHeaderModel;
  overviewModel: AiOverviewModel;
  pillarsModel: AiPillarsModel;
  recommendationsModel: AiRecommendationsModel;
  foodQualityModel: AiFoodQualityModel;
  historyModel: AiHistoryModel;
} =>
  Boolean(
    state.compactModel &&
      state.headerModel &&
      state.overviewModel &&
      state.pillarsModel &&
      state.recommendationsModel &&
      state.foodQualityModel &&
      state.historyModel,
  );

export const resolveRecommendationViewKind = (
  state: AiRecommendationHookState,
  compact: boolean,
): RecommendationViewKind => {
  const degradation = state.statusModel.degradationKind;
  if (degradation === "loading") return "loading";
  if (degradation === "disabled") return "disabled";
  if (ERROR_DEGRADATION_KINDS.has(degradation)) return "error";
  if (degradation === "empty" || !hasCompleteReportModels(state)) return "empty";
  return compact ? "compact" : "report";
};

export const buildRecommendationCardModel = (
  state: AiRecommendationHookState,
  compact: boolean,
): RecommendationCardModel => {
  const kind = resolveRecommendationViewKind(state, compact);

  if (kind === "loading") {
    return { kind: "loading", status: state.statusModel };
  }

  if (kind === "disabled") {
    return {
      kind: "disabled",
      status: state.statusModel,
      meta: RECOMMENDATION_INLINE_STATE_META.disabled,
      title: state.statusModel.disabledTitle,
      body: state.statusModel.disabledBody,
    };
  }

  if (kind === "error") {
    return {
      kind: "error",
      status: state.statusModel,
      onRetry: state.actionsModel.onRefetch,
    };
  }

  if (kind === "empty" || !hasCompleteReportModels(state)) {
    return {
      kind: "empty",
      status: state.statusModel,
      meta: RECOMMENDATION_INLINE_STATE_META.empty,
      title: state.statusModel.emptyTitle,
      body: state.statusModel.emptyBody,
      actionLabel: state.statusModel.retryLabel,
      onRetry: state.actionsModel.onRefetch,
    };
  }

  if (kind === "compact") {
    return {
      kind: "compact",
      compactModel: state.compactModel,
      onOpenCompact: state.actionsModel.onOpenCompact,
    };
  }

  return {
    kind: "report",
    status: state.statusModel,
    sections: {
      headerModel: state.headerModel,
      overviewModel: state.overviewModel,
      pillarsModel: state.pillarsModel,
      targetsModel: state.targetsModel,
      recommendationsModel: state.recommendationsModel,
      foodQualityModel: state.foodQualityModel,
      liveSyncModel: state.liveSyncModel,
      historyModel: state.historyModel,
    },
    actions: state.actionsModel,
    partialNoticeAccessibilityLiveRegion: "polite",
  };
};

export interface UseRecommendationCardModelProps {
  date?: string;
  compact?: boolean;
  size?: WidgetGridSize;
}

export const useRecommendationCardModel = ({
  date,
  compact = false,
  size = "full",
}: UseRecommendationCardModelProps): RecommendationCardModel => {
  const state = useAiRecommendationState({ date, compact, size });
  return buildRecommendationCardModel(state, compact);
};
