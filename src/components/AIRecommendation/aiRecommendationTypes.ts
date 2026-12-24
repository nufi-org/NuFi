import type {
  LocalizedFoodImpact,
  LocalizedRecommendationItem,
  LocalizedScenarioBadge,
  ScoreBreakdown,
} from "@/src/utils/aiRecommendations";

export type AiDegradationKind =
  | "loading"
  | "ready"
  | "partial"
  | "empty"
  | "timeout"
  | "network-error"
  | "disabled";

export type NonMealKey =
  | "waterOnly"
  | "supplementsOnly"
  | "recoveryOnly"
  | "nonMealPartial";

export interface ScoreToneContext {
  hasScore: boolean;
  scoreValue: number | null;
  hasNonMealState: boolean;
  nonMealScenarioKey: NonMealKey | null;
  isDayPlan: boolean;
  isEarlyDayFocus: boolean;
}

export interface AiStatusModel {
  kind: "loading" | "error" | "ready" | "partial" | "empty" | "timeout" | "network-error" | "disabled";
  degradationKind: AiDegradationKind;
  loadingLabel: string;
  errorLabel: string;
  retryLabel: string;
  emptyTitle: string;
  emptyBody: string;
  disabledTitle: string;
  disabledBody: string;
  partialNotice: string;
  isPartial: boolean;
}

export interface AiCompactModel {
  accessibilityLabel: string;
  heroScoreSize: number;
  heroTitleSize: number;
  hasScore: boolean;
  scoreBadgeBgClass: string;
  scoreTextClass: string;
  scoreText: string;
  title: string;
  subtitle: string;
  openCta: string;
  chevronName: "chevron-back" | "chevron-forward";
  topBadges: LocalizedScenarioBadge[];
  suggestion: string;
}

export interface AiHeaderModel {
  isRtl: boolean;
  hasScore: boolean;
  cardBorderClass: string;
  eyebrowClass: string;
  eyebrowText: string;
  heroTitleSize: number;
  heroTitleText: string;
  subtitleText: string;
  heroScoreSize: number;
  scoreBadgeBgClass: string;
  scoreTextClass: string;
  scoreText: string;
  refreshLabel: string;
  isFetching: boolean;
  activeScenariosTitle: string;
  tapHint: string;
  chevronName: "chevron-back" | "chevron-forward";
  showTimeUnverifiedBadge: boolean;
  timeUnverifiedLabel: string;
  circadianBadgeLabel: string | null;
  activeScenarios: LocalizedScenarioBadge[];
  degradedLookupNotice: string | null;
}

export interface AiOverviewModel {
  title: string;
  comments: string;
  topPriorityLabel: string;
  suggestions: string;
}

export interface AiPillarDisplayRow {
  key: keyof Omit<ScoreBreakdown, "overall">;
  label: string;
  value: number | null;
  outOfTenText: string;
}

export interface AiPillarsModel {
  title: string;
  partialHint: string | null;
  rows: AiPillarDisplayRow[];
  microNote: string | null;
}

export interface AiTargetTile {
  id: string;
  label: string;
  value: string;
}

export interface AiTargetsModel {
  title: string;
  tiles: AiTargetTile[];
}

export interface AiRecommendationsModel {
  title: string;
  items: LocalizedRecommendationItem[];
}

export interface AiFoodQualitySegment {
  id: string;
  pct: number;
  barClass: string;
  dotClass: string;
  label: string;
}

export interface AiFoodQualityModel {
  title: string;
  hasFoods: boolean;
  splitSummary: string;
  segments: AiFoodQualitySegment[];
  fiberDensityLabel: string;
  fiberDensityValue: string;
  freeSugarLabel: string;
  freeSugarValue: string;
  satFatLabel: string;
  satFatValue: string;
  foodImpacts: LocalizedFoodImpact[];
  emptyTitle: string;
  emptyBody: string;
  logMealCta: string;
}

export interface AiLiveSyncChip {
  id: string;
  containerClass: string;
  textClass: string;
  text: string;
}

export interface AiLiveSyncModel {
  title: string;
  metaText: string;
  chips: AiLiveSyncChip[];
}

export interface AiHistoryModel {
  title: string;
  summary: string;
  repeatedLabel: string;
  repeatedFoods: string[];
}

export interface AiActionsModel {
  onRefetch: () => void;
  onOpenCompact: () => void;
  onOpenLogMeal: () => void;
  onOpenContextBadge: (badgeId: string) => void;
}
