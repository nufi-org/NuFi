import type { DayScheduleEntry } from "@/src/types/nutritionSystem";

const resolveSleepHours = ({
  executionLog,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
}): number | null => {
  if (typeof executionLog?.sleepHours !== "number") return null;
  if (!Number.isFinite(executionLog.sleepHours)) return null;
  return executionLog.sleepHours;
};

const hasLowSleepQuality = ({
  executionLog,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
}): boolean => {
  if (executionLog?.sleepQuality === null) return false;
  if (executionLog?.sleepQuality === undefined) return false;
  return executionLog.sleepQuality <= 2;
};

const hasPoorSleepSignal = ({
  sleepHours,
  executionLog,
  stateTags,
}: {
  sleepHours: number | null;
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  stateTags: readonly string[];
}): boolean => {
  if (sleepHours !== null && sleepHours < 6.5) return true;
  if (hasLowSleepQuality({ executionLog })) return true;
  return stateTags.includes("poor_sleep");
};

const hasHighStressSignal = ({ stateTags }: { stateTags: readonly string[] }) => {
  if (stateTags.includes("high_stress")) return true;
  return stateTags.includes("low_energy");
};

const hasLowEnergySignal = ({
  stateTags,
  executionLog,
}: {
  stateTags: readonly string[];
  executionLog: DayScheduleEntry["executionLog"] | undefined;
}): boolean => {
  if (stateTags.includes("low_energy")) return true;
  if (typeof executionLog?.energyLevel !== "number") return false;
  return executionLog.energyLevel <= 2;
};

const hasClinicalMenstrualRisk = ({
  clinicalAnemiaOrLowIron,
  physiologicalStatus,
}: {
  clinicalAnemiaOrLowIron: boolean;
  physiologicalStatus: string | undefined;
}): boolean => {
  if (clinicalAnemiaOrLowIron) return true;
  if (physiologicalStatus === "pregnant") return true;
  return physiologicalStatus === "postpartum";
};

export const resolveSleepAndEnergySignals = ({
  executionLog,
  clinicalAnemiaOrLowIron,
  physiologicalStatus,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  clinicalAnemiaOrLowIron: boolean;
  physiologicalStatus: string | undefined;
}) => {
  const stateTags = executionLog?.stateTags ?? [];
  const sleepHours = resolveSleepHours({ executionLog });
  const poorWakeFeeling = executionLog?.wakeFeeling === "fatigued";
  const menstrualPhase = executionLog?.menstrualCyclePhase === "menstrual";
  const lutealPhase = executionLog?.menstrualCyclePhase === "luteal";
  return {
    stateTags,
    sleepHours,
    hasPoorSleep: hasPoorSleepSignal({ sleepHours, executionLog, stateTags }),
    hasHighStress: hasHighStressSignal({ stateTags }),
    lowEnergy: hasLowEnergySignal({ stateTags, executionLog }),
    poorWakeFeeling,
    menstrualPhase,
    lutealPhase,
    isMenstrualOrLowIronRisk:
      menstrualPhase ||
      hasClinicalMenstrualRisk({ clinicalAnemiaOrLowIron, physiologicalStatus }),
  };
};

