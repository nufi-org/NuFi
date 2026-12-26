import type {
  DailyExecutionStateLog,
  DailyStateTag,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  IntegratedNutritionPlan,
  MenstrualCyclePhase,
  MicronutrientsAnalysisResult,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { Food, MealTime } from "@/src/screens/home/types";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type {
  AdvisorLiveMealContext,
  DailyTrackedNutritionTotals,
} from "@/src/utils/nutritionSystem";
import {
  evaluateNutritionCapabilities,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import { parseIsoDateToDayOfWeek } from "@/src/utils/nutritionSystem/activeTargets";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import type { CircadianSchedule } from "./circadianProfile";
import { resolveCircadianSchedule } from "./circadianProfile";
import {
  detectLateCaffeineFromInputs,
  extractClinicalFlags,
  resolveSportContext,
  resolveVerifiedTimeContext,
} from "./contextExtractors";
import {
  FASTING_PATTERN_REGEX,
  normalizeLegacyDailyLogs,
  resolveLegacyLifestyleFallback,
  resolveLegacyReferenceDate,
} from "./adapters/legacyAdapter";
import type {
  AdvisorTimeBasis,
  AdvisorTimeOfDay,
  ClinicalConditionFlags,
  FoodReferenceLookupProvider,
  RecommendationEngineInput,
  ResolvedSportContext,
  SurfaceConsumerScope,
  TimeOfDayPhase,
} from "./types";

export interface CountActiveInputsParams {
  state: NutritionSystemState;
  dayEntry: DayScheduleEntry | undefined;
  foodCount: number;
  waterMl: number;
  historyCount: number;
}

export const countActiveInputs = ({
  state,
  dayEntry,
  foodCount,
  waterMl,
  historyCount,
}: CountActiveInputsParams): number => {
  const { profile } = state;
  const activeChecks = [
    profile.weightKg > 0 && profile.heightCm > 0,
    Boolean(profile.goal),
    Boolean(
      profile.physiologicalStatus && profile.physiologicalStatus !== "standard",
    ),
    Boolean(
      profile.healthConditions.trim() ||
        profile.medications.trim() ||
        profile.labResults.trim(),
    ),
    Boolean(dayEntry?.hasTraining || profile.doesExercise),
    Boolean(
      dayEntry?.executionLog?.sleepHours ||
        dayEntry?.executionLog?.sleepQuality,
    ),
    (dayEntry?.executionLog?.stateTags?.length ?? 0) > 0,
    foodCount > 0,
    waterMl > 0,
    historyCount > 0,
  ];
  return activeChecks.filter(Boolean).length;
};

export interface UnresolvedAuditConflict {
  code: string;
  precedence: "P1" | "P2" | "P3" | "P4";
  status: string;
  messageKey: string;
}

export interface NormalizedLifestyleFlags {
  ramadanFasting: boolean;
  nightShift: boolean;
  heavyLateDinnerNote: boolean;
  dehydrationSymptom: boolean;
  dizzinessSymptom: boolean;
  poorSleep: boolean;
  highStress: boolean;
  lowEnergy: boolean;
  giDistress: boolean;
  isFastingPattern: boolean;
}

export interface NormalizedRecommendationInput {
  language?: string;
  cleanDate: string;
  referenceDateKey: string | undefined;
  validNow: Date | null;
  dayOfWeek: DayOfWeek;
  dayEntry: DayScheduleEntry | undefined;
  executionLog: DailyExecutionStateLog | undefined;
  meals: Record<MealTime, Food[]>;
  mealTimestamps: Partial<Record<MealTime, string>> | undefined;
  waterMl: number;
  foodHistory: FoodLogHistoryEntry[];
  nutritionState: NutritionSystemState;
  nutritionPlan: IntegratedNutritionPlan;
  micronutrientAnalysis: MicronutrientsAnalysisResult;
  dailyLogs: DailyTrackedNutritionTotals[];
  referenceLookup: FoodReferenceLookupProvider | undefined;
  liveMealContext: AdvisorLiveMealContext | null | undefined;
  surfaceScope: SurfaceConsumerScope;
  semanticEnabled: boolean;
  unresolvedConflicts: UnresolvedAuditConflict[];
  lifestyleText: string;
  lifestyleFlags: NormalizedLifestyleFlags;
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  timeOfDayPhase: TimeOfDayPhase;
  advisorTimeOfDay: AdvisorTimeOfDay;
  localTime: string | null;
  resolvedTimezone: string | null;
  hoursUntilBedtime: number | null;
  circadianSchedule: CircadianSchedule;
  evaluation: ReturnType<typeof evaluateNutritionCapabilities>;
  activeTargets: ReturnType<typeof resolveActiveDailyTargets>;
  clinicalFlags: ClinicalConditionFlags;
  sportContext: ResolvedSportContext;
  lateCaffeine: boolean;
  sleepHours: number | null;
  sleepQuality: number | null;
  wakeFeeling: string | null;
  energyLevel: number | null;
  stateTags: DailyStateTag[];
  menstrualPhase: MenstrualCyclePhase;
  dietaryPattern: NonNullable<
    NutritionSystemState["profile"]["foodSources"]
  >["dietaryPattern"];
  isVegan: boolean;
  isVegetarian: boolean;
  isPlantBased: boolean;
  userAge: number;
  isOffDayMode: boolean;
  unmappedInputs: string[];
  exertionTier: DayExertionTier;
}

const positiveNumberOrNull = (value: unknown): number | null =>
  typeof value === "number" && value > 0 ? value : null;

const resolveMenstrualPhase = (
  state: NutritionSystemState,
  executionLog: DailyExecutionStateLog | undefined,
  stateTags: DailyStateTag[],
): MenstrualCyclePhase => {
  if (state.profile.sex !== "female") return "not_applicable";
  const rawPhase: MenstrualCyclePhase =
    executionLog?.menstrualCyclePhase ?? "not_applicable";
  if (rawPhase === "not_applicable" && stateTags.includes("menstrual_shift")) {
    return "menstrual";
  }
  return rawPhase;
};

const collectUnresolvedConflicts = (
  sources: readonly (readonly UnresolvedAuditConflict[])[],
): UnresolvedAuditConflict[] => {
  const map = new Map<string, UnresolvedAuditConflict>();
  for (const list of sources) {
    for (const conflict of list) {
      if (conflict.status === "needs_confirmation" && !map.has(conflict.code)) {
        map.set(conflict.code, conflict);
      }
    }
  }
  return [...map.values()];
};

const resolveUnmappedInputs = (
  inputTimezone: string | null | undefined,
  resolvedTimezone: string | null,
  inputNow: Date | null | undefined,
  noteUnmappedKeys: readonly string[] = [],
): string[] => {
  const unmapped: string[] = [];
  if (inputTimezone !== undefined && inputTimezone !== null && !resolvedTimezone) {
    unmapped.push("timezone_invalid");
  }
  if (inputNow === null) {
    unmapped.push("now_missing");
  }
  for (const key of noteUnmappedKeys) {
    if (!unmapped.includes(key)) {
      unmapped.push(key);
    }
  }
  return unmapped;
};

interface ParsedNotesResult {
  unresolvedConflicts: UnresolvedAuditConflict[];
  lifestyleText: string;
  combinedScheduleNotesText: string;
  combinedActiveCodes: Record<string, boolean>;
  legacyFallback: ReturnType<typeof resolveLegacyLifestyleFallback>;
  ramadanFasting: boolean;
  nightShift: boolean;
  unmappedNoteKeys: string[];
}

const parseExecutionNotes = (
  nutritionState: NutritionSystemState,
  executionLog: DailyExecutionStateLog | undefined,
  semanticEnabled: boolean,
  daySportType?: string,
): ParsedNotesResult => {
  const semanticGuardCtx = {
    enabled: semanticEnabled,
    activeAllergies: nutritionState.profile.allergies,
    activeReligiousRules: nutritionState.profile.religiousDietaryRules,
    dietaryPattern: nutritionState.profile.foodSources?.dietaryPattern,
  };
  const symptomRaw = executionLog?.headachesOrSymptoms ?? "";
  const mealTimingRaw = executionLog?.mealTimingNotes ?? "";
  const adjustmentNotesRaw = executionLog?.adjustmentNotes ?? "";
  const caffeineTimingRaw = executionLog?.caffeineTiming ?? "";
  const profileNotesRaw = nutritionState.profile.foodSources?.notes ?? "";
  const healthRaw = nutritionState.profile.healthConditions ?? "";
  const medsRaw = nutritionState.profile.medications ?? "";
  const labsRaw = nutritionState.profile.labResults ?? "";
  const visualRaw = nutritionState.profile.visualAssessmentNotes ?? "";
  const performanceRaw = nutritionState.profile.performanceNotes ?? "";

  const parsedSymptoms = parseNutritionText(symptomRaw, {
    ...semanticGuardCtx,
    field: "headachesOrSymptoms",
  });
  const parsedMealTiming = parseNutritionText(mealTimingRaw, {
    ...semanticGuardCtx,
    field: "mealTimingNotes",
  });
  const parsedAdjustmentNotes = parseNutritionText(adjustmentNotesRaw, {
    ...semanticGuardCtx,
    field: "adjustmentNotes",
  });
  const parsedCaffeineTiming = parseNutritionText(caffeineTimingRaw, {
    ...semanticGuardCtx,
    field: "caffeineTiming",
  });
  const parsedProfileNotes = parseNutritionText(profileNotesRaw, {
    ...semanticGuardCtx,
    field: "foodSourcesNotes",
  });
  const parsedHealth = parseNutritionText(healthRaw, {
    ...semanticGuardCtx,
    field: "healthConditions",
  });
  const parsedMeds = parseNutritionText(medsRaw, {
    ...semanticGuardCtx,
    field: "medications",
  });
  const parsedLabs = parseNutritionText(labsRaw, {
    ...semanticGuardCtx,
    field: "labResults",
  });
  const parsedVisual = parseNutritionText(visualRaw, {
    ...semanticGuardCtx,
    field: "visualAssessmentNotes",
  });
  const parsedPerformance = parseNutritionText(performanceRaw, {
    ...semanticGuardCtx,
    field: "performanceNotes",
  });
  const parsedSport = daySportType?.trim()
    ? parseNutritionText(daySportType, {
        ...semanticGuardCtx,
        field: "sportType",
      })
    : null;

  const combinedActiveCodes: Record<string, boolean> = {
    ...parsedSymptoms.activeCodes,
    ...parsedMealTiming.activeCodes,
    ...parsedAdjustmentNotes.activeCodes,
    ...parsedCaffeineTiming.activeCodes,
    ...parsedProfileNotes.activeCodes,
    ...parsedHealth.activeCodes,
    ...parsedMeds.activeCodes,
    ...parsedLabs.activeCodes,
    ...parsedVisual.activeCodes,
    ...parsedPerformance.activeCodes,
    ...(parsedSport ? parsedSport.activeCodes : {}),
  };

  const unmappedNoteKeys: string[] = [];
  const syntheticMedicalConflicts: UnresolvedAuditConflict[] = [];
  const trackedParses: readonly {
    field: string;
    isMedical: boolean;
    parsed: ReturnType<typeof parseNutritionText>;
  }[] = [
    { field: "headachesOrSymptoms", isMedical: false, parsed: parsedSymptoms },
    { field: "mealTimingNotes", isMedical: false, parsed: parsedMealTiming },
    { field: "adjustmentNotes", isMedical: false, parsed: parsedAdjustmentNotes },
    { field: "caffeineTiming", isMedical: false, parsed: parsedCaffeineTiming },
    { field: "foodSourcesNotes", isMedical: false, parsed: parsedProfileNotes },
    { field: "healthConditions", isMedical: true, parsed: parsedHealth },
    { field: "medications", isMedical: true, parsed: parsedMeds },
    { field: "labResults", isMedical: true, parsed: parsedLabs },
    { field: "visualAssessmentNotes", isMedical: false, parsed: parsedVisual },
    { field: "performanceNotes", isMedical: false, parsed: parsedPerformance },
    ...(parsedSport
      ? [{ field: "sportType", isMedical: false, parsed: parsedSport }]
      : []),
  ];

  for (const item of trackedParses) {
    if (
      (item.parsed.unmappedTextCues && item.parsed.unmappedTextCues.length > 0) ||
      item.parsed.fallbackUsed ||
      item.parsed.hasAmbiguousCues
    ) {
      unmappedNoteKeys.push(`unmapped_text:${item.field}`);
      if (item.isMedical) {
        if (!unmappedNoteKeys.includes("ambiguous_medical_text")) {
          unmappedNoteKeys.push("ambiguous_medical_text");
        }
        syntheticMedicalConflicts.push({
          code: `unmapped_${item.field}`,
          precedence: "P1",
          status: "needs_confirmation",
          messageKey: "nutritionSystem.audit.unmappedMedicalContext",
        });
      }
    }
  }

  const unresolvedConflicts = collectUnresolvedConflicts([
    nutritionState.auditLog ?? [],
    parsedAdjustmentNotes.conflicts,
    parsedMealTiming.conflicts,
    parsedSymptoms.conflicts,
    parsedCaffeineTiming.conflicts,
    parsedProfileNotes.conflicts,
    parsedHealth.conflicts,
    parsedMeds.conflicts,
    parsedLabs.conflicts,
    syntheticMedicalConflicts,
  ]);
  const symptomText = symptomRaw.toLowerCase();
  const mealTimingText = mealTimingRaw.toLowerCase();
  const adjustmentNotesText = adjustmentNotesRaw.toLowerCase();
  const profileNotesText = profileNotesRaw.toLowerCase();
  const combinedScheduleNotesText = [
    mealTimingRaw,
    adjustmentNotesRaw,
    profileNotesRaw,
  ]
    .filter(Boolean)
    .join(" ");
  const lifestyleText = `${mealTimingText} ${adjustmentNotesText} ${profileNotesText} ${symptomText}`;
  const legacyFallback = resolveLegacyLifestyleFallback({
    lifestyleText,
    mealTimingText,
    adjustmentNotesText,
    symptomText,
  });

  return {
    unresolvedConflicts,
    lifestyleText,
    combinedScheduleNotesText,
    combinedActiveCodes,
    legacyFallback,
    ramadanFasting: semanticEnabled
      ? Boolean(combinedActiveCodes.ramadanFasting)
      : legacyFallback.ramadanFasting,
    nightShift: semanticEnabled
      ? Boolean(combinedActiveCodes.nightShift)
      : legacyFallback.nightShift,
    unmappedNoteKeys,
  };
};

export const normalizeInput = (
  input: RecommendationEngineInput,
  language?: string,
): NormalizedRecommendationInput => {
  const {
    date,
    now: inputNow,
    timezone: inputTimezone,
    timeVerified,
    meals,
    mealTimestamps,
    waterMl,
    foodHistory,
    nutritionState,
    nutritionPlan,
    micronutrientAnalysis,
  } = input;
  const dailyLogs = normalizeLegacyDailyLogs(input.dailyLogs);
  const { validNow, cleanDate, referenceDateKey } = resolveLegacyReferenceDate(
    date,
    inputNow,
  );
  const dayOfWeek = parseIsoDateToDayOfWeek(referenceDateKey);
  const dayEntry = nutritionState.weeklySchedule?.[dayOfWeek];
  const executionLog = dayEntry?.executionLog;
  const semanticEnabled = nutritionState.semanticParsingEnabled !== false;
  const notes = parseExecutionNotes(
    nutritionState,
    executionLog,
    semanticEnabled,
    dayEntry?.sportType,
  );
  const {
    unresolvedConflicts,
    lifestyleText,
    combinedScheduleNotesText,
    combinedActiveCodes,
    legacyFallback,
    ramadanFasting,
    nightShift,
    unmappedNoteKeys,
  } = notes;

  const effectiveBedtime =
    dayEntry?.executionLog?.usualBedtime ?? nutritionState.profile.usualBedtime;

  const timeCtx = resolveVerifiedTimeContext({
    targetDateIso: cleanDate,
    now: validNow,
    timezone: inputTimezone,
    timeVerified,
    usualWakeTime: nutritionState.profile.usualWakeTime,
    usualBedtime: effectiveBedtime,
    scheduleNotesText: combinedScheduleNotesText,
    nightShift,
  });
  const circadianSchedule =
    timeCtx.circadianSchedule ??
    resolveCircadianSchedule({
      timezone: timeCtx.timezone,
      usualWakeTime: nutritionState.profile.usualWakeTime,
      usualBedtime: effectiveBedtime,
      scheduleNotesText: combinedScheduleNotesText,
      nightShift,
    });

  const evaluation = evaluateNutritionCapabilities(
    nutritionState,
    nutritionPlan,
    referenceDateKey,
    { dailyLogs, todayWaterMl: waterMl },
  );
  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    referenceDateKey,
    evaluation,
  );

  const clinicalFlags = extractClinicalFlags(
    nutritionState.profile,
    semanticEnabled,
  );
  const sportContext = resolveSportContext(
    nutritionState,
    dayEntry,
    micronutrientAnalysis.dayContext.dailySweatMinutes,
  );
  const lateCaffeine = detectLateCaffeineFromInputs(
    dayEntry,
    meals,
    validNow,
    cleanDate,
    timeCtx.timeBindingApplied,
    timeCtx.timezone,
    circadianSchedule,
    semanticEnabled,
  );

  const stateTags = executionLog?.stateTags ?? [];
  const sleepHours = positiveNumberOrNull(executionLog?.sleepHours);
  const sleepQuality = positiveNumberOrNull(executionLog?.sleepQuality);
  const wakeFeeling = executionLog?.wakeFeeling ?? null;
  const energyLevel = positiveNumberOrNull(executionLog?.energyLevel);

  const poorSleep =
    stateTags.includes("poor_sleep") ||
    (sleepHours !== null && sleepHours < 7) ||
    (sleepQuality !== null && sleepQuality <= 2) ||
    wakeFeeling === "fatigued";
  const highStress = stateTags.includes("high_stress");
  const lowEnergy =
    stateTags.includes("low_energy") ||
    wakeFeeling === "fatigued" ||
    (typeof energyLevel === "number" && energyLevel <= 2);

  const heavyLateDinnerNote = semanticEnabled
    ? Boolean(combinedActiveCodes.heavyLateDinnerNote)
    : legacyFallback.heavyLateDinnerNote;
  const dehydrationSymptom = semanticEnabled
    ? Boolean(combinedActiveCodes.dehydrationSymptom)
    : legacyFallback.dehydrationSymptom;
  const dizzinessSymptom = semanticEnabled
    ? Boolean(combinedActiveCodes.dizzinessSymptom)
    : legacyFallback.dizzinessSymptom;
  const giDistress =
    stateTags.includes("headache_gi") ||
    (semanticEnabled
      ? Boolean(
          combinedActiveCodes.giSymptomsCue ||
            combinedActiveCodes.giRefluxOrIbs ||
            combinedActiveCodes.headacheCue,
        )
      : legacyFallback.giDistress);

  const isFastingPattern =
    ramadanFasting ||
    FASTING_PATTERN_REGEX.test(lifestyleText) ||
    (nutritionState.profile.mealsPerDay ?? 3) <= 2;

  const dietaryPattern =
    nutritionState.profile.foodSources?.dietaryPattern ?? "omnivore";
  const isVegan = dietaryPattern === "vegan";
  const isVegetarian = dietaryPattern === "vegetarian";

  return {
    language,
    cleanDate,
    referenceDateKey,
    validNow,
    dayOfWeek,
    dayEntry,
    executionLog,
    meals,
    mealTimestamps,
    waterMl,
    foodHistory,
    nutritionState,
    nutritionPlan,
    micronutrientAnalysis,
    dailyLogs,
    referenceLookup: input.referenceLookup,
    liveMealContext: input.liveMealContext,
    surfaceScope: input.surfaceScope ?? "primary_advisor",
    semanticEnabled,
    unresolvedConflicts,
    lifestyleText,
    lifestyleFlags: {
      ramadanFasting,
      nightShift,
      heavyLateDinnerNote,
      dehydrationSymptom,
      dizzinessSymptom,
      poorSleep,
      highStress,
      lowEnergy,
      giDistress,
      isFastingPattern,
    },
    timeBindingApplied: timeCtx.timeBindingApplied,
    timeBasis: timeCtx.timeBasis,
    timeOfDayPhase: timeCtx.timeOfDayPhase,
    advisorTimeOfDay: timeCtx.timeOfDay,
    localTime: timeCtx.localTime,
    resolvedTimezone: timeCtx.timezone,
    hoursUntilBedtime: timeCtx.hoursUntilBedtime,
    circadianSchedule,
    evaluation,
    activeTargets,
    clinicalFlags,
    sportContext,
    lateCaffeine,
    sleepHours,
    sleepQuality,
    wakeFeeling,
    energyLevel,
    stateTags,
    menstrualPhase: resolveMenstrualPhase(nutritionState, executionLog, stateTags),
    dietaryPattern,
    isVegan,
    isVegetarian,
    isPlantBased: isVegan || isVegetarian,
    userAge: nutritionState.profile.age ?? 30,
    isOffDayMode: input.liveMealContext?.offDayMode === true,
    unmappedInputs: resolveUnmappedInputs(
      inputTimezone,
      timeCtx.timezone,
      inputNow,
      unmappedNoteKeys,
    ),
    exertionTier: sportContext.exertionTier,
  };
};
