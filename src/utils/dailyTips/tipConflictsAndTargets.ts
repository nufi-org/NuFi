import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import type { DailyTipCoachEval } from "./catalogTypes";
import type { ConflictPrecedence } from "./coreTipsRules";
import type { DailyTipsCoachSnapshot, DailyTipsEngineInput } from "./types";

const FALLBACK_NEGATED = /\b(no|not|never|without)\b|لا|ما|مش|مو/;
const GI_FALLBACK_PATTERN =
  /(stomach|nausea|bloat|reflux|diarrhea|constipat|gi\b|معدة|غثيان|انتفاخ|ارتجاع|اسهال|إسهال|امساك|إمساك|قولون)/;
const HEADACHE_FALLBACK_PATTERN = /(headache|migraine|dizzy|صداع|شقيقة|دوخة)/;
const RAMADAN_FALLBACK_PATTERN =
  /(ramadan|suhoor|suhur|iftar|sahoor|رمضان|سحور|إفطار.?صائم|صيام.?رمضان|صائم|صيام.?إسلامي)/;
const NIGHT_SHIFT_FALLBACK_PATTERN =
  /(night shift|shift work|graveyard shift|overnight shift|مناوبة.?ليلية|شفت.?ليلي|عمل.?ليلي|دوام.?ليلي|وردية.?ليلية)/;

export interface ParsedNotesContext {
  readonly symptomsRaw: string;
  readonly mealTimingRaw: string;
  readonly adjustmentNotesRaw: string;
  readonly profileNotesRaw: string;
  readonly giSymptoms: boolean;
  readonly headache: boolean;
  readonly isRamadan: boolean;
  readonly isNightShift: boolean;
  readonly conflictCodes: ReadonlyMap<string, ConflictPrecedence>;
}

interface ConflictSignalRule {
  readonly key: "giSymptoms" | "headache" | "isRamadan" | "isNightShift";
  readonly unifiedFlagKey?: "ramadanFasting" | "nightShift";
  readonly semanticCodeKeys: readonly string[];
  readonly fallbackPattern: RegExp;
  readonly negationScope: "symptom" | "lifestyle";
  readonly includeHeadacheGiTag: boolean;
}

const CONFLICT_SIGNAL_RULES: readonly ConflictSignalRule[] = [
  {
    key: "giSymptoms",
    semanticCodeKeys: ["giSymptomsCue", "giRefluxOrIbs"],
    fallbackPattern: GI_FALLBACK_PATTERN,
    negationScope: "symptom",
    includeHeadacheGiTag: true,
  },
  {
    key: "headache",
    semanticCodeKeys: ["headacheCue", "dizzinessSymptom"],
    fallbackPattern: HEADACHE_FALLBACK_PATTERN,
    negationScope: "symptom",
    includeHeadacheGiTag: true,
  },
  {
    key: "isRamadan",
    unifiedFlagKey: "ramadanFasting",
    semanticCodeKeys: ["ramadanFasting"],
    fallbackPattern: RAMADAN_FALLBACK_PATTERN,
    negationScope: "lifestyle",
    includeHeadacheGiTag: false,
  },
  {
    key: "isNightShift",
    unifiedFlagKey: "nightShift",
    semanticCodeKeys: ["nightShift"],
    fallbackPattern: NIGHT_SHIFT_FALLBACK_PATTERN,
    negationScope: "lifestyle",
    includeHeadacheGiTag: false,
  },
];

interface ConflictSourceItem {
  readonly code: string;
  readonly status: string;
  readonly precedence: ConflictPrecedence;
}

const collectConflictCodes = (
  sources: readonly ConflictSourceItem[],
): ReadonlyMap<string, ConflictPrecedence> => {
  const conflictCodes = new Map<string, ConflictPrecedence>();
  for (const conflict of sources) {
    if (
      conflict.status === "needs_confirmation" &&
      !conflictCodes.has(conflict.code)
    ) {
      conflictCodes.set(conflict.code, conflict.precedence);
    }
  }
  return conflictCodes;
};

const evaluateConflictRule = (
  rule: ConflictSignalRule,
  params: {
    unifiedFlags: ReturnType<typeof selectUnifiedAdvisorState>["stateFlags"];
    isUnifiedValid: boolean;
    semanticEnabled: boolean;
    activeCodes: Record<string, boolean>;
    hasHeadacheGiTag: boolean;
    symptomCombined: string;
    lifestyleText: string;
    symptomNotNegated: boolean;
    lifestyleNotNegated: boolean;
  },
): boolean => {
  if (rule.includeHeadacheGiTag && params.hasHeadacheGiTag) {
    return true;
  }
  if (rule.unifiedFlagKey && params.isUnifiedValid && params.unifiedFlags) {
    return Boolean(params.unifiedFlags[rule.unifiedFlagKey]);
  }
  if (params.semanticEnabled) {
    return rule.semanticCodeKeys.some((codeKey) => Boolean(params.activeCodes[codeKey]));
  }
  const targetText =
    rule.negationScope === "symptom"
      ? params.symptomCombined
      : params.lifestyleText;
  const notNegated =
    rule.negationScope === "symptom"
      ? params.symptomNotNegated
      : params.lifestyleNotNegated;
  return rule.fallbackPattern.test(targetText) && notNegated;
};

interface ParsedNoteFieldSet {
  readonly symptomsRaw: string;
  readonly mealTimingRaw: string;
  readonly adjustmentNotesRaw: string;
  readonly profileNotesRaw: string;
  readonly activeCodes: Record<string, boolean>;
  readonly noteConflicts: readonly ConflictSourceItem[];
}

const parseAllNoteFields = (
  nutritionState: DailyTipsEngineInput["nutritionState"],
  executionLog: DayScheduleEntry["executionLog"] | undefined,
  semanticEnabled: boolean,
): ParsedNoteFieldSet => {
  const { profile } = nutritionState;
  const guardCtx = {
    enabled: semanticEnabled,
    activeAllergies: profile.allergies,
    activeReligiousRules: profile.religiousDietaryRules,
    dietaryPattern: profile.foodSources?.dietaryPattern,
  };

  const symptomsRaw = executionLog?.headachesOrSymptoms ?? "";
  const mealTimingRaw = executionLog?.mealTimingNotes ?? "";
  const adjustmentNotesRaw = executionLog?.adjustmentNotes ?? "";
  const profileNotesRaw = profile.foodSources?.notes ?? "";

  const parsedSymptoms = parseNutritionText(symptomsRaw, {
    ...guardCtx,
    field: "headachesOrSymptoms",
  });
  const parsedMealTiming = parseNutritionText(mealTimingRaw, {
    ...guardCtx,
    field: "mealTimingNotes",
  });
  const parsedAdjustmentNotes = parseNutritionText(adjustmentNotesRaw, {
    ...guardCtx,
    field: "adjustmentNotes",
  });
  const parsedProfileNotes = parseNutritionText(profileNotesRaw, {
    ...guardCtx,
    field: "foodSourcesNotes",
  });

  return {
    symptomsRaw,
    mealTimingRaw,
    adjustmentNotesRaw,
    profileNotesRaw,
    activeCodes: {
      ...parsedSymptoms.activeCodes,
      ...parsedMealTiming.activeCodes,
      ...parsedAdjustmentNotes.activeCodes,
      ...parsedProfileNotes.activeCodes,
    },
    noteConflicts: [
      ...parsedAdjustmentNotes.conflicts,
      ...parsedMealTiming.conflicts,
      ...parsedSymptoms.conflicts,
      ...parsedProfileNotes.conflicts,
    ],
  };
};

export const parseNotesAndConflicts = (
  nutritionState: DailyTipsEngineInput["nutritionState"],
  executionLog: DayScheduleEntry["executionLog"] | undefined,
  stateTags: readonly string[],
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>,
): ParsedNotesContext => {
  const semanticEnabled = nutritionState.semanticParsingEnabled !== false;
  const parsed = parseAllNoteFields(nutritionState, executionLog, semanticEnabled);
  const conflictCodes = collectConflictCodes([
    ...(nutritionState.auditLog ?? []),
    ...parsed.noteConflicts,
  ]);

  const symptomsText = parsed.symptomsRaw.toLowerCase();
  const symptomCombined = `${symptomsText} ${parsed.adjustmentNotesRaw.toLowerCase()}`;
  const lifestyleText = [
    parsed.mealTimingRaw,
    parsed.adjustmentNotesRaw,
    parsed.profileNotesRaw,
    parsed.symptomsRaw,
  ]
    .join(" ")
    .toLowerCase();

  const evalParams = {
    unifiedFlags: unifiedState.stateFlags,
    isUnifiedValid: unifiedState.isUnifiedContractValid,
    semanticEnabled,
    activeCodes: parsed.activeCodes,
    hasHeadacheGiTag: stateTags.includes("headache_gi"),
    symptomCombined,
    lifestyleText,
    symptomNotNegated: !FALLBACK_NEGATED.test(symptomsText),
    lifestyleNotNegated: !FALLBACK_NEGATED.test(lifestyleText),
  };

  const flags = Object.fromEntries(
    CONFLICT_SIGNAL_RULES.map((rule) => [
      rule.key,
      evaluateConflictRule(rule, evalParams),
    ]),
  ) as Record<ConflictSignalRule["key"], boolean>;

  return {
    symptomsRaw: parsed.symptomsRaw,
    mealTimingRaw: parsed.mealTimingRaw,
    adjustmentNotesRaw: parsed.adjustmentNotesRaw,
    profileNotesRaw: parsed.profileNotesRaw,
    giSymptoms: flags.giSymptoms,
    headache: flags.headache,
    isRamadan: flags.isRamadan,
    isNightShift: flags.isNightShift,
    conflictCodes,
  };
};

export interface NutritionTargetInput {
  readonly profile: DailyTipsEngineInput["nutritionState"]["profile"];
  readonly waterMl: number;
  readonly aiRecommendation: DailyTipsCoachSnapshot | null;
  readonly targetsExplicitlyUnconfigured: boolean;
  readonly age: number;
  readonly isCutting: boolean;
  readonly isBulking: boolean;
}

export interface ResolvedNutritionTargets {
  readonly effectiveWaterMl: number;
  readonly effectiveWaterTargetMl: number;
  readonly effectiveProteinTargetG: number;
  readonly effectiveCalorieTarget: number;
}

const pickPositive = (
  value: number | null | undefined,
  fallback: number,
): number => (typeof value === "number" && value > 0 ? value : fallback);

const resolveCalorieTarget = (
  weightKg: number,
  snapshotCaloriesTarget: number | null | undefined,
  options: {
    targetsExplicitlyUnconfigured: boolean;
    age: number;
    isCutting: boolean;
    isBulking: boolean;
  },
): number => {
  if (options.targetsExplicitlyUnconfigured) return 0;
  if (typeof snapshotCaloriesTarget === "number" && snapshotCaloriesTarget > 0) {
    return snapshotCaloriesTarget;
  }
  if (weightKg <= 0) return 0;

  const isMinor = options.age < 18;
  const multiplier =
    options.isCutting && !isMinor ? 24 : options.isBulking ? 36 : 30;
  return Math.max(isMinor ? 0 : 1200, Math.round(weightKg * multiplier));
};

export const resolveNutritionTargets = ({
  profile,
  waterMl,
  aiRecommendation,
  targetsExplicitlyUnconfigured,
  age,
  isCutting,
  isBulking,
}: NutritionTargetInput): ResolvedNutritionTargets => {
  const snap = aiRecommendation?.targetsSnapshot;
  const referenceWeightKg = profile.weightKg || 70;

  const effectiveWaterMl =
    waterMl > 0 ? waterMl : pickPositive(snap?.waterConsumedMl, 0);

  const effectiveWaterTargetMl = targetsExplicitlyUnconfigured
    ? 0
    : pickPositive(
        snap?.waterTargetMl,
        Math.max(2000, Math.round(referenceWeightKg * 32)),
      );

  const effectiveProteinTargetG = targetsExplicitlyUnconfigured
    ? 0
    : pickPositive(
        snap?.proteinTarget,
        Math.max(60, Math.round(referenceWeightKg * 1.4)),
      );

  const effectiveCalorieTarget = resolveCalorieTarget(
    profile.weightKg,
    snap?.caloriesTarget,
    {
      targetsExplicitlyUnconfigured,
      age,
      isCutting,
      isBulking,
    },
  );

  return {
    effectiveWaterMl,
    effectiveWaterTargetMl,
    effectiveProteinTargetG,
    effectiveCalorieTarget,
  };
};

const toNullableNumber = (value: number | null | undefined): number | null =>
  typeof value === "number" ? value : null;

export const buildCoachEval = (
  aiRecommendation: DailyTipsCoachSnapshot | null,
): DailyTipCoachEval => {
  const scoreBreakdown = aiRecommendation?.scoreBreakdown;
  const historyInsights = aiRecommendation?.historyInsights;
  const fq = aiRecommendation?.foodQualitySummary;

  const hasLowProduceHistory =
    typeof historyInsights?.lowProduceDaysCount === "number" &&
    historyInsights.lowProduceDaysCount >= 2;
  const hasLowDiversityHistory =
    typeof historyInsights?.uniqueFoodsCount === "number" &&
    historyInsights.recentDaysCount !== undefined &&
    historyInsights.recentDaysCount >= 3 &&
    historyInsights.uniqueFoodsCount <= 8;
  const hasNoFishHistory =
    historyInsights?.hasFishInHistory === false &&
    (historyInsights?.recentDaysCount ?? 0) >= 2;

  return {
    overall: toNullableNumber(scoreBreakdown?.overall),
    macroAlignment: toNullableNumber(scoreBreakdown?.macroAlignment),
    foodQuality: toNullableNumber(scoreBreakdown?.foodQuality),
    hydration: toNullableNumber(scoreBreakdown?.hydration),
    micronutrients: toNullableNumber(scoreBreakdown?.micronutrients),
    recoveryAndTiming: toNullableNumber(scoreBreakdown?.recoveryAndTiming),
    upfCount:
      typeof fq?.ultraProcessedCount === "number" ? fq.ultraProcessedCount : 0,
    lowProduceHistory: hasLowProduceHistory,
    lowDiversityHistory: hasLowDiversityHistory,
    noFishHistory: hasNoFishHistory,
    inputsActiveCount: aiRecommendation?.inputsActiveCount ?? 0,
  };
};
