import type {
  DailyStateTag,
  DayExertionTier,
  DayOfWeek,
  IntegratedNutritionPlan,
  MenstrualCyclePhase,
  MicronutrientsAnalysisResult,
  NutritionGoal,
  NutritionSystemState,
  WorkoutTiming,
} from "@/src/types/nutritionSystem";
import type { Food, MealTime } from "@/src/screens/home/types";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type { DailyTrackedNutritionTotals } from "@/src/utils/nutritionSystem";

export type TimeOfDayPhase =
  | "morning"
  | "midday"
  | "afternoon"
  | "evening"
  | "night"
  | "past_day"
  | "unverified";

export type FoodQualityTier =
  | "whole_nutrient_dense"
  | "balanced_moderate"
  | "processed_caution"
  | "ultra_processed_limit"
  | "context_dependent"
  | "unverified"
  | "supplement";

export type FoodReferenceLookupStatus =
  | "verified"
  | "context_dependent"
  | "unverified_lookup";

export type ProcessingSourceType =
  | "off_nova_additive"
  | "fao_nova_reference"
  | "usda_category_rule"
  | "external_provider"
  | "unverified";

export type NutrientSourceType =
  | "usda_fdc"
  | "app_catalog"
  | "custom_user"
  | "unknown";

export type MatchConfidence = "high" | "medium" | "low";

export type LookupErrorReason =
  | "rate_limited"
  | "timeout"
  | "unavailable"
  | null;

export interface FoodReferenceLookupResult {
  lookupStatus: FoodReferenceLookupStatus;
  novaGroup: 1 | 2 | 3 | 4 | null;
  sourceName: string | null;
  sourceNoteKey: string;
  isContextDependent: boolean;
  isHomemadePrepared?: boolean;
  cookingMethodFlag?: "fried" | "deep_fried" | "creamy_butter" | null;
  sourceType?: ProcessingSourceType;
  matchConfidence?: MatchConfidence;
  lookupErrorReason?: LookupErrorReason;
  fromCache?: boolean;
}

export type FoodReferenceLookupProvider = (query: {
  name: string;
  categoryId?: number;
  ingredientsText?: string;
}) => FoodReferenceLookupResult | null | undefined;

export type AdvisorTimeOfDay =
  | "morning"
  | "afternoon"
  | "evening"
  | "late_night"
  | "unverified";

export type AdvisorTimeBasis =
  | "explicit_timezone"
  | "local_clock"
  | "past_day"
  | "time_unverified";

export type BudgetState = "within_budget" | "near_limit" | "over_budget";

export interface RemainingMacrosSnapshot {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface DailyAdvisorContext {
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  localTime: string | null;
  timezone: string | null;
  timeOfDay: AdvisorTimeOfDay;
  firstMealLocalTime: string | null;
  hoursSinceLastMeal: number | null;
  loggedMealsCount: number;
  isFirstMealOfDay: boolean;
  isEarlyInDay: boolean;
  suppressDayVerdict: boolean;
  remainingCalories: number;
  remainingMacros: RemainingMacrosSnapshot;
  remainingProtein: number;
  remainingCarbs: number;
  remainingFat: number;
  remainingBudgetRatio: number;
  budgetState: BudgetState;
  expectedRemainingMeals: number;
  appliedConflictPrecedence: string[];
}

export type FoodImpactTone = "positive" | "neutral" | "caution";

export type ScenarioTone = "positive" | "info" | "warning" | "critical";

export type RecommendationPriority = "high" | "medium" | "info";

export type RecommendationCategory =
  | "timing"
  | "sport"
  | "food_quality"
  | "macros"
  | "hydration"
  | "micronutrients"
  | "recovery"
  | "clinical"
  | "history";

export interface LocalizedTextRef {
  key: string;
  params?: Record<string, string | number>;
}

export interface ClinicalConditionFlags {
  diabetesOrInsulinResistance: boolean;
  hypertension: boolean;
  dyslipidemia: boolean;
  anemiaOrLowIron: boolean;
  kidneyCaution: boolean;
  kidneyStones: boolean;
  gout: boolean;
  thyroid: boolean;
  giRefluxOrIbs: boolean;
  celiac: boolean;
  lactoseIntolerance: boolean;
  fattyLiver: boolean;
  osteoporosis: boolean;
  migraine: boolean;
  heartFailure: boolean;
  gallbladderCare: boolean;
  pcos: boolean;
  vitaminDLow: boolean;
  glp1Medication: boolean;
  warfarinOrAnticoagulant: boolean;
  corticosteroids: boolean;
  ppiOrMetforminB12: boolean;
  grapefruitSensitiveMed: boolean;
  antibiotics: boolean;
  hasAnyClinicalNote: boolean;
}

export interface ResolvedSportContext {
  hasTrainingToday: boolean;
  discipline:
    | "endurance"
    | "resistance"
    | "explosive"
    | "mixed"
    | "mobility"
    | "none";
  sportLabel: string | null;
  targetMuscles: string | null;
  exertionTier: DayExertionTier;
  workoutTiming: WorkoutTiming;
  durationMinutes: number;
  setsCount: number;
  steps: number;
  walkingMinutes: number;
  adherenceStatus: "as_planned" | "adjusted" | "missed";
  dailySweatMinutes: number;
}

export interface ExtractedFoodNutrients {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugars: number;
  saturatedFat: number;
  transFat: number;
  sodiumMg: number;
  potassiumMg: number;
  ironMg: number;
  calciumMg: number;
  vitaminCMg: number;
  vitaminDMcg: number;
  caffeineMg: number;
  alcoholG: number;
  omega3G: number;
}

export interface AnalyzedFoodImpact {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  mealTime: MealTime;
  categoryId?: number;
  qualityTier: FoodQualityTier;
  impactTone: FoodImpactTone;
  lookupStatus: FoodReferenceLookupStatus;
  novaGroup: 1 | 2 | 3 | 4 | null;
  lookupSource: string | null;
  sourceType?: ProcessingSourceType;
  matchConfidence?: MatchConfidence;
  nutrientSourceType?: NutrientSourceType;
  nutrientMatchConfidence?: MatchConfidence;
  lookupErrorReason?: LookupErrorReason;
  lookupNoteRef: LocalizedTextRef;
  cookingAndNutrientNoteRefs: LocalizedTextRef[];
  positiveHighlightRefs: LocalizedTextRef[];
  nutrients: ExtractedFoodNutrients;
  qualityReasons: LocalizedTextRef[];
  personalImpact: LocalizedTextRef;
}

export interface FoodQualitySummary {
  totalFoodItems: number;
  wholeCount: number;
  moderateCount: number;
  cautionCount: number;
  ultraProcessedCount: number;
  contextDependentCount: number;
  unverifiedCount: number;
  supplementCount: number;
  wholeCaloriesPct: number;
  processedCaloriesPct: number;
  fiberPer1000Kcal: number;
  freeSugarPctOfEnergy: number;
  satFatPctOfEnergy: number;
  transFatGrams: number;
  sodiumMg: number;
  potassiumMg: number;
  caffeineMg: number;
  alcoholG: number;
  omega3G: number;
}

export interface DailyScenarioBadge {
  id: string;
  tone: ScenarioTone;
  title: LocalizedTextRef;
}

export interface RecommendationActionItem {
  id: string;
  priority: RecommendationPriority;
  category: RecommendationCategory;
  title: LocalizedTextRef;
  body: LocalizedTextRef;
  actionTip: LocalizedTextRef;
  evidenceSource: string;
}

export interface FoodHistoryInsights {
  recentDaysCount: number;
  recentEntriesCount: number;
  uniqueFoodsCount: number;
  diversityCategoriesCount: number;
  ultraProcessedDaysCount: number;
  ultraProcessedSharePct: number;
  lowProduceDaysCount: number;
  hasFishInHistory: boolean;
  repeatedFoods: string[];
  summaryRef: LocalizedTextRef;
}

export interface ScoreBreakdown {
  overall: number | null; // 0-10 (one decimal) or null when no real data is logged
  macroAlignment: number | null; // 0-10 or null when no meals are logged
  foodQuality: number | null; // 0-10 or null when no meals are logged
  hydration: number | null; // 0-10 or null when no water is logged
  micronutrients: number | null; // 0-10 or null when no micronutrient data exists
  recoveryAndTiming: number | null; // 0-10 or null when no recovery/timing logs exist
}

export interface TargetsSnapshot {
  caloriesTarget: number;
  caloriesConsumed: number;
  proteinTarget: number;
  proteinConsumed: number;
  carbsTarget: number;
  carbsConsumed: number;
  fatTarget: number;
  fatConsumed: number;
  fiberTarget: number;
  fiberConsumed: number;
  waterTargetMl: number;
  waterConsumedMl: number;
  caffeineMg: number;
  caffeineLimitMg: number;
}

export interface StructuredAIRecommendation {
  date: string;
  dayOfWeek: DayOfWeek;
  timeOfDayPhase: TimeOfDayPhase;
  dailyContext: DailyAdvisorContext;
  goal: NutritionGoal;
  "healthiness-point": number | null;
  scoreBreakdown: ScoreBreakdown;
  commentsRef: LocalizedTextRef;
  suggestionsRef: LocalizedTextRef;
  extraCommentRefs: LocalizedTextRef[];
  activeScenarios: DailyScenarioBadge[];
  foodImpacts: AnalyzedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  recommendations: RecommendationActionItem[];
  historyInsights: FoodHistoryInsights;
  targetsSnapshot: TargetsSnapshot;
  sportContext: ResolvedSportContext;
  clinicalFlags: ClinicalConditionFlags;
  stateSummary: {
    sleepHours: number | null;
    sleepQuality: number | null;
    wakeFeeling: string | null;
    energyLevel: number | null;
    menstrualPhase: MenstrualCyclePhase;
    stateTags: DailyStateTag[];
    lateCaffeineFlag: boolean;
  };
  inputsActiveCount: number;
}

export interface LocalizedFoodImpact {
  id: string;
  name: string;
  mealTime: MealTime;
  qualityTier: FoodQualityTier;
  impactTone: FoodImpactTone;
  lookupStatus: FoodReferenceLookupStatus;
  novaGroup: 1 | 2 | 3 | 4 | null;
  lookupSource: string | null;
  sourceType?: ProcessingSourceType;
  matchConfidence?: MatchConfidence;
  nutrientSourceType?: NutrientSourceType;
  nutrientMatchConfidence?: MatchConfidence;
  lookupErrorReason?: LookupErrorReason;
  lookupNote: string;
  cookingAndNutrientNotes: string[];
  positiveHighlights: string[];
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugars: number;
  sodiumMg: number;
  saturatedFat: number;
  qualityReasons: string[];
  personalImpact: string;
}

export interface LocalizedScenarioBadge {
  id: string;
  tone: ScenarioTone;
  title: string;
}

export interface LocalizedRecommendationItem {
  id: string;
  priority: RecommendationPriority;
  category: RecommendationCategory;
  title: string;
  body: string;
  actionTip: string;
  evidenceSource: string;
}

export interface AIRecommendation {
  date: string;
  timeOfDayPhase: TimeOfDayPhase;
  dailyContext: DailyAdvisorContext;
  comments: string;
  "healthiness-point": number | null;
  suggestions: string;
  scoreBreakdown: ScoreBreakdown;
  activeScenarios: LocalizedScenarioBadge[];
  foodImpacts: LocalizedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  recommendations: LocalizedRecommendationItem[];
  historySummary: string;
  historyInsights: Omit<FoodHistoryInsights, "summaryRef">;
  targetsSnapshot: TargetsSnapshot;
  inputsActiveCount: number;
}

export interface RecommendationEngineInput {
  date: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  meals: Record<MealTime, Food[]>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  waterMl: number;
  waterEntriesCount?: number;
  foodHistory: FoodLogHistoryEntry[];
  nutritionState: NutritionSystemState;
  nutritionPlan: IntegratedNutritionPlan;
  micronutrientAnalysis: MicronutrientsAnalysisResult;
  dailyLogs?: DailyTrackedNutritionTotals[];
  referenceLookup?: FoodReferenceLookupProvider;
}
