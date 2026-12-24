import type {
  IntensityTable,
  SportIntensityTable,
} from "../schemas/contracts";
import type { WorkDemandInput } from "../../shiftReason";

export const SPORT_TABLES_METADATA = {
  version: "exertion-load-2026.1",
  updatedAt: "2026-12-24",
} as const;

export const makeIntensityTable = (
  light: number,
  moderate: number,
  heavy: number,
  veryHeavy: number,
): IntensityTable => ({
  light,
  moderate,
  heavy,
  very_heavy: veryHeavy,
});

export const SODIUM_SPORT_TABLE: SportIntensityTable = {
  endurance: makeIntensityTable(150, 350, 500, 650),
  explosive: makeIntensityTable(150, 300, 450, 600),
  resistance: makeIntensityTable(100, 200, 300, 400),
  mixed: makeIntensityTable(100, 250, 350, 500),
};

export const WORK_SODIUM_TABLE: Readonly<Partial<Record<WorkDemandInput, number>>> = {
  heavy_physical: 350,
  moderate_active: 200,
  light_movement: 100,
  standing: 50,
  light_standing: 50,
};

export const POTASSIUM_SPORT_TABLE: SportIntensityTable = {
  endurance: makeIntensityTable(100, 200, 300, 400),
  explosive: makeIntensityTable(100, 150, 250, 350),
  resistance: makeIntensityTable(50, 100, 200, 250),
  mixed: makeIntensityTable(75, 150, 200, 300),
};

export const WORK_POTASSIUM_TABLE: Readonly<Partial<Record<WorkDemandInput, number>>> = {
  heavy_physical: 150,
  moderate_active: 75,
};

export const MAGNESIUM_SPORT_TABLE: SportIntensityTable = {
  endurance: makeIntensityTable(1.04, 1.08, 1.12, 1.15),
  explosive: makeIntensityTable(1.04, 1.08, 1.12, 1.15),
  resistance: makeIntensityTable(1.03, 1.06, 1.1, 1.13),
  mixed: makeIntensityTable(1.03, 1.06, 1.1, 1.12),
};

export const WORK_MAG_FACTOR_TABLE: Readonly<Partial<Record<WorkDemandInput, number>>> = {
  heavy_physical: 1.05,
  moderate_active: 1.02,
};

export const IRON_SPORT_TABLE: SportIntensityTable = {
  endurance: makeIntensityTable(1.04, 1.08, 1.12, 1.15),
  explosive: makeIntensityTable(1.02, 1.02, 1.06, 1.08),
  mixed: makeIntensityTable(1.02, 1.02, 1.04, 1.06),
};

export const ZINC_SPORT_TABLE: SportIntensityTable = {
  resistance: makeIntensityTable(1.03, 1.06, 1.1, 1.12),
  explosive: makeIntensityTable(1.03, 1.05, 1.09, 1.11),
  mixed: makeIntensityTable(1.02, 1.02, 1.06, 1.08),
};

export const B_COMPLEX_HIGH_SPORT = makeIntensityTable(1.04, 1.08, 1.12, 1.15);
export const B_COMPLEX_BASE_SPORT = makeIntensityTable(1.02, 1.04, 1.08, 1.1);
export const B6_RESISTANCE_SPORT = makeIntensityTable(1.02, 1.05, 1.08, 1.12);
export const B6_BASE_SPORT = makeIntensityTable(1.02, 1.04, 1.07, 1.1);
