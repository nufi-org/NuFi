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

const pickTeenOrAdult = (
  ctx: ResolvedLoadContext,
  teenValue: number,
  adultValue: number,
): number => (ctx.isTeen ? teenValue : adultValue);

const pickFemaleDemographic = (
  ctx: ResolvedLoadContext,
  values: DemographicValues,
): number => {
  if (ctx.isTeen) return values.femaleTeen;
  if (ctx.age < 51) return values.femaleAdult;
  return values.femaleAdult51Plus ?? values.femaleAdult;
};

const pickMaleDemographic = (
  ctx: ResolvedLoadContext,
  values: DemographicValues,
): number => {
  if (ctx.isTeen) return values.maleTeen;
  if (ctx.age < 51) return values.maleAdult;
  return values.maleAdult51Plus ?? values.maleAdult;
};

export const pickDemographic = (
  ctx: ResolvedLoadContext,
  values: DemographicValues,
): number => {
  if (ctx.isPregnant) {
    return pickTeenOrAdult(ctx, values.pregTeen, values.pregAdult);
  }
  if (ctx.isLactating) {
    return pickTeenOrAdult(ctx, values.lactTeen, values.lactAdult);
  }
  if (ctx.isFemale) return pickFemaleDemographic(ctx, values);
  return pickMaleDemographic(ctx, values);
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

const resolvePositiveOrFallback = (value: number, fallback: number): number =>
  Number.isFinite(value) && value > 0 ? value : fallback;

const resolveSafeExertionMin = (
  options: MicronutrientLoadOptions,
  avgDailyExertionMin: number,
): number => {
  if (typeof options.dailySweatMinutes === "number") {
    if (Number.isFinite(options.dailySweatMinutes)) {
      return Math.max(0, options.dailySweatMinutes);
    }
  }
  if (Number.isFinite(avgDailyExertionMin) && avgDailyExertionMin >= 0) {
    return avgDailyExertionMin;
  }
  return 0;
};

const resolvePhysiologyBasics = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  options: MicronutrientLoadOptions,
) => {
  const isFemale = profile.sex === "female";
  const age = Math.max(14, resolvePositiveOrFallback(profile.age, 28));
  const safeWeightKg = resolvePositiveOrFallback(profile.weightKg, 70);
  const safeExertionMin = resolveSafeExertionMin(options, avgDailyExertionMin);
  return { isFemale, age, isTeen: age >= 14 && age <= 18, safeWeightKg, safeExertionMin };
};

const isAllowedPlantProteinSource = (source: string): boolean =>
  source === "legumes" || source === "tofu";

const isPlantProteinOnly = (profile: CorePhysiologyProfile): boolean => {
  const sources = profile.foodSources?.proteinSources;
  if (!Array.isArray(sources) || sources.length === 0) return false;
  return sources.every(isAllowedPlantProteinSource);
};

const isVeganProfile = (
  profile: CorePhysiologyProfile,
  options: MicronutrientLoadOptions,
): boolean => {
  if (options.veganOverride) return true;
  if (profile.foodSources?.dietaryPattern === "vegan") return true;
  return profile.currentEatingHabit === "vegan_plant";
};

const resolveDietaryFlags = (
  profile: CorePhysiologyProfile,
  options: MicronutrientLoadOptions,
) => {
  const isVegan = isVeganProfile(profile, options);
  const isPlantFocused =
    isVegan ||
    profile.foodSources?.dietaryPattern === "vegetarian" ||
    isPlantProteinOnly(profile);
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
