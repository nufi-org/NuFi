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
import type {
  AdvisorLiveMealContext,
  DailyTrackedNutritionTotals,
} from "@/src/utils/nutritionSystem";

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

export type UsdaSourceDataType =
  | "foundation"
  | "sr_legacy"
  | "fndds"
  | "branded"
  | "local_catalog"
  | "custom_user"
  | "unknown";

export type IngredientCompleteness = "complete" | "partial" | "missing";

export type PreparationOriginContract =
  | "homemade"
  | "whole_or_minimal"
  | "commercial_standard"
  | "commercial_ultra_processed"
  | "unknown_origin";

export type RecordGroundingStatusContract =
  | "verified_item"
  | "low_confidence"
  | "ambiguous"
  | "unverified_item"
  | "needs_ingredient_check";

export type NutritionalCaveatKind =
  | "cooking_method"
  | "saturated_fat"
  | "trans_fat"
  | "sodium"
  | "liquid_sugar"
  | "added_sugar"
  | "portion_density";

export interface NutritionalCaveatNote {
  kind: NutritionalCaveatKind;
  noteKey: string;
  severity?: "info" | "caution";
}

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
  groundingStatus?: GroundingStatus;
  fdcId?: number | null;
  dataType?: UsdaSourceDataType;
  ingredientsInspected?: boolean;
  ingredientCompleteness?: IngredientCompleteness;
  sourceSyncDate?: string | null;
  preparationOrigin?: PreparationOriginContract;
  recordGroundingStatus?: RecordGroundingStatusContract;
  upfAdditiveFlags?: string[];
  suppressVerifiedBadge?: boolean;
  referenceCitation?: string | null;
  nutritionalCaveats?: NutritionalCaveatNote[];
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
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

export type EvaluationScope = "day_plan" | "partial_day" | "full_day";

export type VerdictMode = "opening_plan" | "provisional" | "full_day";

export type GroundingStatus =
  | "verified"
  | "low_confidence"
  | "ambiguous"
  | "unverified";

export type BudgetState =
  | "within_budget"
  | "near_limit"
  | "over_budget"
  | "unconfigured";

export interface RemainingMacrosSnapshot {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type MealSpacingPattern =
  | "none"
  | "single_meal"
  | "clustered"
  | "balanced"
  | "long_gap"
  | "unverified";

export type MealPacingStatus =
  | "unlogged"
  | "early_light"
  | "on_pace"
  | "front_loaded"
  | "late_low_budget"
  | "over_budget"
  | "unverified";

export type SurfaceConsumerScope =
  | "primary_advisor"
  | "home_insights_card"
  | "compact_widget"
  | "daily_tips"
  | "secondary_unknown";

export interface SuppressedCaveat {
  id: string;
  reason: string;
  supersededBy: string;
}

export interface SourceBasisCaveat {
  dataType: UsdaSourceDataType;
  count: number;
  noteKey: string;
  affectsPrecision: boolean;
}

export interface DataGapSummary {
  lookupFailureCount: number;
  unverifiedItemsCount: number;
  lowConfidenceCount: number;
  missingTimestampCount: number;
  missingIngredientCount: number;
  loqGapCount: number;
  timezoneShiftDetected: boolean;
  targetsConfigured: boolean;
  hasAnyGap: boolean;
}

export interface CompactSignalCounts {
  critical: number;
  caution: number;
  info: number;
  dataGaps: number;
  unverified: number;
}

export interface AdvisorStateFlags {
  lateCaffeineFlag: boolean;
  ramadanFasting: boolean;
  nightShift: boolean;
  giRefluxOrIbs: boolean;
  poorSleep: boolean;
  lateNightCaveatActive: boolean;
  isFastingPattern: boolean;
}

export interface MealTimelineEntry {
  mealSequenceIndex: number;
  mealTime: MealTime;
  mealId?: string | null;
  loggedAt?: string | null;
  timestampIso: string | null;
  timestampLocal: string | null;
  timestampVerified: boolean;
  gapFromPreviousHours: number | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  cumulativeCaloriesSoFar: number;
  cumulativeMacrosSoFar: RemainingMacrosSnapshot;
}

export interface MealTimelineSummary {
  entries: MealTimelineEntry[];
  mealTimestampsLocal: string[];
  mealSpacingHours: number[];
  lastMealSpacingHours: number | null;
  maxGapHours: number | null;
  minGapHours: number | null;
  spacingPattern: MealSpacingPattern;
  pacingStatus: MealPacingStatus;
  cumulativeCaloriesSoFar: number;
  cumulativeMacrosSoFar: RemainingMacrosSnapshot;
  remainingDayFraction: number | null;
  consumedBudgetPct: number | null;
  hasVerifiedMealTimestamps: boolean;
  timezoneShiftDetected: boolean;
  detectedTimezoneOffsets: string[];
  dayFitAdjusted: boolean;
  dayFitDelta: number;
  sequenceFactRef: LocalizedTextRef;
}

export interface AdvisorDiagnostics {
  evaluationScope: EvaluationScope;
  verdictMode: VerdictMode;
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  targetsConfigured: boolean;
  remainingBudgetRatio: number | null;
  budgetState: BudgetState;
  groundingStatus: GroundingStatus;
  lookupFailureCount: number;
  unverifiedItemsCount: number;
  conflictPrecedence: string[];
  appliedPrecedenceOrder: string[];
  suppressedCaveats: SuppressedCaveat[];
  dataGapsSummary: DataGapSummary;
  sourceBasisCaveats: SourceBasisCaveat[];
  signalCounts: CompactSignalCounts;
  timezoneShiftDetected: boolean;
  detectedTimezoneOffsets: string[];
  mealSequenceCount: number;
  mealSpacingHours: number[];
  remainingDayFraction: number | null;
  pacingStatus: MealPacingStatus;
  spacingPattern: MealSpacingPattern;
  sequenceVerified: boolean;
  dayFitDelta: number;
  unmappedInputs?: string[];
  surfaceScope?: SurfaceConsumerScope;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
}

export interface DailyAdvisorContext {
  evaluationScope: EvaluationScope;
  verdictMode: VerdictMode;
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  localTime: string | null;
  timezone: string | null;
  timeOfDay: AdvisorTimeOfDay;
  firstMealLocalTime: string | null;
  hoursSinceLastMeal: number | null;
  loggedMealsCount: number;
  mealSequenceIndex: number | null;
  mealTimestampsLocal: string[];
  mealSpacingHours: number[];
  cumulativeCaloriesSoFar: number;
  cumulativeMacrosSoFar: RemainingMacrosSnapshot;
  remainingDayFraction: number | null;
  mealTimeline: MealTimelineSummary;
  isFirstMealOfDay: boolean;
  isEarlyInDay: boolean;
  suppressDayVerdict: boolean;
  targetsConfigured: boolean;
  remainingCalories: number | null;
  remainingMacros: RemainingMacrosSnapshot | null;
  remainingProtein: number | null;
  remainingCarbs: number | null;
  remainingFat: number | null;
  remainingBudgetRatio: number | null;
  budgetState: BudgetState;
  expectedRemainingMeals: number;
  timezoneShiftDetected: boolean;
  detectedTimezoneOffsets: string[];
  appliedConflictPrecedence: string[];
  appliedPrecedenceOrder: string[];
  suppressedCaveats: SuppressedCaveat[];
  dataGapsSummary: DataGapSummary;
  sourceBasisCaveats: SourceBasisCaveat[];
  signalCounts: CompactSignalCounts;
  stateFlags: AdvisorStateFlags;
  circadianSchedule?: import("./circadianProfile").CircadianSchedule | null;
  hoursUntilBedtime?: number | null;
  unmappedInputs: string[];
  liveMealContext?: AdvisorLiveMealContext | null;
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
  mealSequenceIndex?: number | null;
  timestampLocal?: string | null;
  categoryId?: number;
  qualityTier: FoodQualityTier;
  impactTone: FoodImpactTone;
  lookupStatus: FoodReferenceLookupStatus;
  groundingStatus: GroundingStatus;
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
  fdcId?: number | null;
  dataType?: UsdaSourceDataType;
  ingredientsInspected?: boolean;
  ingredientCompleteness?: IngredientCompleteness;
  sourceSyncDate?: string | null;
  preparationOrigin?: PreparationOriginContract;
  recordGroundingStatus?: RecordGroundingStatusContract;
  referenceCitation?: string | null;
  suppressVerifiedBadge?: boolean;
  nutritionalCaveats?: NutritionalCaveatNote[];
}

export interface FoodQualitySummary {
  totalFoodItems: number;
  wholeCount: number;
  moderateCount: number;
  cautionCount: number;
  ultraProcessedCount: number;
  contextDependentCount: number;
  lowConfidenceCount: number;
  unverifiedCount: number;
  supplementCount: number;
  groundingStatus: GroundingStatus;
  wholeCaloriesPct: number;
  moderateCaloriesPct: number;
  processedCaloriesPct: number;
  unverifiedCaloriesPct: number;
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
  evaluationScope: EvaluationScope;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
  dailyContext: DailyAdvisorContext;
  diagnostics: AdvisorDiagnostics;
  goal: NutritionGoal;
  "healthiness-point": number | null;
  scoreBreakdown: ScoreBreakdown;
  commentsRef: LocalizedTextRef;
  sequenceFactRef: LocalizedTextRef;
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
  liveMealContext?: AdvisorLiveMealContext | null;
}

export interface LocalizedFoodImpact {
  id: string;
  name: string;
  mealTime: MealTime;
  mealSequenceIndex?: number | null;
  timestampLocal?: string | null;
  qualityTier: FoodQualityTier;
  impactTone: FoodImpactTone;
  lookupStatus: FoodReferenceLookupStatus;
  groundingStatus: GroundingStatus;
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
  fdcId?: number | null;
  dataType?: UsdaSourceDataType;
  ingredientsInspected?: boolean;
  ingredientCompleteness?: IngredientCompleteness;
  sourceSyncDate?: string | null;
  preparationOrigin?: PreparationOriginContract;
  recordGroundingStatus?: RecordGroundingStatusContract;
  referenceCitation?: string | null;
  suppressVerifiedBadge?: boolean;
  nutritionalCaveats?: NutritionalCaveatNote[];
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
  evaluationScope: EvaluationScope;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
  dailyContext: DailyAdvisorContext;
  diagnostics: AdvisorDiagnostics;
  comments: string;
  sequenceFact: string;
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
  liveMealContext?: AdvisorLiveMealContext | null;
}

export interface RecommendationEngineInput {
  date: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  surfaceScope?: SurfaceConsumerScope;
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
  liveMealContext?: AdvisorLiveMealContext | null;
}

export interface UnifiedAdvisorSelection {
  isUnifiedContractValid: boolean;
  downgradedToUnverified: boolean;
  downgradeReason: string | null;
  consumerScope: SurfaceConsumerScope;
  evaluationScope: EvaluationScope | null;
  groundingStatus: GroundingStatus | null;
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  budgetState: BudgetState;
  targetsConfigured: boolean;
  signalCounts: CompactSignalCounts;
  dataGapsSummary: DataGapSummary | null;
  sourceBasisCaveats: SourceBasisCaveat[];
  suppressedCaveats: SuppressedCaveat[];
  appliedPrecedenceOrder: string[];
  stateFlags: AdvisorStateFlags | null;
  rulesetVersion: string | null;
}
