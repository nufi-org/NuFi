import type {
  CorePhysiologyProfile,
  DayExertionTier,
  DayScheduleEntry,
  NutritionSystemState,
  StandardActivityLevel,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";
import {
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "@/src/utils/nutritionSystem/energyExpenditure";
import { classifySportType } from "@/src/utils/nutritionSystem/micronutrientAnalysis";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import type {
  ClinicalConditionFlags,
  ResolvedSportContext,
  TimeOfDayPhase,
} from "../types";

type ClinicalFlagKey = Exclude<keyof ClinicalConditionFlags, "hasAnyClinicalNote">;

interface ClinicalFlagRule {
  readonly key: ClinicalFlagKey;
  readonly fallbackRe: RegExp;
  readonly allergyRe?: RegExp;
  readonly semanticAllergyCode?: string;
}

const CLINICAL_FLAG_RULES: readonly ClinicalFlagRule[] = [
  {
    key: "diabetesOrInsulinResistance",
    fallbackRe:
      /(diabet|prediabet|insulin resistance|hba1c|a1c|glucose|metformin|glucophage|insulin|سكري|مقاومة.?انسولين|تراكمي|جلوكوز)/,
  },
  {
    key: "hypertension",
    fallbackRe:
      /(hypertens|high blood pressure|blood pressure|\bbp\b|amlodipine|lisinopril|losartan|ضغط)/,
  },
  {
    key: "dyslipidemia",
    fallbackRe:
      /(cholesterol|\bldl\b|triglycerid|hyperlipid|dyslipid|statin|كوليسترول|دهون.?ثلاثية)/,
  },
  {
    key: "anemiaOrLowIron",
    fallbackRe:
      /(anemia|anaemia|iron defic|low iron|ferritin|hemoglobin|أنيميا|فقر.?دم|نقص.?حديد)/,
  },
  {
    key: "kidneyCaution",
    fallbackRe:
      /(kidney disease|renal|\bckd\b|creatinine|egfr|nephro|فشل.?كلوي|مرض.?الكلى|قصور.?كلوي)/,
  },
  {
    key: "kidneyStones",
    fallbackRe:
      /(kidney stone|renal stone|nephrolith|oxalate|حصوة|حصوات|حصى.?الكلى)/,
  },
  {
    key: "gout",
    fallbackRe: /(gout|uric acid|hyperuric|نقرس|حمض.?اليوريك)/,
  },
  {
    key: "thyroid",
    fallbackRe:
      /(thyroid|hypothyroid|hyperthyroid|hashimoto|\btsh\b|levothyroxine|غدة.?درقية|ثايروكسين)/,
  },
  {
    key: "giRefluxOrIbs",
    fallbackRe:
      /(gerd|reflux|acid reflux|gastritis|ulcer|\bibs\b|bloating|constipation|diarrhea|ارتجاع|حموضة|قولون|انتفاخ)/,
  },
  {
    key: "celiac",
    allergyRe: /gluten|wheat|celiac/i,
    semanticAllergyCode: "allergy_gluten",
    fallbackRe:
      /(celiac|coeliac|gluten intolerance|gluten allergy|gluten-?free|سيلياك|جلوتين)/,
  },
  {
    key: "lactoseIntolerance",
    allergyRe: /dairy|milk|lactose/i,
    semanticAllergyCode: "allergy_dairy",
    fallbackRe:
      /(lactose|milk intolerance|dairy intolerance|لاكتوز|حساسية.?الحليب)/,
  },
  {
    key: "fattyLiver",
    fallbackRe: /(fatty liver|nafld|masld|nash|steatosis|دهون.?الكبد|كبد.?دهني)/,
  },
  {
    key: "osteoporosis",
    fallbackRe: /(osteoporos|osteopen|low bone density|هشاشة.?العظام)/,
  },
  {
    key: "migraine",
    fallbackRe: /(migraine|chronic headache|شقيقة|صداع.?نصفي)/,
  },
  {
    key: "heartFailure",
    fallbackRe:
      /(heart failure|\bchf\b|edema|oedema|fluid retention|قصور.?القلب|احتباس.?السوائل)/,
  },
  {
    key: "gallbladderCare",
    fallbackRe: /(gallstone|gallbladder|cholecyst|مرارة)/,
  },
  {
    key: "pcos",
    fallbackRe: /(pcos|polycystic|تكيس)/,
  },
  {
    key: "vitaminDLow",
    fallbackRe: /(vitamin d|vit d|25-oh|فيتامين.?د)/,
  },
  {
    key: "glp1Medication",
    fallbackRe:
      /(ozempic|wegovy|mounjaro|zepbound|saxenda|semaglutide|tirzepatide|glp-?1|أوزمبيك|مونجارو)/,
  },
  {
    key: "warfarinOrAnticoagulant",
    fallbackRe: /(warfarin|coumadin|marevan|وارفارين|كومادين)/,
  },
  {
    key: "corticosteroids",
    fallbackRe:
      /(prednisone|prednisolone|cortisone|dexamethasone|steroid|كورتيزون|ستيرويد)/,
  },
  {
    key: "ppiOrMetforminB12",
    fallbackRe:
      /(omeprazole|pantoprazole|esomeprazole|nexium|\bppi\b|metformin|glucophage|أوميبرازول|ميتفورمين)/,
  },
  {
    key: "grapefruitSensitiveMed",
    fallbackRe:
      /(atorvastatin|simvastatin|lipitor|nifedipine|amlodipine|أتورفاستاتين|أملوديبين)/,
  },
  {
    key: "antibiotics",
    fallbackRe:
      /(antibiotic|amoxicillin|azithromycin|ciprofloxacin|doxycycline|مضاد.?حيوي)/,
  },
];

const evaluateClinicalRule = ({
  rule,
  activeCodes,
  combinedLower,
  allergies,
  semanticParsingEnabled,
}: {
  rule: ClinicalFlagRule;
  activeCodes: Readonly<Record<string, boolean>>;
  combinedLower: string;
  allergies: readonly string[];
  semanticParsingEnabled: boolean;
}): boolean => {
  const allergyHit =
    rule.allergyRe !== undefined &&
    allergies.some((allergy) => rule.allergyRe?.test(allergy));
  if (allergyHit) return true;
  if (semanticParsingEnabled) {
    const allergyCodeActive =
      rule.semanticAllergyCode !== undefined &&
      Boolean(activeCodes[rule.semanticAllergyCode]);
    return Boolean(activeCodes[rule.key]) || allergyCodeActive;
  }
  return rule.fallbackRe.test(combinedLower);
};

export const extractClinicalFlags = (
  profile: Pick<
    CorePhysiologyProfile,
    "healthConditions" | "medications" | "labResults" | "physiologicalStatus"
  > & { allergies?: string[]; religiousDietaryRules?: string[] },
  semanticParsingEnabled = true,
): ClinicalConditionFlags => {
  const combinedRaw = [
    profile.healthConditions ?? "",
    profile.medications ?? "",
    profile.labResults ?? "",
  ]
    .filter(Boolean)
    .join(" . ");

  const parsed = parseNutritionText(combinedRaw, {
    field: "healthConditions",
    enabled: semanticParsingEnabled,
    activeAllergies: profile.allergies,
    activeReligiousRules: profile.religiousDietaryRules,
  });
  const combinedLower = combinedRaw.toLowerCase();
  const allergies = profile.allergies ?? [];

  const entries = CLINICAL_FLAG_RULES.map((rule) => [
    rule.key,
    evaluateClinicalRule({
      rule,
      activeCodes: parsed.activeCodes,
      combinedLower,
      allergies,
      semanticParsingEnabled,
    }),
  ] as const);

  const flags = Object.fromEntries(entries) as Record<ClinicalFlagKey, boolean>;
  return {
    ...flags,
    hasAnyClinicalNote:
      profile.physiologicalStatus === "medical_condition" ||
      combinedRaw.trim().length > 0,
  };
};

const STANDARD_EXERTION_TIER: Readonly<Record<StandardActivityLevel, DayExertionTier>> = {
  sedentary: "rest",
  light: "light",
  moderate: "moderate",
  very: "moderate",
  extra: "high",
};

const RECOMMENDED_DURATION_MINUTES: Readonly<Record<Tier2ExerciseIntensity, number>> = {
  light: 25,
  moderate: 45,
  heavy: 60,
  very_heavy: 75,
};

const resolveStandardSportContext = (
  profile: CorePhysiologyProfile,
  dailySweatMinutes: number,
): ResolvedSportContext => {
  const level = profile.standardActivityLevel;
  const active = level === "moderate" || level === "very" || level === "extra";
  return {
    hasTrainingToday: active,
    discipline: active ? "mixed" : "none",
    sportLabel: null,
    targetMuscles: null,
    exertionTier: STANDARD_EXERTION_TIER[level] ?? "rest",
    workoutTiming: active ? "afternoon" : "none",
    durationMinutes: active ? 45 : 0,
    setsCount: 0,
    steps: level === "sedentary" ? 3500 : 7500,
    walkingMinutes: 20,
    adherenceStatus: "as_planned",
    dailySweatMinutes,
  };
};

const RECOMMENDED_WORK_STEPS: Readonly<
  Record<CorePhysiologyProfile["dailyWorkLevel"], number>
> = {
  desk: 4000,
  standing: 6500,
  light_movement: 8000,
  moderate_active: 9500,
  heavy_physical: 11000,
};

const isHeavyExerciseIntensity = (
  intensity: CorePhysiologyProfile["exerciseIntensity"],
): boolean => intensity === "heavy" || intensity === "very_heavy";

const resolveRecommendedExertionTier = (
  profile: CorePhysiologyProfile,
  active: boolean,
): DayExertionTier => {
  if (!active) return "rest";
  if (profile.exerciseType === "mobility") return "light";
  return isHeavyExerciseIntensity(profile.exerciseIntensity)
    ? "high"
    : "moderate";
};

const resolveRecommendedDuration = (
  active: boolean,
  intensity: CorePhysiologyProfile["exerciseIntensity"],
): number =>
  active ? (RECOMMENDED_DURATION_MINUTES[intensity] ?? 25) : 0;

const resolveRecommendedSportContext = (
  profile: CorePhysiologyProfile,
  dailySweatMinutes: number,
): ResolvedSportContext => {
  const active = Boolean(profile.doesExercise);
  const intensity = profile.exerciseIntensity;
  return {
    hasTrainingToday: active,
    discipline: active ? (profile.exerciseType ?? "mixed") : "none",
    sportLabel: active ? profile.exerciseType : null,
    targetMuscles: null,
    exertionTier: resolveRecommendedExertionTier(profile, active),
    workoutTiming: active ? "afternoon" : "none",
    durationMinutes: resolveRecommendedDuration(active, intensity),
    setsCount: 0,
    steps: RECOMMENDED_WORK_STEPS[profile.dailyWorkLevel] ?? 6500,
    walkingMinutes: 25,
    adherenceStatus: "as_planned",
    dailySweatMinutes,
  };
};

const positiveOrDefault = (
  value: number | null | undefined,
  fallback: number,
): number => (typeof value === "number" && value > 0 ? value : fallback);

const nonNegativeOrDefault = (
  value: number | null | undefined,
  fallback: number,
): number => (typeof value === "number" && value >= 0 ? value : fallback);

const isModerateOrHighTier = (tier: DayExertionTier): boolean =>
  tier === "moderate" || tier === "high";

const resolveAdvancedDiscipline = ({
  state,
  dayEntry,
  hasTrainingToday,
}: {
  state: NutritionSystemState;
  dayEntry: DayScheduleEntry;
  hasTrainingToday: boolean;
}): ResolvedSportContext["discipline"] => {
  if (!hasTrainingToday) return "none";
  const classified = classifySportType(
    dayEntry.sportType,
    state.semanticParsingEnabled !== false,
  );
  if (classified) return classified;
  return state.profile.doesExercise ? state.profile.exerciseType : "mixed";
};

const resolveAdvancedExertionTier = ({
  plannedTier,
  adherenceStatus,
  tierHasTraining,
}: {
  plannedTier: DayExertionTier;
  adherenceStatus: ResolvedSportContext["adherenceStatus"];
  tierHasTraining: boolean;
}): DayExertionTier => {
  if (adherenceStatus === "missed" && tierHasTraining) return "rest";
  return plannedTier;
};

const trimmedOrNull = (value: string | undefined): string | null =>
  value?.trim() || null;

const resolveAdvancedTrainingState = (
  dayEntry: DayScheduleEntry,
  plannedTier: DayExertionTier,
) => {
  const adherenceStatus = dayEntry.executionLog?.adherenceStatus ?? "as_planned";
  const tierHasTraining =
    Boolean(dayEntry.hasTraining) || isModerateOrHighTier(plannedTier);
  return {
    adherenceStatus,
    tierHasTraining,
    hasTrainingToday: tierHasTraining && adherenceStatus !== "missed",
  };
};

const resolveAdvancedDurationAndSets = ({
  dayEntry,
  tierDefaults,
  hasTrainingToday,
}: {
  dayEntry: DayScheduleEntry;
  tierDefaults: (typeof EXERTION_TIER_DEFAULTS)[DayExertionTier];
  hasTrainingToday: boolean;
}) => ({
  durationMinutes: hasTrainingToday
    ? positiveOrDefault(dayEntry.trainingDurationMinutes, tierDefaults.defaultTrainMin)
    : 0,
  setsCount: hasTrainingToday
    ? positiveOrDefault(dayEntry.setsCount, tierDefaults.defaultSets)
    : 0,
});

const resolveAdvancedSportContext = (
  state: NutritionSystemState,
  dayEntry: DayScheduleEntry,
  dailySweatMinutes: number,
): ResolvedSportContext => {
  const plannedTier = resolveEffectiveExertionTier(dayEntry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const { adherenceStatus, tierHasTraining, hasTrainingToday } =
    resolveAdvancedTrainingState(dayEntry, plannedTier);

  return {
    hasTrainingToday,
    discipline: resolveAdvancedDiscipline({ state, dayEntry, hasTrainingToday }),
    sportLabel: trimmedOrNull(dayEntry.sportType),
    targetMuscles: trimmedOrNull(dayEntry.targetMuscles),
    exertionTier: resolveAdvancedExertionTier({
      plannedTier,
      adherenceStatus,
      tierHasTraining,
    }),
    workoutTiming: dayEntry.workoutTiming ?? "none",
    ...resolveAdvancedDurationAndSets({ dayEntry, tierDefaults, hasTrainingToday }),
    steps: nonNegativeOrDefault(dayEntry.nonExerciseSteps, tierDefaults.defaultSteps),
    walkingMinutes: nonNegativeOrDefault(
      dayEntry.mandatoryWalkingMinutes,
      tierDefaults.defaultWalkMin,
    ),
    adherenceStatus,
    dailySweatMinutes,
  };
};

export const resolveSportContext = (
  state: NutritionSystemState,
  dayEntry: DayScheduleEntry | undefined,
  dailySweatMinutes: number,
): ResolvedSportContext => {
  if (state.systemTier === "standard") {
    return resolveStandardSportContext(state.profile, dailySweatMinutes);
  }
  if (state.systemTier === "recommended" || !dayEntry) {
    return resolveRecommendedSportContext(state.profile, dailySweatMinutes);
  }
  return resolveAdvancedSportContext(state, dayEntry, dailySweatMinutes);
};

const resolveFullDayMealThreshold = (
  configuredMealsPerDay: number | undefined,
): number => {
  const configured =
    typeof configuredMealsPerDay === "number" && configuredMealsPerDay > 0
      ? Math.round(configuredMealsPerDay)
      : 3;
  return Math.max(3, configured);
};

const isEveningOrNightPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "evening" || phase === "night";

export const resolveEvaluationScope = (params: {
  loggedMealsCount: number;
  timeOfDayPhase: TimeOfDayPhase;
  timeBindingApplied: boolean;
  configuredMealsPerDay?: number;
}): "day_plan" | "partial_day" | "full_day" => {
  if (params.loggedMealsCount <= 0) return "day_plan";
  if (params.loggedMealsCount === 1) return "partial_day";

  const fullDayMealThreshold = resolveFullDayMealThreshold(
    params.configuredMealsPerDay,
  );
  if (params.timeOfDayPhase === "past_day") return "full_day";
  if (params.loggedMealsCount >= fullDayMealThreshold) return "full_day";
  if (!params.timeBindingApplied) return "partial_day";
  if (isEveningOrNightPhase(params.timeOfDayPhase)) return "full_day";
  return "partial_day";
};
