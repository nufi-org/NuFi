import type {
  MicronutrientCadence,
  MicronutrientTarget,
  MicronutrientUlScope,
} from "@/src/types/nutritionSystem";
import { pickDemographic, roundTo } from "../context/resolveLoadContext";
import {
  VITAMIN_A_BASE_DEMOGRAPHIC,
  VITAMIN_A_EAR_DEMOGRAPHIC,
  VITAMIN_C_BASE_DEMOGRAPHIC,
  VITAMIN_C_EAR_DEMOGRAPHIC,
} from "./demographicTables";
import type {
  BComplexComputation,
  ElectrolytesComputation,
  IronAndZincComputation,
  ResolvedLoadContext,
} from "../schemas/contracts";

export type BaseTargetSpec = Omit<
  MicronutrientTarget,
  | "targetShiftReasonKey"
  | "targetShiftParams"
  | "isShiftedFromBaseline"
  | "shiftDelta"
  | "shiftPercent"
>;

export const STABLE_NOTICE = "nutritionSystem.micros.notes.nonExertionalStable";

export interface PrimaryComputationBundle {
  readonly ctx: ResolvedLoadContext;
  readonly electrolytes: ElectrolytesComputation;
  readonly trace: IronAndZincComputation;
  readonly bComplex: BComplexComputation;
}

export interface PrimaryTargetDescriptor {
  readonly nonExertional?: boolean;
  readonly build: (bundle: PrimaryComputationBundle) => BaseTargetSpec;
}

export const PRIMARY_TARGET_DESCRIPTORS: readonly PrimaryTargetDescriptor[] = [
  {
    build: ({ electrolytes }) => ({
      id: "sodium",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.sodium",
      unit: "mg",
      driType: "AI",
      baseDri: electrolytes.sodiumBase,
      adjustedTarget: electrolytes.sodiumTarget,
      ul: 2300,
      ear: null,
      ulScope: "cdrr",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.sodiumSweat",
    }),
  },
  {
    build: ({ electrolytes }) => ({
      id: "potassium",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.potassium",
      unit: "mg",
      driType: "AI",
      baseDri: electrolytes.potassiumBase,
      adjustedTarget: electrolytes.potassiumTarget,
      ul: null,
      ear: null,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.potassiumBalance",
    }),
  },
  {
    build: ({ electrolytes }) => ({
      id: "magnesium",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.magnesium",
      unit: "mg",
      driType: "RDA",
      baseDri: electrolytes.magnesiumBase,
      adjustedTarget: electrolytes.magnesiumTarget,
      ul: 350,
      ear: electrolytes.magnesiumEar,
      ulScope: "supplement_or_fortified",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.magnesiumWater",
    }),
  },
  {
    build: ({ trace }) => ({
      id: "iron",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.iron",
      unit: "mg",
      driType: "RDA",
      baseDri: trace.ironBase,
      adjustedTarget: trace.ironTarget,
      ul: trace.ironUl,
      ear: trace.ironEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.ironOxygen",
      bioavailabilityNoteKey: "nutritionSystem.micros.notes.ironVitaminC",
    }),
  },
  {
    build: ({ ctx, trace }) => ({
      id: "zinc",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.zinc",
      unit: "mg",
      driType: "RDA",
      baseDri: trace.zincBase,
      adjustedTarget: trace.zincTarget,
      ul: trace.zincUl,
      ear: trace.zincEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.zincRecovery",
      bioavailabilityNoteKey: ctx.isPlantFocused
        ? "nutritionSystem.micros.notes.zincPhytate"
        : undefined,
    }),
  },
  {
    build: ({ bComplex }) => ({
      id: "vitamin_b1",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b1",
      unit: "mg",
      driType: "RDA",
      baseDri: bComplex.b1Base,
      adjustedTarget: roundTo(bComplex.b1Base * bComplex.bExertionMult, 2),
      ul: null,
      ear: bComplex.b1Ear,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
    }),
  },
  {
    build: ({ bComplex }) => ({
      id: "vitamin_b2",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b2",
      unit: "mg",
      driType: "RDA",
      baseDri: bComplex.b2Base,
      adjustedTarget: roundTo(bComplex.b2Base * bComplex.bExertionMult, 2),
      ul: null,
      ear: bComplex.b2Ear,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
    }),
  },
  {
    build: ({ bComplex }) => ({
      id: "vitamin_b3",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b3",
      unit: "mg",
      driType: "RDA",
      baseDri: bComplex.b3Base,
      adjustedTarget: bComplex.b3Adjusted,
      ul: bComplex.b3Ul,
      ear: bComplex.b3Ear,
      ulScope: "supplement_or_fortified",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
    }),
  },
  {
    nonExertional: true,
    build: ({ bComplex }) => ({
      id: "vitamin_b5",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b5",
      unit: "mg",
      driType: "AI",
      baseDri: bComplex.b5Base,
      adjustedTarget: bComplex.b5Base,
      ul: null,
      ear: null,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
    }),
  },
  {
    build: ({ bComplex }) => ({
      id: "vitamin_b6",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b6",
      unit: "mg",
      driType: "RDA",
      baseDri: bComplex.b6Base,
      adjustedTarget: bComplex.b6Adjusted,
      ul: bComplex.b6Ul,
      ear: bComplex.b6Ear,
      ulScope: "total",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
    }),
  },
  {
    nonExertional: true,
    build: ({ ctx, bComplex }) => ({
      id: "vitamin_b12",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b12",
      unit: "mcg",
      driType: "RDA",
      baseDri: bComplex.b12Base,
      adjustedTarget: bComplex.b12Base,
      ul: null,
      ear: bComplex.b12Ear,
      ulScope: "none",
      cadence: "weekly_averaged",
      bioavailabilityNoteKey: ctx.isVegan
        ? "nutritionSystem.micros.notes.b12Vegan"
        : undefined,
    }),
  },
];

export interface SecondaryReferenceDescriptor {
  readonly id: string;
  readonly kind: "vitamin" | "mineral";
  readonly nameKey: string;
  readonly unit: "mg" | "mcg";
  readonly driType: "RDA" | "AI";
  readonly ulScope: MicronutrientUlScope;
  readonly cadence: MicronutrientCadence;
  readonly bioavailabilityNoteKey?: string;
  readonly resolve: (ctx: ResolvedLoadContext) => {
    baseDri: number;
    ear: number | null;
    ul: number | null;
    nonExertionalNoticeKey?: string;
  };
}

export const SECONDARY_REFERENCE_DESCRIPTORS: readonly SecondaryReferenceDescriptor[] = [
  {
    id: "vitamin_a",
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitA",
    unit: "mcg",
    driType: "RDA",
    ulScope: "preformed_retinol",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: pickDemographic(ctx, VITAMIN_A_BASE_DEMOGRAPHIC),
      ear: pickDemographic(ctx, VITAMIN_A_EAR_DEMOGRAPHIC),
      ul: ctx.isTeen ? 2800 : 3000,
    }),
  },
  {
    id: "vitamin_d",
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitD",
    unit: "mcg",
    driType: "RDA",
    ulScope: "total",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.age >= 71 ? 20 : 15,
      ear: 10,
      ul: 100,
      nonExertionalNoticeKey:
        ctx.profile.sunExposure === "minimal"
          ? "nutritionSystem.micros.notes.vitDSunLow"
          : STABLE_NOTICE,
    }),
  },
  {
    id: "vitamin_e",
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitE",
    unit: "mg",
    driType: "RDA",
    ulScope: "supplement_or_fortified",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isLactating ? 19 : 15,
      ear: ctx.isLactating ? 16 : 12,
      ul: ctx.isTeen ? 800 : 1000,
    }),
  },
  {
    id: "vitamin_k",
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitK",
    unit: "mcg",
    driType: "AI",
    ulScope: "none",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isTeen ? 75 : ctx.isFemale ? 90 : 120,
      ear: null,
      ul: null,
    }),
  },
  {
    id: "vitamin_c",
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitC",
    unit: "mg",
    driType: "RDA",
    ulScope: "total",
    cadence: "daily",
    bioavailabilityNoteKey: "nutritionSystem.micros.notes.ironVitaminC",
    resolve: (ctx) => ({
      baseDri: pickDemographic(ctx, VITAMIN_C_BASE_DEMOGRAPHIC),
      ear: pickDemographic(ctx, VITAMIN_C_EAR_DEMOGRAPHIC),
      ul: ctx.isTeen ? 1800 : 2000,
    }),
  },
  {
    id: "folate",
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.folate",
    unit: "mcg",
    driType: "RDA",
    ulScope: "supplement_or_fortified",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isPregnant ? 600 : ctx.isLactating ? 500 : 400,
      ear: ctx.isPregnant ? 520 : ctx.isLactating ? 450 : 320,
      ul: ctx.isTeen ? 800 : 1000,
    }),
  },
  {
    id: "calcium",
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.calcium",
    unit: "mg",
    driType: "RDA",
    ulScope: "total",
    cadence: "weekly_averaged",
    bioavailabilityNoteKey: "nutritionSystem.micros.notes.calciumIronTiming",
    resolve: (ctx) => {
      const higherCalcium = (ctx.age >= 51 && ctx.isFemale) || ctx.age >= 71;
      return {
        baseDri: ctx.isTeen ? 1300 : higherCalcium ? 1200 : 1000,
        ear: ctx.isTeen ? 1100 : higherCalcium ? 1000 : 800,
        ul: ctx.isTeen ? 3000 : ctx.age >= 51 ? 2000 : 2500,
      };
    },
  },
  {
    id: "phosphorus",
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.phosphorus",
    unit: "mg",
    driType: "RDA",
    ulScope: "total",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isTeen ? 1250 : 700,
      ear: ctx.isTeen ? 1055 : 580,
      ul: ctx.age >= 71 || ctx.isPregnant ? 3000 : 4000,
    }),
  },
  {
    id: "iodine",
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.iodine",
    unit: "mcg",
    driType: "RDA",
    ulScope: "total",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isPregnant ? 220 : ctx.isLactating ? 290 : 150,
      ear: ctx.isPregnant ? 160 : ctx.isLactating ? 209 : 95,
      ul: ctx.isTeen ? 900 : 1100,
    }),
  },
  {
    id: "selenium",
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.selenium",
    unit: "mcg",
    driType: "RDA",
    ulScope: "total",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isPregnant ? 60 : ctx.isLactating ? 70 : 55,
      ear: ctx.isPregnant ? 49 : ctx.isLactating ? 59 : 45,
      ul: 400,
    }),
  },
  {
    id: "copper",
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.copper",
    unit: "mcg",
    driType: "RDA",
    ulScope: "total",
    cadence: "weekly_averaged",
    resolve: (ctx) => ({
      baseDri: ctx.isPregnant ? 1000 : ctx.isLactating ? 1300 : ctx.isTeen ? 890 : 900,
      ear: ctx.isPregnant ? 800 : ctx.isLactating ? 1000 : ctx.isTeen ? 685 : 700,
      ul: ctx.isTeen ? 8000 : 10000,
    }),
  },
];
