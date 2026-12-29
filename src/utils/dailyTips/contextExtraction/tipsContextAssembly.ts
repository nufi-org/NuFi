import type { Food } from "@/src/screens/home/types";
import { detectLateCaffeine } from "@/src/utils/aiRecommendations/contextExtractors";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import type { TimeOfDayPhase } from "@/src/utils/aiRecommendations/types";
import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import type { DailyTipEvalContext } from "../catalogTypes";
import type { CoreTipsContext } from "../coreTipsRules";
import type { mergeCoachFoodMetrics } from "../foodSignals";
import { buildCoachEval } from "../tipConflictsAndTargets";
import type { ParsedNotesContext } from "../tipConflictsAndTargets";
import type {
  DailyTipsCoachSnapshot,
  DailyTipsEngineInput,
} from "../types";
import type { BaseProfileContext } from "./baseProfileContext";
import { resolveCircadianSignals } from "./circadianSignals";
import { resolveLimitingAndLoggingSignals } from "./limitingAndLogging";
import { resolveSleepAndEnergySignals } from "./sleepSignals";
import { resolveSparseAndDriftSignals } from "./sparseAndDrift";

type SleepEnergySignals = ReturnType<typeof resolveSleepAndEnergySignals>;
type CircadianSignalBundle = ReturnType<typeof resolveCircadianSignals>;
type LimitAndLoggingSignals = ReturnType<
  typeof resolveLimitingAndLoggingSignals
>;
type SparseAndDriftSignals = ReturnType<typeof resolveSparseAndDriftSignals>;

export const resolveLateCaffeine = (params: {
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
  aiRecommendation: DailyTipsCoachSnapshot | null;
  dayEntry: DayScheduleEntry | undefined;
  meals: DailyTipsEngineInput["meals"];
  now: Date;
  cleanDate: string;
  nutritionState: DailyTipsEngineInput["nutritionState"];
}): boolean => {
  const {
    unifiedState,
    aiRecommendation,
    dayEntry,
    meals,
    now,
    cleanDate,
    nutritionState,
  } = params;
  if (unifiedState.isUnifiedContractValid && unifiedState.stateFlags) {
    return unifiedState.stateFlags.lateCaffeineFlag;
  }

  return detectLateCaffeine({
    dayEntry,
    meals: meals as Record<string, Food[]>,
    now,
    targetDateIso: cleanDate,
    timeBindingApplied: true,
    timezone: aiRecommendation?.dailyContext?.timezone,
    circadianSchedule: undefined,
    semanticParsingEnabled: nutritionState.semanticParsingEnabled !== false,
  });
};

export const assembleCoreTipsContext = (params: {
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  base: BaseProfileContext;
  sleepEnergy: SleepEnergySignals;
  notes: ParsedNotesContext;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  lateCaffeine: boolean;
}): CoreTipsContext => {
  const { phase, isPastDay, base, sleepEnergy, notes, foods, lateCaffeine } =
    params;
  return {
    phase,
    isPastDay,
    mealsPerDay: base.mealsPerDay,
    takesSupplements: base.takesSupplements,
    isPlantBased: base.isPlantBased,
    isCutting: base.isCutting,
    isBulking: base.isBulking,
    isOlderAdult: base.isOlderAdult,
    hasOliveOilPref: base.hasOliveOilPref,
    hasPoorSleep: sleepEnergy.hasPoorSleep,
    hasHighStress: sleepEnergy.hasHighStress,
    isRamadan: notes.isRamadan,
    isNightShift: notes.isNightShift,
    isMenstrualOrLowIronRisk: sleepEnergy.isMenstrualOrLowIronRisk,
    hasCaffeineEveningOrLogged:
      foods.hasTeaOrCoffee || lateCaffeine || sleepEnergy.hasPoorSleep,
    clinical: base.clinical,
    sport: base.sport,
    foods,
    conflictCodes: notes.conflictCodes,
  };
};

const isNoProduceToday = ({
  foods,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}): boolean => {
  if (foods.totalItems <= 0) return false;
  if (foods.hasLeafyGreens) return false;
  if (foods.hasBerriesOrFruit) return false;
  if (foods.hasCruciferous) return false;
  if (foods.hasTomato) return false;
  return foods.fiberG < 10;
};

const resolveNeglectedSignals = ({
  base,
  profile,
  foods,
}: {
  base: BaseProfileContext;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}) => ({
  isTeen: base.age > 0 && base.age < 18,
  isLactating: profile.physiologicalStatus === "lactating",
  noProduceToday: isNoProduceToday({ foods }),
  noWaterLoggedToday: foods.waterMl === 0,
});

interface EvalIdentityParams {
  cleanDate: string;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  seed: number;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  base: BaseProfileContext;
}

const resolveEvalIdentityFields = ({
  cleanDate,
  phase,
  isPastDay,
  seed,
  profile,
  base,
}: EvalIdentityParams) => ({
  cleanDate,
  phase,
  isPastDay,
  dayOfWeek: base.dayOfWeek,
  isWeekend: base.isWeekend,
  seed,
  age: base.age,
  isOlderAdult: base.isOlderAdult,
  mealsPerDay: base.mealsPerDay,
  takesSupplements: base.takesSupplements,
  dietaryPattern: base.dietaryPattern,
  isPlantBased: base.isPlantBased,
  isCutting: base.isCutting,
  isBulking: base.isBulking,
  fastCutPace: base.fastCutPace,
  physiologicalStatus: profile.physiologicalStatus ?? "standard",
});

interface AssembleEvalParams extends EvalIdentityParams {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  sleepEnergy: SleepEnergySignals;
  notes: ParsedNotesContext;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  lateCaffeine: boolean;
  circadian: CircadianSignalBundle["circadian"];
  limitsAndLogging: LimitAndLoggingSignals;
  sparseAndDrift: SparseAndDriftSignals;
}

export const assembleEvalTipsContext = (params: AssembleEvalParams): DailyTipEvalContext => {
  const {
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
  } = params;
  return {
    ...resolveEvalIdentityFields(params),
    hasOliveOilPref: base.hasOliveOilPref,
    clinical: base.clinical,
    sport: base.sport,
    isDeskWork: base.isDeskWork,
    isPhysicalWork: base.isPhysicalWork,
    hasPoorSleep: sleepEnergy.hasPoorSleep,
    sleepHours: sleepEnergy.sleepHours,
    hasHighStress: sleepEnergy.hasHighStress,
    poorWakeFeeling: sleepEnergy.poorWakeFeeling,
    lowEnergy: sleepEnergy.lowEnergy,
    giSymptoms: notes.giSymptoms,
    headache: notes.headache,
    menstrualPhase: sleepEnergy.menstrualPhase,
    lutealPhase: sleepEnergy.lutealPhase,
    isRamadan: notes.isRamadan,
    isNightShift: notes.isNightShift,
    lateCaffeine,
    hasEveningWorkout: base.sport.workoutTiming === "evening",
    circadian,
    limits: limitsAndLogging.limits,
    logging: limitsAndLogging.logging,
    sparseInputs: sparseAndDrift.sparseInputs,
    drift: sparseAndDrift.drift,
    neglected: resolveNeglectedSignals({ base, profile, foods }),
    foods,
    ai: buildCoachEval(aiRecommendation),
  };
};
