import type {
  CorePhysiologyProfile,
  MicronutrientCadence,
  MicronutrientUlScope,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";
import type {
  SportMicronutrientProfile,
  TargetShiftReasonFlags,
  WorkDemandInput,
} from "../../shiftReason";

export interface MicronutrientLoadOptions {
  veganOverride?: boolean;
  sportProfile?: SportMicronutrientProfile;
  sportLabel?: string | null;
  workoutIntensity?: Tier2ExerciseIntensity | null;
  workIntensity?: WorkDemandInput | null;
  hasTrainingDay?: boolean;
  isRestDay?: boolean;
  menstrualPhaseActive?: boolean;
  dailySweatMinutes?: number;
  missingInputs?: {
    missingSportType?: boolean;
    missingExerciseIntensity?: boolean;
    missingWorkLevel?: boolean;
  };
}

export interface MicronutrientScientificSpec {
  id: string;
  ulScope: MicronutrientUlScope;
  cadence: MicronutrientCadence;
  foodSourcesKey: string;
}

export type IntensityTable = Readonly<Record<Tier2ExerciseIntensity, number>>;

export type SportIntensityTable = Readonly<
  Partial<Record<SportMicronutrientProfile, IntensityTable>>
>;

export interface DemographicValues {
  readonly pregTeen: number;
  readonly pregAdult: number;
  readonly lactTeen: number;
  readonly lactAdult: number;
  readonly femaleTeen: number;
  readonly femaleAdult: number;
  readonly femaleAdult51Plus?: number;
  readonly maleTeen: number;
  readonly maleAdult: number;
  readonly maleAdult51Plus?: number;
}

export interface AgeBandTuple {
  readonly preg: readonly [number, number, number];
  readonly lact: readonly [number, number, number];
  readonly female: readonly [number, number, number];
  readonly male: readonly [number, number, number];
}

export interface AgeBandBoundary {
  readonly id: "teen" | "young_adult" | "adult_31_50" | "adult_51_70" | "older_71_plus";
  readonly minAge: number;
  readonly maxAge: number | null;
}

export interface LoadProvenanceEntry {
  readonly rule: string;
  readonly detail: string;
}

export interface ResolvedLoadContext {
  readonly profile: CorePhysiologyProfile;
  readonly isFemale: boolean;
  readonly age: number;
  readonly isTeen: boolean;
  readonly safeWeightKg: number;
  readonly safeExertionMin: number;
  readonly isPregnant: boolean;
  readonly isLactating: boolean;
  readonly isVegan: boolean;
  readonly isPlantFocused: boolean;
  readonly hasTrainingDay: boolean;
  readonly isRestDay: boolean;
  readonly effectiveSport: SportMicronutrientProfile;
  readonly effectiveIntensity: Tier2ExerciseIntensity;
  readonly effectiveWork: WorkDemandInput;
  readonly moderateSweatLoad: boolean;
  readonly highSweatLoad: boolean;
  readonly veryHighSweatLoad: boolean;
  readonly menstrualPhaseActive: boolean;
  readonly reasonCtx: TargetShiftReasonFlags;
  readonly provenance: readonly LoadProvenanceEntry[];
}

export interface ElectrolytesComputation {
  readonly recommendedHydrationMl: number;
  readonly sweatWaterBufferMl: number;
  readonly sodiumBase: number;
  readonly sodiumTarget: number;
  readonly potassiumBase: number;
  readonly potassiumTarget: number;
  readonly magnesiumBase: number;
  readonly magnesiumEar: number;
  readonly magnesiumTarget: number;
}

export interface IronAndZincComputation {
  readonly ironBase: number;
  readonly ironEar: number;
  readonly ironUl: number;
  readonly ironUlCapped: boolean;
  readonly ironTarget: number;
  readonly plantIronMultiplier: number;
  readonly zincBase: number;
  readonly zincEar: number;
  readonly zincUl: number;
  readonly zincUlCapped: boolean;
  readonly zincTarget: number;
  readonly plantZincMultiplier: number;
}

export interface BComplexComputation {
  readonly b1Base: number;
  readonly b1Ear: number;
  readonly b2Base: number;
  readonly b2Ear: number;
  readonly b3Base: number;
  readonly b3Ear: number;
  readonly b3Ul: number;
  readonly b3Adjusted: number;
  readonly b5Base: number;
  readonly b6Base: number;
  readonly b6Ear: number;
  readonly b6Ul: number;
  readonly b6Adjusted: number;
  readonly b12Base: number;
  readonly b12Ear: number;
  readonly bExertionMult: number;
}
