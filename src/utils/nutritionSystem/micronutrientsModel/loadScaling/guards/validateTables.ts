import type {
  AgeBandBoundary,
  AgeBandTuple,
  DemographicValues,
  MicronutrientScientificSpec,
  SportIntensityTable,
} from "../schemas/contracts";
import {
  AGE_BAND_BOUNDARIES,
  IRON_BASE_DEMOGRAPHIC,
  IRON_EAR_DEMOGRAPHIC,
  MAGNESIUM_BASE_BANDS,
  MAGNESIUM_EAR_BANDS,
  POTASSIUM_BASE_DEMOGRAPHIC,
  VITAMIN_A_BASE_DEMOGRAPHIC,
  VITAMIN_A_EAR_DEMOGRAPHIC,
  VITAMIN_C_BASE_DEMOGRAPHIC,
  VITAMIN_C_EAR_DEMOGRAPHIC,
  ZINC_BASE_DEMOGRAPHIC,
  ZINC_EAR_DEMOGRAPHIC,
} from "../data/demographicTables";
import { MICRONUTRIENT_SCIENTIFIC_SPECS } from "../data/scientificSpecs";
import {
  IRON_SPORT_TABLE,
  MAGNESIUM_SPORT_TABLE,
  POTASSIUM_SPORT_TABLE,
  SODIUM_SPORT_TABLE,
  ZINC_SPORT_TABLE,
} from "../data/sportTables";

const assertFiniteRange = (
  value: number,
  minInclusive: number,
  label: string,
): void => {
  if (!Number.isFinite(value) || value < minInclusive) {
    throw new Error(`Invalid numeric coefficient at ${label}: ${String(value)}`);
  }
};

const assertValidSpecIdentity = ({
  key,
  spec,
}: {
  key: string;
  spec: MicronutrientScientificSpec;
}): void => {
  if (!key) throw new Error(`Mismatched scientific spec key/id: ${key}`);
  if (!spec.id) throw new Error(`Mismatched scientific spec key/id: ${key}`);
  if (spec.id !== key) {
    throw new Error(`Mismatched scientific spec key/id: ${key}`);
  }
};

const registerUniqueIdentifier = ({
  seenIds,
  id,
  errorLabel,
}: {
  seenIds: Set<string>;
  id: string;
  errorLabel: string;
}): void => {
  if (seenIds.has(id)) throw new Error(`${errorLabel}: ${id}`);
  seenIds.add(id);
};

export const validateSpecRegistry = (
  specs: Readonly<Record<string, MicronutrientScientificSpec>>,
): void => {
  const seenIds = new Set<string>();
  for (const [key, spec] of Object.entries(specs)) {
    assertValidSpecIdentity({ key, spec });
    registerUniqueIdentifier({
      seenIds,
      id: spec.id,
      errorLabel: "Duplicate scientific spec id",
    });
  }
};

export const validateSportTable = (
  tableName: string,
  table: SportIntensityTable,
  minInclusive = 0,
): void => {
  for (const [sport, row] of Object.entries(table)) {
    if (!row) continue;
    for (const [tier, value] of Object.entries(row)) {
      assertFiniteRange(value, minInclusive, `${tableName}.${sport}.${tier}`);
    }
  }
};

export const validateDemographicValues = (
  tableName: string,
  values: DemographicValues,
): void => {
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) {
      assertFiniteRange(value, 0, `${tableName}.${key}`);
    }
  }
};

export const validateAgeBandTuple = (
  tableName: string,
  tuple: AgeBandTuple,
): void => {
  for (const [group, arr] of Object.entries(tuple) as readonly [
    string,
    readonly [number, number, number],
  ][]) {
    if (arr.length !== 3) {
      throw new Error(`AgeBandTuple ${tableName}.${group} must contain 3 values`);
    }
    arr.forEach((value: number, idx: number) =>
      assertFiniteRange(value, 0, `${tableName}.${group}[${idx}]`),
    );
  }
};

const assertAgeBandRange = ({ band }: { band: AgeBandBoundary }): void => {
  if (band.maxAge !== null && band.maxAge < band.minAge) {
    throw new Error(`Inverted age band range: ${band.id}`);
  }
};

const assertAgeBandOrdering = ({
  previous,
  band,
}: {
  previous: AgeBandBoundary | undefined;
  band: AgeBandBoundary;
}): void => {
  if (!previous) return;
  const prevMax = previous.maxAge;
  if (prevMax === null || band.minAge <= prevMax) {
    throw new Error(`Out-of-order or overlapping age band: ${band.id}`);
  }
};

export const validateAgeBandBoundaries = (
  boundaries: readonly AgeBandBoundary[],
): void => {
  const seenIds = new Set<string>();
  for (let i = 0; i < boundaries.length; i++) {
    const band = boundaries[i];
    registerUniqueIdentifier({
      seenIds,
      id: band.id,
      errorLabel: "Duplicate age band id",
    });
    assertFiniteRange(band.minAge, 0, `ageBand.${band.id}.minAge`);
    assertAgeBandRange({ band });
    assertAgeBandOrdering({ previous: boundaries[i - 1], band });
  }
};

export const validateAllLoadScalingTables = (): void => {
  validateSpecRegistry(MICRONUTRIENT_SCIENTIFIC_SPECS);
  validateAgeBandBoundaries(AGE_BAND_BOUNDARIES);

  validateSportTable("SODIUM_SPORT_TABLE", SODIUM_SPORT_TABLE, 0);
  validateSportTable("POTASSIUM_SPORT_TABLE", POTASSIUM_SPORT_TABLE, 0);
  validateSportTable("MAGNESIUM_SPORT_TABLE", MAGNESIUM_SPORT_TABLE, 1);
  validateSportTable("IRON_SPORT_TABLE", IRON_SPORT_TABLE, 1);
  validateSportTable("ZINC_SPORT_TABLE", ZINC_SPORT_TABLE, 1);

  validateDemographicValues("POTASSIUM_BASE_DEMOGRAPHIC", POTASSIUM_BASE_DEMOGRAPHIC);
  validateDemographicValues("IRON_BASE_DEMOGRAPHIC", IRON_BASE_DEMOGRAPHIC);
  validateDemographicValues("IRON_EAR_DEMOGRAPHIC", IRON_EAR_DEMOGRAPHIC);
  validateDemographicValues("ZINC_BASE_DEMOGRAPHIC", ZINC_BASE_DEMOGRAPHIC);
  validateDemographicValues("ZINC_EAR_DEMOGRAPHIC", ZINC_EAR_DEMOGRAPHIC);
  validateDemographicValues("VITAMIN_A_BASE_DEMOGRAPHIC", VITAMIN_A_BASE_DEMOGRAPHIC);
  validateDemographicValues("VITAMIN_A_EAR_DEMOGRAPHIC", VITAMIN_A_EAR_DEMOGRAPHIC);
  validateDemographicValues("VITAMIN_C_BASE_DEMOGRAPHIC", VITAMIN_C_BASE_DEMOGRAPHIC);
  validateDemographicValues("VITAMIN_C_EAR_DEMOGRAPHIC", VITAMIN_C_EAR_DEMOGRAPHIC);

  validateAgeBandTuple("MAGNESIUM_BASE_BANDS", MAGNESIUM_BASE_BANDS);
  validateAgeBandTuple("MAGNESIUM_EAR_BANDS", MAGNESIUM_EAR_BANDS);
};

// Run invariant verification once at module initialization.
validateAllLoadScalingTables();
