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

interface ConflictRuleEvalParams {
  readonly unifiedFlags: ReturnType<typeof selectUnifiedAdvisorState>["stateFlags"];
  readonly isUnifiedValid: boolean;
  readonly semanticEnabled: boolean;
  readonly activeCodes: Record<string, boolean>;
  readonly hasHeadacheGiTag: boolean;
  readonly symptomCombined: string;
  readonly lifestyleText: string;
  readonly symptomNotNegated: boolean;
  readonly lifestyleNotNegated: boolean;
}

const resolveUnifiedConflictFlag = (
  rule: ConflictSignalRule,
  params: ConflictRuleEvalParams,
): boolean | null => {
  if (!rule.unifiedFlagKey) return null;
  if (!params.isUnifiedValid) return null;
  if (!params.unifiedFlags) return null;
  return Boolean(params.unifiedFlags[rule.unifiedFlagKey]);
};

const resolveFallbackConflictMatch = (
  rule: ConflictSignalRule,
  params: ConflictRuleEvalParams,
): boolean => {
  const targetText =
    rule.negationScope === "symptom"
      ? params.symptomCombined
      : params.lifestyleText;
  if (!rule.fallbackPattern.test(targetText)) return false;
  return rule.negationScope === "symptom"
    ? params.symptomNotNegated
    : params.lifestyleNotNegated;
};

const evaluateConflictRule = (
  rule: ConflictSignalRule,
  params: ConflictRuleEvalParams,
): boolean => {
  if (rule.includeHeadacheGiTag && params.hasHeadacheGiTag) {
    return true;
  }
  const unifiedFlag = resolveUnifiedConflictFlag(rule, params);
  if (unifiedFlag !== null) return unifiedFlag;
  if (params.semanticEnabled) {
    return rule.semanticCodeKeys.some((codeKey) => Boolean(params.activeCodes[codeKey]));
  }
  return resolveFallbackConflictMatch(rule, params);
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

const resolveCalorieMultiplier = (options: {
  age: number;
  isCutting: boolean;
  isBulking: boolean;
}): number => {
  const isMinor = options.age < 18;
  if (options.isCutting && !isMinor) return 24;
  return options.isBulking ? 36 : 30;
};

const resolveMinimumCalorieTarget = (age: number): number =>
  age < 18 ? 0 : 1200;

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
  const multiplier = resolveCalorieMultiplier(options);
  return Math.max(
    resolveMinimumCalorieTarget(options.age),
    Math.round(weightKg * multiplier),
  );
};

const resolveOptionalTarget = (
  targetsExplicitlyUnconfigured: boolean,
  snapshotValue: number | null | undefined,
  fallback: number,
): number =>
  targetsExplicitlyUnconfigured ? 0 : pickPositive(snapshotValue, fallback);

const resolveFallbackWaterTarget = (weightKg: number): number =>
  Math.max(2000, Math.round(weightKg * 32));

const resolveFallbackProteinTarget = (weightKg: number): number =>
  Math.max(60, Math.round(weightKg * 1.4));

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

  const effectiveWaterTargetMl = resolveOptionalTarget(
    targetsExplicitlyUnconfigured,
    snap?.waterTargetMl,
    resolveFallbackWaterTarget(referenceWeightKg),
  );
  const effectiveProteinTargetG = resolveOptionalTarget(
    targetsExplicitlyUnconfigured,
    snap?.proteinTarget,
    resolveFallbackProteinTarget(referenceWeightKg),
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

type HistoryInsights = NonNullable<
  DailyTipsCoachSnapshot["historyInsights"]
>;

const hasLowProduceHistory = (historyInsights?: HistoryInsights): boolean =>
  typeof historyInsights?.lowProduceDaysCount === "number" &&
  historyInsights.lowProduceDaysCount >= 2;

const hasLowDiversityHistory = (historyInsights?: HistoryInsights): boolean =>
  typeof historyInsights?.uniqueFoodsCount === "number" &&
  historyInsights.recentDaysCount !== undefined &&
  historyInsights.recentDaysCount >= 3 &&
  historyInsights.uniqueFoodsCount <= 8;

const hasNoFishHistory = (historyInsights?: HistoryInsights): boolean =>
  historyInsights?.hasFishInHistory === false &&
  (historyInsights?.recentDaysCount ?? 0) >= 2;

const buildCoachScoreFields = (
  scoreBreakdown: DailyTipsCoachSnapshot["scoreBreakdown"],
) => ({
  overall: toNullableNumber(scoreBreakdown?.overall),
  macroAlignment: toNullableNumber(scoreBreakdown?.macroAlignment),
  foodQuality: toNullableNumber(scoreBreakdown?.foodQuality),
  hydration: toNullableNumber(scoreBreakdown?.hydration),
  micronutrients: toNullableNumber(scoreBreakdown?.micronutrients),
  recoveryAndTiming: toNullableNumber(scoreBreakdown?.recoveryAndTiming),
});

export const buildCoachEval = (
  aiRecommendation: DailyTipsCoachSnapshot | null,
): DailyTipCoachEval => {
  const historyInsights = aiRecommendation?.historyInsights;
  const fq = aiRecommendation?.foodQualitySummary;
  return {
    ...buildCoachScoreFields(aiRecommendation?.scoreBreakdown),
    upfCount:
      typeof fq?.ultraProcessedCount === "number" ? fq.ultraProcessedCount : 0,
    lowProduceHistory: hasLowProduceHistory(historyInsights),
    lowDiversityHistory: hasLowDiversityHistory(historyInsights),
    noFishHistory: hasNoFishHistory(historyInsights),
    inputsActiveCount: aiRecommendation?.inputsActiveCount ?? 0,
  };
};
