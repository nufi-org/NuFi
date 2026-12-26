export type NutritionSystemMode = "standard" | "recommended" | "advanced";

export type BiologicalSex = "male" | "female";

export type NutritionGoal = "cut" | "bulk" | "maintain";

export type GoalPace = "conservative" | "moderate" | "aggressive";

export type PhysiologicalStatus =
  | "standard"
  | "pregnant"
  | "lactating"
  | "postpartum"
  | "medical_condition";

export type BodyFatInputMethod = "direct" | "circumference";

export type DietaryPattern =
  | "omnivore"
  | "vegetarian"
  | "vegan"
  | "pescatarian";

export type SunExposureLevel = "minimal" | "moderate" | "high";

export type StandardActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "very"
  | "extra";

export type Tier2ExerciseType =
  | "endurance"
  | "resistance"
  | "explosive"
  | "mixed"
  | "mobility";

export type Tier2ExerciseIntensity =
  | "light"
  | "moderate"
  | "heavy"
  | "very_heavy";

export type Tier2DailyWorkLevel =
  | "desk"
  | "standing"
  | "light_movement"
  | "moderate_active"
  | "heavy_physical";

export type Tier2EatingHabit =
  | "healthy_balanced"
  | "vegan_plant"
  | "frequent_fast_food"
  | "typical_mixed"
  | "high_protein_clean";

/** 1 primary morning reading + 1 optional verification reading when needed */
export type CircumferenceSiteReadings = [number | null, number | null];

export interface CircumferenceReadings {
  neck: CircumferenceSiteReadings;
  waist: CircumferenceSiteReadings;
  hip: CircumferenceSiteReadings;
  /** Optional shape-tracking fields only (excluded from BF% calculation) */
  chest: number | null;
  thigh: number | null;
}

export interface CircumferenceAverages {
  neckCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  chestCm: number | null;
  thighCm: number | null;
}

export interface FoodSourcesProfile {
  dietaryPattern: DietaryPattern;
  proteinSources: string[];
  fatSources: string[];
  fiberSources: string[];
  notes: string;
}

export interface CorePhysiologyProfile {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
  goal: NutritionGoal;
  goalPace: GoalPace;
  physiologicalStatus: PhysiologicalStatus;
  healthConditions: string;
  medications: string;
  labResults: string;
  bodyFatMethod: BodyFatInputMethod;
  directBodyFatPct: number | null;
  circumferences: CircumferenceReadings;
  visualAssessmentNotes: string;
  performanceNotes: string;
  foodSources: FoodSourcesProfile;
  sunExposure: SunExposureLevel;
  dailyWaterTargetMl: number;
  dailyWaterLoggedMl: number;
  waterConsistencyDays: number;
  mealsPerDay: number;
  mainMealOrder?: string[];
  takesSupplements: boolean;
  showWorkoutMeals: boolean;
  /** @deprecated Drink shortcut is always shown; kept optional for legacy snapshot compatibility. */
  showDrinkShortcut?: boolean;
  highMuscleMassAthlete: boolean;
  standardActivityLevel: StandardActivityLevel;
  healthStatusConfirmed: boolean;
  doesExercise: boolean;
  exerciseType: Tier2ExerciseType;
  exerciseIntensity: Tier2ExerciseIntensity;
  dailyWorkLevel: Tier2DailyWorkLevel;
  currentEatingHabit: Tier2EatingHabit;
  /** Optional HH:MM local wake time override (e.g. "06:30") for circadian pacing */
  usualWakeTime?: string | null;
  /** Optional HH:MM local bedtime override (e.g. "01:00") for circadian pacing */
  usualBedtime?: string | null;
  /** Optional structured P1 allergies (e.g. dairy, gluten, peanuts, tree_nuts, shellfish) */
  allergies?: string[];
  /** Optional structured P2 religious/ethical dietary rules (e.g. halal, kosher) */
  religiousDietaryRules?: string[];
  /** Optional explicit banned ingredients */
  ingredientBans?: string[];
  /** Optional practical constraints (budget, prep time, ready meals) */
  practicalConstraints?: string[];
}

export type DayOfWeek =
  | "saturday"
  | "sunday"
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday";

export type DayExertionTier = "rest" | "light" | "moderate" | "high";

export type WorkMovementLevel =
  | "sedentary"
  | "light_standing"
  | "moderate_active"
  | "heavy_physical";

export type WalkingPace = "easy" | "brisk" | "incline";

export type EffortMethod =
  | "near_failure"
  | "explosive"
  | "controlled_endurance";

export type WorkoutTiming =
  | "morning"
  | "midday"
  | "afternoon"
  | "evening"
  | "none";

export type AdherenceStatus = "as_planned" | "adjusted" | "missed";

export type WakeFeeling = "refreshed" | "neutral" | "fatigued";

export type MenstrualCyclePhase =
  | "not_applicable"
  | "menstrual"
  | "follicular"
  | "ovulatory"
  | "luteal";

export type DailyStateTag =
  | "good_sleep"
  | "poor_sleep"
  | "high_energy"
  | "low_energy"
  | "headache_gi"
  | "late_caffeine"
  | "menstrual_shift"
  | "high_stress";

export interface DailyExecutionStateLog {
  adherenceStatus: AdherenceStatus;
  adjustmentNotes?: string;
  stateTags: DailyStateTag[];
  /** Optional on-demand / weekly review details */
  sleepHours?: number | null;
  sleepQuality?: 1 | 2 | 3 | 4 | 5 | null;
  wakeFeeling?: WakeFeeling | null;
  energyLevel?: 1 | 2 | 3 | 4 | 5 | null;
  mealsCompleted?: number | null;
  headachesOrSymptoms?: string;
  overallDayQuality?: 1 | 2 | 3 | 4 | 5 | null;
  caffeineTiming?: string;
  mealTimingNotes?: string;
  menstrualCyclePhase?: MenstrualCyclePhase;
  /** Optional HH:MM per-day usual bedtime override for circadian pacing */
  usualBedtime?: string | null;
}

export interface DayScheduleEntry {
  day: DayOfWeek;
  /** Primary daily exertion/activity weight used for TDEE & carb weighting */
  exertionTier: DayExertionTier;
  /** Optional movement & workout overrides */
  workMovement: WorkMovementLevel;
  nonExerciseSteps?: number | null;
  mandatoryWalkingMinutes?: number | null;
  walkingPace: WalkingPace;
  hasTraining: boolean;
  sportType?: string;
  targetMuscles?: string;
  effortMethod: EffortMethod;
  setsCount?: number | null;
  trainingDurationMinutes?: number | null;
  workoutTiming: WorkoutTiming;
  /** Optional structured per-day context overrides for isolated day handling */
  dayContextFlags?: (
    | "fasting"
    | "heavy_training"
    | "travel"
    | "deload"
    | "sleep_debt"
    | "high_stress"
  )[];
  executionLog: DailyExecutionStateLog;
}

export interface CalibrationCheckIn {
  id: string;
  date: string; // YYYY-MM-DD
  morningWeightKg: number;
  waistCm: number | null;
  caloriesLogged: number;
  adherencePct: number;
  fastedMorningWeighIn: boolean;
  hydrationConsistent: boolean;
  sleepHours: number | null;
  hasSymptomsOrDisruption: boolean;
}

export interface CalibrationSettings {
  programStartDate: string; // YYYY-MM-DD
  weeksInDeficit: number;
  lastComprehensiveReviewDate: string;
  manualCalorieAdjustmentKcal: number;
}

export interface TierProgressionMeta {
  initialTier: NutritionSystemMode;
  earlySwitchTier: NutritionSystemMode | null;
  dismissedNudges: {
    recommended?: boolean;
    advanced?: boolean;
  };
}

export type SemanticParseStatus =
  | "ok"
  | "needs_confirmation"
  | "fallback"
  | "empty";

export type SemanticParseProvenance =
  | "local_semantic_lexicon"
  | "disabled_fallback"
  | "empty";

export interface NutritionAuditReason {
  id: string;
  code: string;
  status: "needs_confirmation" | "applied" | "blocked";
  precedence: "P1" | "P2" | "P3" | "P4";
  messageKey: string;
  detail: string;
  rawText?: string;
  parserVersion: string;
  timestamp: string;
}

export interface NutritionSystemState {
  systemTier: NutritionSystemMode;
  profile: CorePhysiologyProfile;
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>;
  checkIns: CalibrationCheckIn[];
  calibration: CalibrationSettings;
  progressionMeta?: TierProgressionMeta;
  /** Optional versioning & migration metadata (backward compatible) */
  schemaVersion?: string;
  parserVersion?: string;
  rulesVersion?: string;
  drisVersion?: string;
  semanticParsingEnabled?: boolean;
  migratedFromLegacy?: boolean;
  /** Default is "isolated" so single-day overrides never silently distort the other 6 days */
  scheduleBaselineMode?: "isolated" | "rebalanced";
  auditLog?: NutritionAuditReason[];
  updatedAt: string;
}

/* ---------- Computed Results ---------- */

export interface BodyCompositionResult {
  circumferenceAverages: CircumferenceAverages;
  navyBodyFatPct: number | null;
  effectiveBodyFatPct: number | null;
  bodyFatSource: "direct" | "navy_circumference" | "estimated_fallback";
  lbmKg: number;
  fmKg: number;
  waistToHeightRatio: number | null;
  highMuscleMassDetected: boolean;
  highBodyFatDetected: boolean;
  medicalConsultationRequired: boolean;
  medicalConsultationReasons: string[];
  accuracyLimitNoticeKey: string;
}

export interface DayEnergyBreakdown {
  day: DayOfWeek;
  bmrKcal: number;
  workNeatKcal: number;
  walkingKcal: number;
  trainingKcal: number;
  totalDayTdeeKcal: number;
  relativeWeight: number;
  adherenceMultiplier: number;
  demandTier: DayExertionTier;
}

export interface EnergyExpenditureResult {
  mifflinBmrKcal: number;
  lbmEquationUsed: "katch_mcardle" | "cunningham";
  lbmBmrKcal: number;
  combinedBmrKcal: number;
  weeklyAverageTdeeKcal: number;
  days: Record<DayOfWeek, DayEnergyBreakdown>;
}

export interface FatBreakdown {
  totalGrams: number;
  totalKcal: number;
  saturatedCapGrams: number; // < 10% total calories
  saturatedTargetGrams: number; // practical real-food ~7-8%
  transFatCapGrams: 0;
  floorGramsPerKg: number;
  unsaturatedFocusNoteKey: string;
}

export interface MealMacroSlice {
  mealIndex: number;
  labelKey: string;
  slotId?: string;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  kcal: number;
}

export interface DayMacroAllocation {
  day: DayOfWeek;
  targetKcal: number;
  proteinGrams: number;
  fatGrams: number;
  carbsGrams: number;
  fiberGrams: number;
  carbBiasMultiplier: number;
  workoutCarbFocusGrams: number;
  isIsolatedOverride?: boolean;
  overrideDeltaKcal?: number;
  overrideReason?: string | null;
  meals: MealMacroSlice[];
}

export interface MacrosAndFiberResult {
  weeklyAverageTargetKcal: number;
  goalDeltaKcal: number;
  safetyBoundsApplied: boolean;
  safetyGuardOverrodeManualAdjustment?: boolean;
  rebalanceMode?: "isolated" | "rebalanced";
  weeklyPlannedBaselineKcal?: number;
  minSafeCalories: number;
  proteinGramsPerDay: number;
  proteinReferenceMassKg: number;
  proteinBasis: "lbm" | "adjusted_target_mass";
  proteinGramsPerKgBasis: number;
  fatBreakdown: FatBreakdown;
  weeklyAverageCarbsGrams: number;
  fiberTargetGrams: number;
  fiberRange: { min: number; max: number };
  days: Record<DayOfWeek, DayMacroAllocation>;
  weeklyAverageVerification: {
    avgKcal: number;
    avgProtein: number;
    avgFat: number;
    avgCarbs: number;
  };
}

export type MicronutrientCategory = "primary_exertion" | "secondary_reference";

export type MicronutrientKind = "vitamin" | "mineral";

export type MicronutrientUlScope =
  | "total"
  | "supplement_or_fortified"
  | "preformed_retinol"
  | "cdrr"
  | "none";

export type MicronutrientCadence = "daily" | "weekly_averaged";

export type MicronutrientSeverityStatus =
  | "optimal"
  | "attention_low"
  | "attention_high"
  | "critical_low"
  | "critical_high"
  | "no_data";

export type MicronutrientTrendDirection =
  | "rising"
  | "falling"
  | "stable"
  | "insufficient_data";

export interface MicronutrientTarget {
  id: string;
  kind: MicronutrientKind;
  category: MicronutrientCategory;
  nameKey: string;
  unit: "mg" | "mcg" | "g";
  driType: "RDA" | "AI";
  baseDri: number;
  adjustedTarget: number;
  ul: number | null; // null if no established UL
  ear?: number | null; // Estimated Average Requirement when established
  ulScope?: MicronutrientUlScope;
  cadence?: MicronutrientCadence;
  exertionUpliftNoteKey?: string;
  bioavailabilityNoteKey?: string;
  nonExertionalNoticeKey?: string;
  targetShiftReasonKey?: string;
  targetShiftParams?: Record<string, string | number>;
  isShiftedFromBaseline?: boolean;
  shiftDelta?: number;
  shiftPercent?: number;
}

export interface MicronutrientsResult {
  primaryExertion: MicronutrientTarget[];
  secondaryReference: MicronutrientTarget[];
  recommendedHydrationMl: number;
  hydrationIncludesSweatBuffer: boolean;
  plantIronBioavailabilityActive: boolean;
  plantZincBioavailabilityActive?: boolean;
  plantIronMultiplier?: number;
  plantZincMultiplier?: number;
  ironUlCapped?: boolean;
  zincUlCapped?: boolean;
  drisVersion?: string;
  sunExposureLowNotice: boolean;
  clinicalLabReferenceNoticeKey: string;
}

export interface MicronutrientAnalyzedItem {
  id: string;
  kind: MicronutrientKind;
  category: MicronutrientCategory;
  nameKey: string;
  unit: "mg" | "mcg" | "g";
  driType: "RDA" | "AI";
  cadence: MicronutrientCadence;
  baseDri: number;
  ear: number | null;
  personalizedTarget: number;
  ul: number | null;
  ulScope: MicronutrientUlScope;
  todayIntake: number | null;
  todayFoodIntake: number | null;
  todaySupplementalIntake: number;
  weeklyAverageIntake: number | null;
  weeklyFoodAverageIntake: number | null;
  weeklySupplementalAverage: number;
  evaluatedIntake: number | null;
  evaluatedFoodIntake: number | null;
  evaluatedSupplementalIntake: number;
  delta: number | null;
  deltaPct: number | null;
  status: MicronutrientSeverityStatus;
  trendDirection: MicronutrientTrendDirection;
  loggedDaysCount: number;
  loggedZeroDays: number;
  unloggedDaysCount: number;
  foodSourcesKey: string;
  guidanceKey: string | null;
  exertionUpliftNoteKey?: string;
  bioavailabilityNoteKey?: string;
  nonExertionalNoticeKey?: string;
  isIodineSparse?: boolean;
  targetShiftReasonKey?: string;
  targetShiftParams?: Record<string, string | number>;
  isShiftedFromBaseline?: boolean;
  shiftDelta?: number;
  shiftPercent?: number;
}

export interface MicronutrientInteractionAlert {
  id: string;
  severity: "info" | "warning";
  titleKey: string;
  bodyKey: string;
  nutrientIds: string[];
}

export interface ActivityFallbackNotices {
  hasMissingActivityInputs: boolean;
  missingSport: boolean;
  missingIntensity: boolean;
  missingWork: boolean;
  tier1StandardMode: boolean;
}

export interface MicronutrientsAnalysisResult {
  selectedDate: string;
  dayOfWeek: DayOfWeek;
  tier: NutritionSystemMode;
  evaluationMode?: "cadence_default" | "selected_day_only";
  dayContext: {
    hasTrainingDay: boolean;
    adherenceStatus: AdherenceStatus;
    sportLabel: string | null;
    sportCategory: "endurance" | "resistance" | "explosive" | "mixed" | "mobility" | "none";
    exertionTier: DayExertionTier;
    workDemandLevel: string;
    dailySweatMinutes: number;
    menstrualPhase: MenstrualCyclePhase | "not_applicable";
  };
  targetDriverKeys: string[];
  recommendedHydrationMl: number;
  todayWaterMl: number;
  completenessScore: number;
  missingInputKeys: string[];
  activityFallbackNotices?: ActivityFallbackNotices;
  windowDays: number;
  loggedDaysCount: number;
  microLoggedDaysCount: number;
  supplementOnlyDaysCount: number;
  unloggedDaysCount: number;
  waterOnlyDaysCount: number;
  macroOnlyDaysCount: number;
  todayHasFoodLog: boolean;
  todayHasMicroData: boolean;
  todayHasSupplementData: boolean;
  dailyCalorieTarget?: number;
  minPlausibleDayCalories?: number;
  selectedDayCalories?: number;
  isSelectedDayUnderlogged?: boolean;
  underloggedWindowDates?: string[];
  items: MicronutrientAnalyzedItem[];
  countsByStatus: Record<MicronutrientSeverityStatus, number>;
  interactions: MicronutrientInteractionAlert[];
  requiresMedicalReview: boolean;
  clinicalNoticeKey: string;
  hasUnmappedUserContext?: boolean;
  unmappedMedicalCuesCount?: number;
}

export interface StabilityCheckResult {
  isStable: boolean;
  score: number; // 0-100
  checks: {
    sufficientDays: boolean;
    adherenceOk: boolean;
    weighInConditionsOk: boolean;
    hydrationConsistent: boolean;
    sleepAndStateOk: boolean;
    waistTracked: boolean;
  };
  blockerKeys: string[];
}

export interface CalibrationResult {
  stability: StabilityCheckResult;
  totalTrackedDays: number;
  excludedShiftDays: number;
  analyzableDays: number;
  trueTdeeReady: boolean;
  trueTdeeKcal: number | null;
  estimatedVsTrueDeltaKcal: number | null;
  avgIntakeInWindowKcal: number | null;
  weightTrendKgPerWeek: number | null;
  recommendedAdjustmentKcal: number; // 0 or +-100..200
  adjustmentReasonKey: string;
  recalibrationIntervalWeeks: string;
  comprehensiveReviewDue: boolean;
  weeksSinceLastReview: number;
  dietBreakRecommended: boolean;
}

export interface StandardTierSummary {
  bmrKcal: number;
  activityLevel: StandardActivityLevel;
  activityFactor: number;
  tdeeKcal: number;
  goalDeltaKcal: number;
  targetCalories: number;
  safetyBoundsApplied: boolean;
  manualCalorieAdjustmentAppliedKcal?: number;
  safetyGuardOverrodeManualAdjustment?: boolean;
  proteinGrams: number;
  fatGrams: number;
  carbsGrams: number;
  medicalConsultationRequired: boolean;
  medicalConsultationReasons: string[];
}

export interface RecommendedTierSummary {
  mifflinBmrKcal: number;
  lbmBmrKcal: number;
  lbmEquationUsed: "katch_mcardle" | "cunningham";
  combinedBmrKcal: number;
  workNeatKcal: number;
  exerciseDailyKcal: number;
  tdeeKcal: number;
  goalDeltaKcal: number;
  targetCalories: number;
  safetyBoundsApplied: boolean;
  manualCalorieAdjustmentAppliedKcal?: number;
  safetyGuardOverrodeManualAdjustment?: boolean;
  proteinGrams: number;
  proteinBasis: "lbm" | "adjusted_target_mass";
  proteinGramsPerKgBasis: number;
  proteinGramsPerKgWeight: number;
  fatGrams: number;
  saturatedCapGrams: number;
  saturatedTargetGrams: number;
  carbsGrams: number;
  fiberGrams: number;
  fiberRange: { min: number; max: number };
  recommendedHydrationMl: number;
  bmi: number;
  bmiCategoryKey: "underweight" | "normal" | "overweight" | "obesity";
  ffmi: number;
  waistRiskKey: "healthy" | "elevated" | "high" | null;
  estimatedWeeklyWeightChangeKg: number;
  dietInsightKey: string;
  coreMicronutrients: MicronutrientTarget[];
  medicalConsultationRequired: boolean;
  medicalConsultationReasons: string[];
}

export interface IntegratedNutritionPlan {
  standard: StandardTierSummary;
  recommended: RecommendedTierSummary;
  bodyComposition: BodyCompositionResult;
  energy: EnergyExpenditureResult;
  macros: MacrosAndFiberResult;
  micronutrients: MicronutrientsResult;
  calibration: CalibrationResult;
}
