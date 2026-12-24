import type {
  MicronutrientCadence,
  MicronutrientUlScope,
} from "@/src/types/nutritionSystem";
import type { MicronutrientScientificSpec } from "../schemas/contracts";

export const SCIENTIFIC_SPECS_METADATA = {
  version: "IOM-DRI-NASEM-2019",
  updatedAt: "2026-12-24",
} as const;

const SOURCE_PREFIX = "nutritionSystem.micros.hub.sources.";

export const makeSpec = (
  id: string,
  ulScope: MicronutrientUlScope,
  cadence: MicronutrientCadence,
): MicronutrientScientificSpec => ({
  id,
  ulScope,
  cadence,
  foodSourcesKey: `${SOURCE_PREFIX}${id}`,
});

export const MICRONUTRIENT_SCIENTIFIC_SPECS: Record<
  string,
  MicronutrientScientificSpec
> = {
  sodium: makeSpec("sodium", "cdrr", "daily"),
  potassium: makeSpec("potassium", "none", "daily"),
  magnesium: makeSpec("magnesium", "supplement_or_fortified", "daily"),
  iron: makeSpec("iron", "total", "weekly_averaged"),
  zinc: makeSpec("zinc", "total", "weekly_averaged"),
  vitamin_b1: makeSpec("vitamin_b1", "none", "daily"),
  vitamin_b2: makeSpec("vitamin_b2", "none", "daily"),
  vitamin_b3: makeSpec("vitamin_b3", "supplement_or_fortified", "daily"),
  vitamin_b5: makeSpec("vitamin_b5", "none", "daily"),
  vitamin_b6: makeSpec("vitamin_b6", "total", "daily"),
  vitamin_b12: makeSpec("vitamin_b12", "none", "weekly_averaged"),
  vitamin_a: makeSpec("vitamin_a", "preformed_retinol", "weekly_averaged"),
  vitamin_d: makeSpec("vitamin_d", "total", "weekly_averaged"),
  vitamin_e: makeSpec("vitamin_e", "supplement_or_fortified", "weekly_averaged"),
  vitamin_k: makeSpec("vitamin_k", "none", "weekly_averaged"),
  vitamin_c: makeSpec("vitamin_c", "total", "daily"),
  folate: makeSpec("folate", "supplement_or_fortified", "weekly_averaged"),
  calcium: makeSpec("calcium", "total", "weekly_averaged"),
  phosphorus: makeSpec("phosphorus", "total", "weekly_averaged"),
  iodine: makeSpec("iodine", "total", "weekly_averaged"),
  selenium: makeSpec("selenium", "total", "weekly_averaged"),
  copper: makeSpec("copper", "total", "weekly_averaged"),
};
