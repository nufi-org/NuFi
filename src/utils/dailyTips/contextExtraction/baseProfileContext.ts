import {
  extractClinicalFlags,
  resolveSportContext,
} from "@/src/utils/aiRecommendations/contextExtractors";
import type { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import { parseIsoDateToDayOfWeek } from "@/src/utils/nutritionSystem/activeTargets";
import { resolveConfiguredMainMealSlots } from "@/src/utils/nutritionSystem/mealSlots";
import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import type { DailyTipsEngineInput } from "../types";
import { resolveEstimatedSweatMinutes } from "./phaseAndTime";

const isWeekendDay = ({ dayOfWeek }: { dayOfWeek: ReturnType<typeof parseIsoDateToDayOfWeek> }) => {
  if (dayOfWeek === "friday") return true;
  if (dayOfWeek === "saturday") return true;
  return dayOfWeek === "sunday";
};

const resolveMealSlotBounds = ({
  profile,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}) => {
  const configuredMainSlots = resolveConfiguredMainMealSlots(
    profile.mealsPerDay,
    profile.mainMealOrder,
  );
  return {
    firstMainSlot: configuredMainSlots[0] ?? "breakfast",
    lastMainSlot:
      configuredMainSlots[configuredMainSlots.length - 1] ?? "dinner",
  };
};

const isDeskWorkSignal = ({
  profile,
  dayEntry,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  dayEntry: DayScheduleEntry | undefined;
}) => {
  if (profile.dailyWorkLevel === "desk") return true;
  return dayEntry?.workMovement === "sedentary";
};

const isPhysicalWorkSignal = ({
  profile,
  dayEntry,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  dayEntry: DayScheduleEntry | undefined;
}) => {
  if (profile.dailyWorkLevel === "moderate_active") return true;
  if (profile.dailyWorkLevel === "heavy_physical") return true;
  if (dayEntry?.workMovement === "moderate_active") return true;
  return dayEntry?.workMovement === "heavy_physical";
};

const hasOliveOilPreference = ({
  profile,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}) => (profile.foodSources?.fatSources ?? []).some((s) => /olive|زيتون/i.test(s));

const resolveProfileFlags = ({
  profile,
  dayEntry,
  dietaryPattern,
  isCutting,
  unifiedState,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  dayEntry: DayScheduleEntry | undefined;
  dietaryPattern: NonNullable<
    DailyTipsEngineInput["nutritionState"]["profile"]["foodSources"]
  >["dietaryPattern"];
  isCutting: boolean;
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
}) => {
  const age = profile.age ?? 30;
  return {
    age,
    isOlderAdult: age >= 60,
    mealsPerDay: Math.max(1, Math.min(6, Math.round(profile.mealsPerDay || 3))),
    takesSupplements: Boolean(profile.takesSupplements),
    dietaryPattern,
    isPlantBased:
      dietaryPattern === "vegan" || dietaryPattern === "vegetarian",
    isCutting,
    isBulking: profile.goal === "bulk",
    fastCutPace: isCutting && profile.goalPace === "aggressive",
    targetsExplicitlyUnconfigured:
      unifiedState.isUnifiedContractValid && !unifiedState.targetsConfigured,
    isDeskWork: isDeskWorkSignal({ profile, dayEntry }),
    isPhysicalWork: isPhysicalWorkSignal({ profile, dayEntry }),
    hasOliveOilPref: hasOliveOilPreference({ profile }),
  };
};

export const resolveBaseProfileContext = ({
  nutritionState,
  cleanDate,
  unifiedState,
}: {
  nutritionState: DailyTipsEngineInput["nutritionState"];
  cleanDate: string;
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
}) => {
  const dayOfWeek = parseIsoDateToDayOfWeek(cleanDate);
  const dayEntry = nutritionState.weeklySchedule?.[dayOfWeek];
  const { profile } = nutritionState;
  const dietaryPattern = profile.foodSources?.dietaryPattern ?? "omnivore";
  const isCutting = profile.goal === "cut";
  return {
    dayOfWeek,
    isWeekend: isWeekendDay({ dayOfWeek }),
    dayEntry,
    executionLog: dayEntry?.executionLog,
    clinical: extractClinicalFlags(profile),
    sport: resolveSportContext(
      nutritionState,
      dayEntry,
      resolveEstimatedSweatMinutes(dayEntry, profile.doesExercise),
    ),
    ...resolveMealSlotBounds({ profile }),
    ...resolveProfileFlags({
      profile,
      dayEntry,
      dietaryPattern,
      isCutting,
      unifiedState,
    }),
  };
};

export type BaseProfileContext = ReturnType<typeof resolveBaseProfileContext>;
