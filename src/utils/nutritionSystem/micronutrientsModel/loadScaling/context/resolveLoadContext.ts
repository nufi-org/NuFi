import type {
  CorePhysiologyProfile,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";
import type {
  SportMicronutrientProfile,
  WorkDemandInput,
} from "../../shiftReason";
import type {
  AgeBandTuple,
  DemographicValues,
  LoadProvenanceEntry,
  MicronutrientLoadOptions,
  ResolvedLoadContext,
  SportIntensityTable,
} from "../schemas/contracts";

export const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const isExertionalSport = (
  hasTrainingDay: boolean,
  sport: SportMicronutrientProfile,
): boolean => hasTrainingDay && sport !== "none" && sport !== "mobility";

export const lookupSportValue = (
  table: SportIntensityTable,
  ctx: ResolvedLoadContext,
  fallbackValue: number,
): number => {
  if (!isExertionalSport(ctx.hasTrainingDay, ctx.effectiveSport)) {
    return fallbackValue;
  }
  const row = table[ctx.effectiveSport] ?? table.mixed;
  return row ? row[ctx.effectiveIntensity] : fallbackValue;
};

export const pickDemographic = (
  ctx: ResolvedLoadContext,
  values: DemographicValues,
): number => {
  if (ctx.isPregnant) return ctx.isTeen ? values.pregTeen : values.pregAdult;
  if (ctx.isLactating) return ctx.isTeen ? values.lactTeen : values.lactAdult;
  if (ctx.isFemale) {
    if (ctx.isTeen) return values.femaleTeen;
    if (ctx.age >= 51 && values.femaleAdult51Plus !== undefined) {
      return values.femaleAdult51Plus;
    }
    return values.femaleAdult;
  }
  if (ctx.isTeen) return values.maleTeen;
  if (ctx.age >= 51 && values.maleAdult51Plus !== undefined) {
    return values.maleAdult51Plus;
  }
  return values.maleAdult;
};

export const pickByAgeBand = (
  ctx: ResolvedLoadContext,
  bands: AgeBandTuple,
): number => {
  const idx = ctx.isTeen ? 0 : ctx.age <= 30 ? 1 : 2;
  if (ctx.isPregnant) return bands.preg[idx];
  if (ctx.isLactating) return bands.lact[idx];
  return ctx.isFemale ? bands.female[idx] : bands.male[idx];
};

const resolvePhysiologyBasics = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  options: MicronutrientLoadOptions,
) => {
  const isFemale = profile.sex === "female";
  const rawAge = Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const age = Math.max(14, rawAge);
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0 ? profile.weightKg : 70;
  const safeExertionMin =
    typeof options.dailySweatMinutes === "number" &&
    Number.isFinite(options.dailySweatMinutes)
      ? Math.max(0, options.dailySweatMinutes)
      : Number.isFinite(avgDailyExertionMin) && avgDailyExertionMin >= 0
        ? avgDailyExertionMin
        : 0;

  return { isFemale, age, isTeen: age >= 14 && age <= 18, safeWeightKg, safeExertionMin };
};

const resolveDietaryFlags = (
  profile: CorePhysiologyProfile,
  options: MicronutrientLoadOptions,
) => {
  const proteinSources = profile.foodSources?.proteinSources;
  const isPlantProteinOnly =
    Array.isArray(proteinSources) &&
    proteinSources.length > 0 &&
    proteinSources.every((s) => s === "legumes" || s === "tofu");
  const isVegan =
    Boolean(options.veganOverride) ||
    profile.foodSources?.dietaryPattern === "vegan" ||
    profile.currentEatingHabit === "vegan_plant";
  const isPlantFocused =
    isVegan ||
    profile.foodSources?.dietaryPattern === "vegetarian" ||
    isPlantProteinOnly;

  return { isVegan, isPlantFocused };
};

const resolveActivityDemand = (
  profile: CorePhysiologyProfile,
  options: MicronutrientLoadOptions,
) => {
  const isRestDay = Boolean(options.isRestDay) || options.hasTrainingDay === false;
  const defaultHasTraining =
    options.sportProfile !== undefined && options.sportProfile !== "none"
      ? true
      : profile.doesExercise;
  const hasTrainingDay = !isRestDay && (options.hasTrainingDay ?? defaultHasTraining);

  const effectiveSport: SportMicronutrientProfile = !hasTrainingDay
    ? "none"
    : options.sportProfile ?? (profile.doesExercise ? profile.exerciseType : "none");
  const effectiveIntensity: Tier2ExerciseIntensity = hasTrainingDay
    ? options.workoutIntensity ?? profile.exerciseIntensity ?? "moderate"
    : "light";
  const effectiveWork: WorkDemandInput =
    options.workIntensity ?? profile.dailyWorkLevel ?? "desk";

  return { isRestDay, hasTrainingDay, effectiveSport, effectiveIntensity, effectiveWork };
};

const buildProvenanceEntries = (params: {
  age: number;
  isPregnant: boolean;
  isLactating: boolean;
  isPlantFocused: boolean;
  hasTrainingDay: boolean;
  effectiveSport: SportMicronutrientProfile;
  effectiveIntensity: Tier2ExerciseIntensity;
  safeExertionMin: number;
}): LoadProvenanceEntry[] => {
  const entries: LoadProvenanceEntry[] = [
    { rule: "age_band", detail: params.age <= 18 ? "teen_14_18" : `adult_${params.age}` },
  ];
  if (params.isPregnant) entries.push({ rule: "life_stage", detail: "pregnant" });
  if (params.isLactating) entries.push({ rule: "life_stage", detail: "lactating" });
  if (params.isPlantFocused) entries.push({ rule: "bioavailability", detail: "plant_focused" });
  if (params.hasTrainingDay) {
    entries.push({
      rule: "sport_load",
      detail: `${params.effectiveSport}:${params.effectiveIntensity}:${params.safeExertionMin}m`,
    });
  }
  return entries;
};

export const resolveLoadContext = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  options: MicronutrientLoadOptions,
): ResolvedLoadContext => {
  const basics = resolvePhysiologyBasics(profile, avgDailyExertionMin, options);
  const status = profile.physiologicalStatus;
  const isPregnant = basics.isFemale && status === "pregnant";
  const isLactating = basics.isFemale && status === "lactating";
  const diet = resolveDietaryFlags(profile, options);
  const activity = resolveActivityDemand(profile, options);
  const menstrualPhaseActive = Boolean(options.menstrualPhaseActive);

  return {
    profile,
    ...basics,
    isPregnant,
    isLactating,
    ...diet,
    ...activity,
    moderateSweatLoad: basics.safeExertionMin >= 25 && basics.safeExertionMin < 45,
    highSweatLoad: basics.safeExertionMin >= 45,
    veryHighSweatLoad: basics.safeExertionMin >= 75,
    menstrualPhaseActive,
    reasonCtx: {
      sportProfile: activity.effectiveSport,
      sportLabel: options.sportLabel ?? null,
      workoutIntensity: activity.effectiveIntensity,
      workIntensity: activity.effectiveWork,
      hasTrainingDay: activity.hasTrainingDay,
      isRestDay: activity.isRestDay,
      isPlantFocused: diet.isPlantFocused,
      menstrualPhaseActive,
    },
    provenance: buildProvenanceEntries({
      age: basics.age,
      isPregnant,
      isLactating,
      isPlantFocused: diet.isPlantFocused,
      hasTrainingDay: activity.hasTrainingDay,
      effectiveSport: activity.effectiveSport,
      effectiveIntensity: activity.effectiveIntensity,
      safeExertionMin: basics.safeExertionMin,
    }),
  };
};
