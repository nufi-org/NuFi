import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import type { AIRecommendation } from "@/src/utils/aiRecommendations/types";
import { resolveBaseProfileContext } from "./contextExtraction/baseProfileContext";
import type { BaseProfileContext } from "./contextExtraction/baseProfileContext";
import { resolveCircadianSignals } from "./contextExtraction/circadianSignals";
import { resolveLimitingAndLoggingSignals } from "./contextExtraction/limitingAndLogging";
import { resolveCleanDate, resolvePhaseAndPastDay } from "./contextExtraction/phaseAndTime";
import { resolveSleepAndEnergySignals } from "./contextExtraction/sleepSignals";
import { resolveSparseAndDriftSignals } from "./contextExtraction/sparseAndDrift";
import {
  assembleCoreTipsContext,
  assembleEvalTipsContext,
  resolveLateCaffeine,
} from "./contextExtraction/tipsContextAssembly";
import type { DailyTipEvalContext } from "./catalogTypes";
import type { CoreTipsContext } from "./coreTipsRules";
import { detectFoodSignals, mergeCoachFoodMetrics } from "./foodSignals";
import { hashDateSeed } from "./primitivesAndSeeds";
import {
  parseNotesAndConflicts,
  resolveNutritionTargets,
} from "./tipConflictsAndTargets";
import type { DailyTipsCoachSnapshot, DailyTipsEngineInput } from "./types";

type CoachSnapshot = DailyTipsCoachSnapshot | null;

export interface ExtractedDailyTipContexts {
  readonly cleanDate: string;
  readonly seed: number;
  readonly retiredSet: ReadonlySet<string>;
  readonly coreCtx: CoreTipsContext;
  readonly evalCtx: DailyTipEvalContext;
}

export {
  isEveningOrNightPhase,
  isMiddayOrLaterPhase,
  resolveCleanDate,
  resolveEstimatedSweatMinutes,
  resolvePhaseAndPastDay,
} from "./contextExtraction/phaseAndTime";

const resolveRetiredTipSet = ({
  retiredTipIds,
}: {
  retiredTipIds: DailyTipsEngineInput["retiredTipIds"];
}) =>
  retiredTipIds instanceof Set
    ? retiredTipIds
    : new Set(retiredTipIds ?? []);

const resolveExtractionState = ({
  cleanDate,
  now,
  nutritionState,
  aiRecommendation,
  unifiedState,
}: {
  cleanDate: string;
  now: Date;
  nutritionState: DailyTipsEngineInput["nutritionState"];
  aiRecommendation: CoachSnapshot;
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
}) => {
  const { phase, isPastDay } = resolvePhaseAndPastDay(
    cleanDate,
    now,
    aiRecommendation,
    unifiedState,
  );
  const { profile } = nutritionState;
  const base = resolveBaseProfileContext({
    nutritionState,
    cleanDate,
    unifiedState,
  });
  return { phase, isPastDay, profile, base };
};

const resolveFoodAndTargetSignals = ({
  meals,
  waterMl,
  aiRecommendation,
  profile,
  base,
}: {
  meals: DailyTipsEngineInput["meals"];
  waterMl: number;
  aiRecommendation: CoachSnapshot;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  base: BaseProfileContext;
}) => {
  const targets = resolveNutritionTargets({
    profile,
    waterMl,
    aiRecommendation,
    targetsExplicitlyUnconfigured: base.targetsExplicitlyUnconfigured,
    age: base.age,
    isCutting: base.isCutting,
    isBulking: base.isBulking,
  });
  const foods = mergeCoachFoodMetrics(
    detectFoodSignals({
      meals,
      firstMainSlot: base.firstMainSlot,
      lastMainSlot: base.lastMainSlot,
      waterMl: targets.effectiveWaterMl,
      targetWaterMl: targets.effectiveWaterTargetMl,
      targetProteinG: targets.effectiveProteinTargetG,
    }),
    aiRecommendation,
  );
  return { targets, foods };
};

const resolveBaseSignals = ({
  meals,
  waterMl,
  now,
  cleanDate,
  nutritionState,
  aiRecommendation,
  unifiedState,
  phase,
  isPastDay,
  profile,
  base,
}: {
  meals: DailyTipsEngineInput["meals"];
  waterMl: number;
  now: Date;
  cleanDate: string;
  nutritionState: DailyTipsEngineInput["nutritionState"];
  aiRecommendation: CoachSnapshot;
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
  phase: ReturnType<typeof resolvePhaseAndPastDay>["phase"];
  isPastDay: boolean;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  base: BaseProfileContext;
}) => {
  const { targets, foods } = resolveFoodAndTargetSignals({
    meals,
    waterMl,
    aiRecommendation,
    profile,
    base,
  });
  const sleepEnergy = resolveSleepAndEnergySignals({
    executionLog: base.executionLog,
    clinicalAnemiaOrLowIron: base.clinical.anemiaOrLowIron,
    physiologicalStatus: profile.physiologicalStatus,
  });
  const notes = parseNotesAndConflicts(
    nutritionState,
    base.executionLog,
    sleepEnergy.stateTags,
    unifiedState,
  );
  const lateCaffeine = resolveLateCaffeine({
    unifiedState,
    aiRecommendation,
    dayEntry: base.dayEntry,
    meals,
    now,
    cleanDate,
    nutritionState,
  });
  return {
    targets,
    foods,
    sleepEnergy,
    notes,
    lateCaffeine,
    phase,
    isPastDay,
  };
};

const resolveDownstreamSignals = ({
  now,
  aiRecommendation,
  profile,
  base,
  notes,
  isPastDay,
  foods,
  targets,
  phase,
  sleepEnergy,
  nutritionState,
}: {
  now: Date;
  aiRecommendation: CoachSnapshot;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  base: BaseProfileContext;
  notes: ReturnType<typeof parseNotesAndConflicts>;
  isPastDay: boolean;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  targets: ReturnType<typeof resolveNutritionTargets>;
  phase: ReturnType<typeof resolvePhaseAndPastDay>["phase"];
  sleepEnergy: ReturnType<typeof resolveSleepAndEnergySignals>;
  nutritionState: DailyTipsEngineInput["nutritionState"];
}) => {
  const { hasCustomBedtime, circadian } = resolveCircadianSignals({
    aiRecommendation,
    profile,
    executionLog: base.executionLog,
    notes,
    isPastDay,
    now,
  });
  const limitsAndLogging = resolveLimitingAndLoggingSignals({
    aiRecommendation,
    foods,
    targets,
    phase,
    isPastDay,
    takesSupplements: base.takesSupplements,
    weightKg: profile.weightKg,
  });
  const sparseAndDrift = resolveSparseAndDriftSignals({
    nutritionState,
    aiRecommendation,
    executionLog: base.executionLog,
    isNightShift: notes.isNightShift,
    targetsExplicitlyUnconfigured: base.targetsExplicitlyUnconfigured,
    sleepHours: sleepEnergy.sleepHours,
    stateTags: sleepEnergy.stateTags,
    mealsPerDay: base.mealsPerDay,
    dietaryPattern: base.dietaryPattern,
    isCutting: base.isCutting,
    hasCustomBedtime,
  });
  return { circadian, limitsAndLogging, sparseAndDrift };
};

const buildExtractedContexts = ({
  cleanDate,
  phase,
  isPastDay,
  seed,
  profile,
  aiRecommendation,
  base,
  sleepEnergy,
  notes,
  foods,
  lateCaffeine,
  circadian,
  limitsAndLogging,
  sparseAndDrift,
}: {
  cleanDate: string;
  phase: ReturnType<typeof resolvePhaseAndPastDay>["phase"];
  isPastDay: boolean;
  seed: number;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  aiRecommendation: CoachSnapshot;
  base: BaseProfileContext;
  sleepEnergy: ReturnType<typeof resolveSleepAndEnergySignals>;
  notes: ReturnType<typeof parseNotesAndConflicts>;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  lateCaffeine: boolean;
  circadian: ReturnType<typeof resolveCircadianSignals>["circadian"];
  limitsAndLogging: ReturnType<typeof resolveLimitingAndLoggingSignals>;
  sparseAndDrift: ReturnType<typeof resolveSparseAndDriftSignals>;
}) => ({
  coreCtx: assembleCoreTipsContext({
    phase,
    isPastDay,
    base,
    sleepEnergy,
    notes,
    foods,
    lateCaffeine,
  }),
  evalCtx: assembleEvalTipsContext({
    cleanDate,
    phase,
    isPastDay,
    seed,
    profile,
    aiRecommendation,
    base,
    sleepEnergy,
    notes,
    foods,
    lateCaffeine,
    circadian,
    limitsAndLogging,
    sparseAndDrift,
  }),
});

const normalizeTipInput = ({ input }: { input: DailyTipsEngineInput }) => {
  const {
    date,
    now = new Date(),
    nutritionState,
    meals,
    waterMl = 0,
    aiRecommendation = null,
    retiredTipIds,
  } = input;
  const retiredSet = resolveRetiredTipSet({ retiredTipIds });
  const cleanDate = resolveCleanDate(date, now);
  const unifiedState = selectUnifiedAdvisorState(
    aiRecommendation as Partial<AIRecommendation> | null,
    "daily_tips",
  );
  return {
    now,
    nutritionState,
    meals,
    waterMl,
    aiRecommendation,
    cleanDate,
    unifiedState,
    retiredSet,
  };
};

export const extractDailyTipContexts = (
  input: DailyTipsEngineInput,
): ExtractedDailyTipContexts => {
  const prepared = normalizeTipInput({ input });
  const { phase, isPastDay, profile, base } = resolveExtractionState(prepared);
  const baseSignals = resolveBaseSignals({
    ...prepared,
    phase,
    isPastDay,
    profile,
    base,
  });
  const downstream = resolveDownstreamSignals({
    ...prepared,
    profile,
    base,
    notes: baseSignals.notes,
    isPastDay,
    foods: baseSignals.foods,
    targets: baseSignals.targets,
    phase,
    sleepEnergy: baseSignals.sleepEnergy,
  });
  const seed = hashDateSeed(prepared.cleanDate);
  return {
    cleanDate: prepared.cleanDate,
    seed,
    retiredSet: prepared.retiredSet,
    ...buildExtractedContexts({
      cleanDate: prepared.cleanDate,
      seed,
      profile,
      aiRecommendation: prepared.aiRecommendation,
      base,
      ...baseSignals,
      ...downstream,
    }),
  };
};
