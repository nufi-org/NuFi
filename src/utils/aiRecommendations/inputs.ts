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
    hasProfileMetrics({ profile }),
    Boolean(profile.goal),
    hasNonStandardStatus({ profile }),
    hasClinicalProfileText({ profile }),
    hasTrainingOrExercise({ profile, dayEntry }),
    hasSleepLog({ dayEntry }),
    hasExecutionStateTags({ dayEntry }),
    isPositiveValue({ value: foodCount }),
    isPositiveValue({ value: waterMl }),
    isPositiveValue({ value: historyCount }),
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

type NutritionProfile = NutritionSystemState["profile"];
type SemanticFieldName = NonNullable<
  NonNullable<Parameters<typeof parseNutritionText>[1]>["field"]
>;
type DietaryPattern = NormalizedRecommendationInput["dietaryPattern"];
type ParsedNoteResult = ReturnType<typeof parseNutritionText>;

const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

const positiveNumberOrNull = ({ value }: { value: unknown }): number | null => {
  if (typeof value !== "number") return null;
  if (value <= 0) return null;
  return value;
};

const hasProfileMetrics = ({
  profile,
}: {
  profile: NutritionProfile;
}): boolean => {
  if (profile.weightKg <= 0) return false;
  return profile.heightCm > 0;
};

const hasNonStandardStatus = ({
  profile,
}: {
  profile: NutritionProfile;
}): boolean => {
  if (!profile.physiologicalStatus) return false;
  return profile.physiologicalStatus !== "standard";
};

const hasClinicalProfileText = ({
  profile,
}: {
  profile: NutritionProfile;
}): boolean => {
  if (profile.healthConditions.trim()) return true;
  if (profile.medications.trim()) return true;
  return Boolean(profile.labResults.trim());
};

const hasTrainingOrExercise = ({
  profile,
  dayEntry,
}: {
  profile: NutritionProfile;
  dayEntry: DayScheduleEntry | undefined;
}): boolean => {
  if (dayEntry?.hasTraining) return true;
  return profile.doesExercise;
};

const hasSleepLog = ({
  dayEntry,
}: {
  dayEntry: DayScheduleEntry | undefined;
}): boolean => {
  const log = dayEntry?.executionLog;
  if (!log) return false;
  if (log.sleepHours) return true;
  return Boolean(log.sleepQuality);
};

const hasExecutionStateTags = ({
  dayEntry,
}: {
  dayEntry: DayScheduleEntry | undefined;
}): boolean => {
  const tags = dayEntry?.executionLog?.stateTags;
  if (!tags) return false;
  return tags.length > 0;
};

const isPositiveValue = ({ value }: { value: number }): boolean => value > 0;

const resolveMenstrualPhase = ({
  state,
  executionLog,
  stateTags,
}: {
  state: NutritionSystemState;
  executionLog: DailyExecutionStateLog | undefined;
  stateTags: DailyStateTag[];
}): MenstrualCyclePhase => {
  if (state.profile.sex !== "female") return "not_applicable";
  const rawPhase: MenstrualCyclePhase =
    executionLog?.menstrualCyclePhase ?? "not_applicable";
  if (rawPhase === "not_applicable" && stateTags.includes("menstrual_shift")) {
    return "menstrual";
  }
  return rawPhase;
};

const collectUnresolvedConflicts = ({
  sources,
}: {
  sources: readonly (readonly UnresolvedAuditConflict[])[];
}): UnresolvedAuditConflict[] => {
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

const isInvalidTimezoneInput = ({
  inputTimezone,
  resolvedTimezone,
}: {
  inputTimezone: string | null | undefined;
  resolvedTimezone: string | null;
}): boolean => {
  if (inputTimezone === undefined) return false;
  if (inputTimezone === null) return false;
  return !resolvedTimezone;
};

const appendUniqueKey = ({
  keys,
  key,
}: {
  keys: string[];
  key: string;
}): void => {
  if (keys.includes(key)) return;
  keys.push(key);
};

const resolveUnmappedInputs = ({
  inputTimezone,
  resolvedTimezone,
  inputNow,
  noteUnmappedKeys = [],
}: {
  inputTimezone: string | null | undefined;
  resolvedTimezone: string | null;
  inputNow: Date | null | undefined;
  noteUnmappedKeys?: readonly string[];
}): string[] => {
  const unmapped: string[] = [];
  if (isInvalidTimezoneInput({ inputTimezone, resolvedTimezone })) {
    unmapped.push("timezone_invalid");
  }
  if (inputNow === null) {
    unmapped.push("now_missing");
  }
  for (const key of noteUnmappedKeys) {
    appendUniqueKey({ keys: unmapped, key });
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

interface ExecutionNoteSource {
  symptomRaw: string;
  mealTimingRaw: string;
  adjustmentNotesRaw: string;
  caffeineTimingRaw: string;
  profileNotesRaw: string;
  healthRaw: string;
  medsRaw: string;
  labsRaw: string;
  visualRaw: string;
  performanceRaw: string;
}

interface ParsedExecutionNotes {
  symptoms: ParsedNoteResult;
  mealTiming: ParsedNoteResult;
  adjustment: ParsedNoteResult;
  caffeine: ParsedNoteResult;
  profileNotes: ParsedNoteResult;
  health: ParsedNoteResult;
  meds: ParsedNoteResult;
  labs: ParsedNoteResult;
  visual: ParsedNoteResult;
  performance: ParsedNoteResult;
  sport: ParsedNoteResult | null;
}

interface TrackedParseItem {
  field: string;
  isMedical: boolean;
  parsed: ParsedNoteResult;
}

const readExecutionNoteSource = ({
  nutritionState,
  executionLog,
}: {
  nutritionState: NutritionSystemState;
  executionLog: DailyExecutionStateLog | undefined;
}): ExecutionNoteSource => ({
  symptomRaw: executionLog?.headachesOrSymptoms ?? "",
  mealTimingRaw: executionLog?.mealTimingNotes ?? "",
  adjustmentNotesRaw: executionLog?.adjustmentNotes ?? "",
  caffeineTimingRaw: executionLog?.caffeineTiming ?? "",
  profileNotesRaw: nutritionState.profile.foodSources?.notes ?? "",
  healthRaw: nutritionState.profile.healthConditions ?? "",
  medsRaw: nutritionState.profile.medications ?? "",
  labsRaw: nutritionState.profile.labResults ?? "",
  visualRaw: nutritionState.profile.visualAssessmentNotes ?? "",
  performanceRaw: nutritionState.profile.performanceNotes ?? "",
});

const buildSemanticGuardContext = ({
  nutritionState,
  semanticEnabled,
}: {
  nutritionState: NutritionSystemState;
  semanticEnabled: boolean;
}) => ({
  enabled: semanticEnabled,
  activeAllergies: nutritionState.profile.allergies,
  activeReligiousRules: nutritionState.profile.religiousDietaryRules,
  dietaryPattern: nutritionState.profile.foodSources?.dietaryPattern,
});

const parseExecutionField = ({
  guardCtx,
  rawText,
  field,
}: {
  guardCtx: ReturnType<typeof buildSemanticGuardContext>;
  rawText: string;
  field: SemanticFieldName;
}): ParsedNoteResult => parseNutritionText(rawText, { ...guardCtx, field });

const hasTrimmedText = ({ value }: { value: unknown }): boolean => {
  if (typeof value !== "string") return false;
  return value.trim().length > 0;
};

const parseOptionalSportNote = ({
  guardCtx,
  daySportType,
}: {
  guardCtx: ReturnType<typeof buildSemanticGuardContext>;
  daySportType: string | undefined;
}): ParsedNoteResult | null => {
  if (!hasTrimmedText({ value: daySportType })) return null;
  return parseExecutionField({
    guardCtx,
    rawText: daySportType as string,
    field: "sportType",
  });
};

const parseExecutionNoteFields = ({
  nutritionState,
  executionLog,
  semanticEnabled,
  daySportType,
}: {
  nutritionState: NutritionSystemState;
  executionLog: DailyExecutionStateLog | undefined;
  semanticEnabled: boolean;
  daySportType: string | undefined;
}): ParsedExecutionNotes => {
  const guardCtx = buildSemanticGuardContext({ nutritionState, semanticEnabled });
  const source = readExecutionNoteSource({ nutritionState, executionLog });
  const symptoms = parseExecutionField({ guardCtx, rawText: source.symptomRaw, field: "headachesOrSymptoms" });
  const mealTiming = parseExecutionField({ guardCtx, rawText: source.mealTimingRaw, field: "mealTimingNotes" });
  const adjustment = parseExecutionField({ guardCtx, rawText: source.adjustmentNotesRaw, field: "adjustmentNotes" });
  const caffeine = parseExecutionField({ guardCtx, rawText: source.caffeineTimingRaw, field: "caffeineTiming" });
  const profileNotes = parseExecutionField({ guardCtx, rawText: source.profileNotesRaw, field: "foodSourcesNotes" });
  const health = parseExecutionField({ guardCtx, rawText: source.healthRaw, field: "healthConditions" });
  const meds = parseExecutionField({ guardCtx, rawText: source.medsRaw, field: "medications" });
  const labs = parseExecutionField({ guardCtx, rawText: source.labsRaw, field: "labResults" });
  const visual = parseExecutionField({ guardCtx, rawText: source.visualRaw, field: "visualAssessmentNotes" });
  const performance = parseExecutionField({ guardCtx, rawText: source.performanceRaw, field: "performanceNotes" });
  const sport = parseOptionalSportNote({ guardCtx, daySportType });
  return { symptoms, mealTiming, adjustment, caffeine, profileNotes, health, meds, labs, visual, performance, sport };
};

const resolveSportActiveCodes = ({
  sport,
}: {
  sport: ParsedNoteResult | null;
}): Record<string, boolean> => {
  if (!sport) return {};
  return sport.activeCodes;
};

const buildCombinedActiveCodes = ({
  parsed,
}: {
  parsed: ParsedExecutionNotes;
}): Record<string, boolean> => ({
  ...parsed.symptoms.activeCodes,
  ...parsed.mealTiming.activeCodes,
  ...parsed.adjustment.activeCodes,
  ...parsed.caffeine.activeCodes,
  ...parsed.profileNotes.activeCodes,
  ...parsed.visual.activeCodes,
  ...parsed.performance.activeCodes,
  ...resolveSportActiveCodes({ sport: parsed.sport }),
});

const buildTrackedParses = ({
  parsed,
}: {
  parsed: ParsedExecutionNotes;
}): TrackedParseItem[] => {
  const tracked: TrackedParseItem[] = [
    { field: "headachesOrSymptoms", isMedical: false, parsed: parsed.symptoms },
    { field: "mealTimingNotes", isMedical: false, parsed: parsed.mealTiming },
    { field: "adjustmentNotes", isMedical: false, parsed: parsed.adjustment },
    { field: "caffeineTiming", isMedical: false, parsed: parsed.caffeine },
    { field: "foodSourcesNotes", isMedical: false, parsed: parsed.profileNotes },
    { field: "healthConditions", isMedical: true, parsed: parsed.health },
    { field: "medications", isMedical: true, parsed: parsed.meds },
    { field: "labResults", isMedical: true, parsed: parsed.labs },
    { field: "visualAssessmentNotes", isMedical: false, parsed: parsed.visual },
    { field: "performanceNotes", isMedical: false, parsed: parsed.performance },
  ];
  if (parsed.sport) {
    tracked.push({ field: "sportType", isMedical: false, parsed: parsed.sport });
  }
  return tracked;
};

const hasUnmappedParseSignal = ({
  parsed,
}: {
  parsed: ParsedNoteResult;
}): boolean => {
  const cues = parsed.unmappedTextCues;
  if (cues && cues.length > 0) return true;
  if (parsed.fallbackUsed) return true;
  return Boolean(parsed.hasAmbiguousCues);
};

const buildUnmappedMedicalConflict = ({
  field,
}: {
  field: string;
}): UnresolvedAuditConflict => ({
  code: `unmapped_${field}`,
  precedence: "P1",
  status: "needs_confirmation",
  messageKey: "nutritionSystem.audit.unmappedMedicalContext",
});

const collectUnmappedNoteState = ({
  trackedParses,
}: {
  trackedParses: readonly TrackedParseItem[];
}): {
  unmappedNoteKeys: string[];
  syntheticMedicalConflicts: UnresolvedAuditConflict[];
} => {
  const unmappedNoteKeys: string[] = [];
  const syntheticMedicalConflicts: UnresolvedAuditConflict[] = [];
  for (const item of trackedParses) {
    if (item.parsed.source === "disabled_fallback") continue;
    if (!hasUnmappedParseSignal({ parsed: item.parsed })) continue;
    appendUniqueKey({
      keys: unmappedNoteKeys,
      key: `unmapped_text:${item.field}`,
    });
    if (!item.isMedical) continue;
    appendUniqueKey({
      keys: unmappedNoteKeys,
      key: "ambiguous_medical_text",
    });
    syntheticMedicalConflicts.push(
      buildUnmappedMedicalConflict({ field: item.field }),
    );
  }
  return { unmappedNoteKeys, syntheticMedicalConflicts };
};

const buildLifestyleContext = ({
  source,
}: {
  source: ExecutionNoteSource;
}) => {
  const symptomText = source.symptomRaw.toLowerCase();
  const mealTimingText = source.mealTimingRaw.toLowerCase();
  const adjustmentNotesText = source.adjustmentNotesRaw.toLowerCase();
  const profileNotesText = source.profileNotesRaw.toLowerCase();
  const combinedScheduleNotesText = [
    source.mealTimingRaw,
    source.adjustmentNotesRaw,
    source.profileNotesRaw,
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
  return { lifestyleText, combinedScheduleNotesText, legacyFallback };
};

const resolveSemanticCodeFlag = ({
  semanticEnabled,
  activeCodes,
  key,
  legacyValue,
}: {
  semanticEnabled: boolean;
  activeCodes: Record<string, boolean>;
  key: string;
  legacyValue: boolean;
}): boolean => {
  if (!semanticEnabled) return legacyValue;
  return Boolean(activeCodes[key]);
};

const hasAnyActiveCode = ({
  activeCodes,
  keys,
}: {
  activeCodes: Record<string, boolean>;
  keys: readonly string[];
}): boolean => {
  for (const key of keys) {
    if (activeCodes[key]) return true;
  }
  return false;
};

const parseExecutionNotes = ({
  nutritionState,
  executionLog,
  semanticEnabled,
  daySportType,
}: {
  nutritionState: NutritionSystemState;
  executionLog: DailyExecutionStateLog | undefined;
  semanticEnabled: boolean;
  daySportType: string | undefined;
}): ParsedNotesResult => {
  const parsed = parseExecutionNoteFields({
    nutritionState,
    executionLog,
    semanticEnabled,
    daySportType,
  });
  const combinedActiveCodes = buildCombinedActiveCodes({ parsed });
  const trackedParses = buildTrackedParses({ parsed });
  const { unmappedNoteKeys, syntheticMedicalConflicts } =
    collectUnmappedNoteState({ trackedParses });
  const unresolvedConflicts = collectUnresolvedConflicts({
    sources: [
      nutritionState.auditLog ?? [],
      parsed.adjustment.conflicts,
      parsed.mealTiming.conflicts,
      parsed.symptoms.conflicts,
      parsed.caffeine.conflicts,
      parsed.profileNotes.conflicts,
      parsed.health.conflicts,
      parsed.meds.conflicts,
      parsed.labs.conflicts,
      syntheticMedicalConflicts,
    ],
  });
  const source = readExecutionNoteSource({ nutritionState, executionLog });
  const { lifestyleText, combinedScheduleNotesText, legacyFallback } =
    buildLifestyleContext({ source });
  return {
    unresolvedConflicts,
    lifestyleText,
    combinedScheduleNotesText,
    combinedActiveCodes,
    legacyFallback,
    ramadanFasting: resolveSemanticCodeFlag({
      semanticEnabled,
      activeCodes: combinedActiveCodes,
      key: "ramadanFasting",
      legacyValue: legacyFallback.ramadanFasting,
    }),
    nightShift: resolveSemanticCodeFlag({
      semanticEnabled,
      activeCodes: combinedActiveCodes,
      key: "nightShift",
      legacyValue: legacyFallback.nightShift,
    }),
    unmappedNoteKeys,
  };
};

const resolveInputDateBase = ({
  input,
}: {
  input: RecommendationEngineInput;
}) => {
  const dailyLogs = normalizeLegacyDailyLogs(input.dailyLogs);
  const { validNow, cleanDate, referenceDateKey } = resolveLegacyReferenceDate(
    input.date,
    input.now,
  );
  const dayOfWeek = parseIsoDateToDayOfWeek(referenceDateKey);
  return { dailyLogs, validNow, cleanDate, referenceDateKey, dayOfWeek };
};

const resolveEffectiveBedtime = ({
  dayEntry,
  nutritionState,
}: {
  dayEntry: DayScheduleEntry | undefined;
  nutritionState: NutritionSystemState;
}) => orDefault(dayEntry?.executionLog?.usualBedtime, nutritionState.profile.usualBedtime);

const resolveScheduleContext = ({
  input,
  dateBase,
}: {
  input: RecommendationEngineInput;
  dateBase: ReturnType<typeof resolveInputDateBase>;
}) => {
  const nutritionState = input.nutritionState;
  const dayEntry = nutritionState.weeklySchedule?.[dateBase.dayOfWeek];
  const executionLog = dayEntry?.executionLog;
  const semanticEnabled = nutritionState.semanticParsingEnabled !== false;
  const effectiveBedtime = resolveEffectiveBedtime({ dayEntry, nutritionState });
  const notes = parseExecutionNotes({
    nutritionState,
    executionLog,
    semanticEnabled,
    daySportType: dayEntry?.sportType,
  });
  return { dayEntry, executionLog, semanticEnabled, effectiveBedtime, notes };
};

const resolveCircadianContext = ({
  input,
  dateBase,
  schedule,
}: {
  input: RecommendationEngineInput;
  dateBase: ReturnType<typeof resolveInputDateBase>;
  schedule: ReturnType<typeof resolveScheduleContext>;
}) => {
  const timeCtx = resolveVerifiedTimeContext({
    targetDateIso: dateBase.cleanDate,
    now: dateBase.validNow,
    timezone: input.timezone,
    timeVerified: input.timeVerified,
    usualWakeTime: input.nutritionState.profile.usualWakeTime,
    usualBedtime: schedule.effectiveBedtime,
    scheduleNotesText: schedule.notes.combinedScheduleNotesText,
    nightShift: schedule.notes.nightShift,
  });
  const circadianSchedule =
    timeCtx.circadianSchedule ??
    resolveCircadianSchedule({
      timezone: timeCtx.timezone,
      usualWakeTime: input.nutritionState.profile.usualWakeTime,
      usualBedtime: schedule.effectiveBedtime,
      scheduleNotesText: schedule.notes.combinedScheduleNotesText,
      nightShift: schedule.notes.nightShift,
    });
  return { timeCtx, circadianSchedule };
};

const resolveCapabilities = ({
  input,
  dateBase,
}: {
  input: RecommendationEngineInput;
  dateBase: ReturnType<typeof resolveInputDateBase>;
}) => {
  const evaluation = evaluateNutritionCapabilities(
    input.nutritionState,
    input.nutritionPlan,
    dateBase.referenceDateKey,
    { dailyLogs: dateBase.dailyLogs, todayWaterMl: input.waterMl },
  );
  const activeTargets = resolveActiveDailyTargets(
    input.nutritionState,
    input.nutritionPlan,
    dateBase.referenceDateKey,
    evaluation,
  );
  return { evaluation, activeTargets };
};

const resolveContextSignals = ({
  input,
  dateBase,
  schedule,
  circadian,
}: {
  input: RecommendationEngineInput;
  dateBase: ReturnType<typeof resolveInputDateBase>;
  schedule: ReturnType<typeof resolveScheduleContext>;
  circadian: ReturnType<typeof resolveCircadianContext>;
}) => {
  const clinicalFlags = extractClinicalFlags(
    input.nutritionState.profile,
    schedule.semanticEnabled,
  );
  const sportContext = resolveSportContext(
    input.nutritionState,
    schedule.dayEntry,
    input.micronutrientAnalysis.dayContext.dailySweatMinutes,
  );
  const lateCaffeine = detectLateCaffeineFromInputs({
    dayEntry: schedule.dayEntry,
    meals: input.meals,
    now: dateBase.validNow,
    targetDateIso: dateBase.cleanDate,
    timeBindingApplied: circadian.timeCtx.timeBindingApplied,
    timezone: circadian.timeCtx.timezone,
    circadianSchedule: circadian.circadianSchedule,
    semanticParsingEnabled: schedule.semanticEnabled,
  });
  return { clinicalFlags, sportContext, lateCaffeine };
};

const resolveExecutionState = ({
  executionLog,
}: {
  executionLog: DailyExecutionStateLog | undefined;
}) => {
  const stateTags = executionLog?.stateTags ?? [];
  const sleepHours = positiveNumberOrNull({ value: executionLog?.sleepHours });
  const sleepQuality = positiveNumberOrNull({ value: executionLog?.sleepQuality });
  const wakeFeeling = executionLog?.wakeFeeling ?? null;
  const energyLevel = positiveNumberOrNull({ value: executionLog?.energyLevel });
  return { stateTags, sleepHours, sleepQuality, wakeFeeling, energyLevel };
};

const isBelowThreshold = ({
  value,
  threshold,
}: {
  value: number | null;
  threshold: number;
}): boolean => {
  if (value === null) return false;
  return value < threshold;
};

const isAtMostThreshold = ({
  value,
  threshold,
}: {
  value: number | null;
  threshold: number;
}): boolean => {
  if (value === null) return false;
  return value <= threshold;
};

const isPoorSleepFlag = ({
  stateTags,
  sleepHours,
  sleepQuality,
  wakeFeeling,
}: {
  stateTags: DailyStateTag[];
  sleepHours: number | null;
  sleepQuality: number | null;
  wakeFeeling: string | null;
}): boolean => {
  if (stateTags.includes("poor_sleep")) return true;
  if (isBelowThreshold({ value: sleepHours, threshold: 7 })) return true;
  if (isAtMostThreshold({ value: sleepQuality, threshold: 2 })) return true;
  return wakeFeeling === "fatigued";
};

const isLowEnergyFlag = ({
  stateTags,
  wakeFeeling,
  energyLevel,
}: {
  stateTags: DailyStateTag[];
  wakeFeeling: string | null;
  energyLevel: number | null;
}): boolean => {
  if (stateTags.includes("low_energy")) return true;
  if (wakeFeeling === "fatigued") return true;
  return isAtMostThreshold({ value: energyLevel, threshold: 2 });
};

const resolveGiDistressFlag = ({
  stateTags,
  semanticEnabled,
  combinedActiveCodes,
  legacyFallback,
}: {
  stateTags: DailyStateTag[];
  semanticEnabled: boolean;
  combinedActiveCodes: Record<string, boolean>;
  legacyFallback: ReturnType<typeof resolveLegacyLifestyleFallback>;
}): boolean => {
  if (stateTags.includes("headache_gi")) return true;
  if (!semanticEnabled) return legacyFallback.giDistress;
  return hasAnyActiveCode({
    activeCodes: combinedActiveCodes,
    keys: ["giSymptomsCue", "giRefluxOrIbs", "headacheCue"],
  });
};

const resolveSymptomFlags = ({
  semanticEnabled,
  combinedActiveCodes,
  legacyFallback,
  stateTags,
}: {
  semanticEnabled: boolean;
  combinedActiveCodes: Record<string, boolean>;
  legacyFallback: ReturnType<typeof resolveLegacyLifestyleFallback>;
  stateTags: DailyStateTag[];
}) => ({
  heavyLateDinnerNote: resolveSemanticCodeFlag({
    semanticEnabled,
    activeCodes: combinedActiveCodes,
    key: "heavyLateDinnerNote",
    legacyValue: legacyFallback.heavyLateDinnerNote,
  }),
  dehydrationSymptom: resolveSemanticCodeFlag({
    semanticEnabled,
    activeCodes: combinedActiveCodes,
    key: "dehydrationSymptom",
    legacyValue: legacyFallback.dehydrationSymptom,
  }),
  dizzinessSymptom: resolveSemanticCodeFlag({
    semanticEnabled,
    activeCodes: combinedActiveCodes,
    key: "dizzinessSymptom",
    legacyValue: legacyFallback.dizzinessSymptom,
  }),
  giDistress: resolveGiDistressFlag({
    stateTags,
    semanticEnabled,
    combinedActiveCodes,
    legacyFallback,
  }),
});

const resolveIsFastingPattern = ({
  ramadanFasting,
  lifestyleText,
  profile,
}: {
  ramadanFasting: boolean;
  lifestyleText: string;
  profile: NutritionProfile;
}): boolean => {
  if (ramadanFasting) return true;
  if (FASTING_PATTERN_REGEX.test(lifestyleText)) return true;
  return orDefault(profile.mealsPerDay, 3) <= 2;
};

const resolveDietaryFlags = ({
  profile,
}: {
  profile: NutritionProfile;
}): {
  dietaryPattern: DietaryPattern;
  isVegan: boolean;
  isVegetarian: boolean;
  isPlantBased: boolean;
} => {
  const dietaryPattern = orDefault<DietaryPattern>(
    profile.foodSources?.dietaryPattern,
    "omnivore",
  );
  const isVegan = dietaryPattern === "vegan";
  const isVegetarian = dietaryPattern === "vegetarian";
  return {
    dietaryPattern,
    isVegan,
    isVegetarian,
    isPlantBased: isVegan || isVegetarian,
  };
};

const resolveLifestyleFlags = ({
  semanticEnabled,
  combinedActiveCodes,
  legacyFallback,
  stateTags,
  sleepHours,
  sleepQuality,
  wakeFeeling,
  energyLevel,
  ramadanFasting,
  nightShift,
  lifestyleText,
  profile,
}: {
  semanticEnabled: boolean;
  combinedActiveCodes: Record<string, boolean>;
  legacyFallback: ReturnType<typeof resolveLegacyLifestyleFallback>;
  stateTags: DailyStateTag[];
  sleepHours: number | null;
  sleepQuality: number | null;
  wakeFeeling: string | null;
  energyLevel: number | null;
  ramadanFasting: boolean;
  nightShift: boolean;
  lifestyleText: string;
  profile: NutritionProfile;
}): NormalizedLifestyleFlags => ({
  ...resolveSymptomFlags({
    semanticEnabled,
    combinedActiveCodes,
    legacyFallback,
    stateTags,
  }),
  poorSleep: isPoorSleepFlag({
    stateTags,
    sleepHours,
    sleepQuality,
    wakeFeeling,
  }),
  highStress: stateTags.includes("high_stress"),
  lowEnergy: isLowEnergyFlag({ stateTags, wakeFeeling, energyLevel }),
  ramadanFasting,
  nightShift,
  isFastingPattern: resolveIsFastingPattern({
    ramadanFasting,
    lifestyleText,
    profile,
  }),
});

const buildIdentityFields = ({
  input,
  language,
  dateBase,
  schedule,
}: {
  input: RecommendationEngineInput;
  language: string | undefined;
  dateBase: ReturnType<typeof resolveInputDateBase>;
  schedule: ReturnType<typeof resolveScheduleContext>;
}) => ({
  language,
  cleanDate: dateBase.cleanDate,
  referenceDateKey: dateBase.referenceDateKey,
  validNow: dateBase.validNow,
  dayOfWeek: dateBase.dayOfWeek,
  dayEntry: schedule.dayEntry,
  executionLog: schedule.executionLog,
  meals: input.meals,
  mealTimestamps: input.mealTimestamps,
  waterMl: input.waterMl,
  foodHistory: input.foodHistory,
  nutritionState: input.nutritionState,
  nutritionPlan: input.nutritionPlan,
  micronutrientAnalysis: input.micronutrientAnalysis,
  dailyLogs: dateBase.dailyLogs,
  referenceLookup: input.referenceLookup,
  liveMealContext: input.liveMealContext,
  surfaceScope: input.surfaceScope ?? "primary_advisor",
  semanticEnabled: schedule.semanticEnabled,
});

const buildTimingFields = ({
  schedule,
  circadian,
}: {
  schedule: ReturnType<typeof resolveScheduleContext>;
  circadian: ReturnType<typeof resolveCircadianContext>;
}) => ({
  unresolvedConflicts: schedule.notes.unresolvedConflicts,
  lifestyleText: schedule.notes.lifestyleText,
  timeBindingApplied: circadian.timeCtx.timeBindingApplied,
  timeBasis: circadian.timeCtx.timeBasis,
  timeOfDayPhase: circadian.timeCtx.timeOfDayPhase,
  advisorTimeOfDay: circadian.timeCtx.timeOfDay,
  localTime: circadian.timeCtx.localTime,
  resolvedTimezone: circadian.timeCtx.timezone,
  hoursUntilBedtime: circadian.timeCtx.hoursUntilBedtime,
  circadianSchedule: circadian.circadianSchedule,
});

const buildFlagsAndEvaluationFields = ({
  capabilities,
  signals,
  lifestyleFlags,
}: {
  capabilities: ReturnType<typeof resolveCapabilities>;
  signals: ReturnType<typeof resolveContextSignals>;
  lifestyleFlags: NormalizedLifestyleFlags;
}) => ({
  lifestyleFlags,
  evaluation: capabilities.evaluation,
  activeTargets: capabilities.activeTargets,
  clinicalFlags: signals.clinicalFlags,
  sportContext: signals.sportContext,
  lateCaffeine: signals.lateCaffeine,
});

const buildStateAndPersonalizationFields = ({
  input,
  schedule,
  executionState,
  dietary,
  unmappedInputs,
  sportContext,
}: {
  input: RecommendationEngineInput;
  schedule: ReturnType<typeof resolveScheduleContext>;
  executionState: ReturnType<typeof resolveExecutionState>;
  dietary: ReturnType<typeof resolveDietaryFlags>;
  unmappedInputs: string[];
  sportContext: ResolvedSportContext;
}) => ({
  sleepHours: executionState.sleepHours,
  sleepQuality: executionState.sleepQuality,
  wakeFeeling: executionState.wakeFeeling,
  energyLevel: executionState.energyLevel,
  stateTags: executionState.stateTags,
  menstrualPhase: resolveMenstrualPhase({
    state: input.nutritionState,
    executionLog: schedule.executionLog,
    stateTags: executionState.stateTags,
  }),
  dietaryPattern: dietary.dietaryPattern,
  isVegan: dietary.isVegan,
  isVegetarian: dietary.isVegetarian,
  isPlantBased: dietary.isPlantBased,
  userAge: orDefault(input.nutritionState.profile.age, 30),
  isOffDayMode: input.liveMealContext?.offDayMode === true,
  unmappedInputs,
  exertionTier: sportContext.exertionTier,
});

export const normalizeInput = (
  input: RecommendationEngineInput,
  language?: string,
): NormalizedRecommendationInput => {
  const dateBase = resolveInputDateBase({ input });
  const schedule = resolveScheduleContext({ input, dateBase });
  const circadian = resolveCircadianContext({ input, dateBase, schedule });
  const capabilities = resolveCapabilities({ input, dateBase });
  const signals = resolveContextSignals({ input, dateBase, schedule, circadian });
  const executionState = resolveExecutionState({
    executionLog: schedule.executionLog,
  });
  const lifestyleFlags = resolveLifestyleFlags({
    semanticEnabled: schedule.semanticEnabled,
    combinedActiveCodes: schedule.notes.combinedActiveCodes,
    legacyFallback: schedule.notes.legacyFallback,
    stateTags: executionState.stateTags,
    sleepHours: executionState.sleepHours,
    sleepQuality: executionState.sleepQuality,
    wakeFeeling: executionState.wakeFeeling,
    energyLevel: executionState.energyLevel,
    ramadanFasting: schedule.notes.ramadanFasting,
    nightShift: schedule.notes.nightShift,
    lifestyleText: schedule.notes.lifestyleText,
    profile: input.nutritionState.profile,
  });
  const dietary = resolveDietaryFlags({ profile: input.nutritionState.profile });
  const unmappedInputs = resolveUnmappedInputs({
    inputTimezone: input.timezone,
    resolvedTimezone: circadian.timeCtx.timezone,
    inputNow: input.now,
    noteUnmappedKeys: schedule.notes.unmappedNoteKeys,
  });
  return {
    ...buildIdentityFields({ input, language, dateBase, schedule }),
    ...buildTimingFields({ schedule, circadian }),
    ...buildFlagsAndEvaluationFields({ capabilities, signals, lifestyleFlags }),
    ...buildStateAndPersonalizationFields({
      input,
      schedule,
      executionState,
      dietary,
      unmappedInputs,
      sportContext: signals.sportContext,
    }),
  };
};
