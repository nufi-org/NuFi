import type { Food, MealTime } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import type {
  AdvisorDiagnostics,
  DailyAdvisorContext,
  EvaluationScope,
  FoodHistoryInsights,
  FoodQualitySummary,
  ScoreBreakdown,
  TargetsSnapshot,
} from "@/src/utils/aiRecommendations/types";

export type DailyTipCategory =
  | "food_science"
  | "bioavailability"
  | "behavior"
  | "timing"
  | "recovery"
  | "prep";

export interface DailyTipTextRef {
  key: string;
  params?: Record<string, string | number>;
}

export interface PersonalizedDailyTip {
  id: string;
  category: DailyTipCategory;
  priorityScore: number;
  titleRef: DailyTipTextRef;
  bodyRef: DailyTipTextRef;
  whyRef: DailyTipTextRef;
  sourceLabel: string;
  sourceYear: string;
  studySummaryRef: DailyTipTextRef;
  actionTagRef: DailyTipTextRef;
  isTimeSensitive: boolean;
}

export interface DailyTipsCoachSnapshot {
  evaluationScope?: EvaluationScope;
  rulesetVersion?: string;
  dailyContext?: Partial<DailyAdvisorContext>;
  diagnostics?: Partial<AdvisorDiagnostics>;
  scoreBreakdown?: Partial<ScoreBreakdown>;
  foodQualitySummary?: Partial<FoodQualitySummary>;
  targetsSnapshot?: Partial<TargetsSnapshot>;
  historyInsights?: Partial<FoodHistoryInsights>;
  activeScenarios?: { id: string; tone: string }[];
  inputsActiveCount?: number;
}

export interface DailyTipsEngineInput {
  date: string;
  now?: Date;
  nutritionState: NutritionSystemState;
  meals: Partial<Record<MealTime | string, Food[]>>;
  waterMl?: number;
  aiRecommendation?: DailyTipsCoachSnapshot | null;
  maxTips?: number;
  retiredTipIds?: readonly string[] | ReadonlySet<string>;
}

export interface DailyTipRotationState {
  index: number;
  userMoved: boolean;
}
