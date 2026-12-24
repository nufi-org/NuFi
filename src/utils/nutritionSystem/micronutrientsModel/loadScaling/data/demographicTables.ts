import type {
  AgeBandBoundary,
  AgeBandTuple,
  DemographicValues,
} from "../schemas/contracts";

export const AGE_BAND_BOUNDARIES: readonly AgeBandBoundary[] = [
  { id: "teen", minAge: 14, maxAge: 18 },
  { id: "young_adult", minAge: 19, maxAge: 30 },
  { id: "adult_31_50", minAge: 31, maxAge: 50 },
  { id: "adult_51_70", minAge: 51, maxAge: 70 },
  { id: "older_71_plus", minAge: 71, maxAge: null },
];

export const POTASSIUM_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 2600,
  pregAdult: 2900,
  lactTeen: 2500,
  lactAdult: 2800,
  femaleTeen: 2300,
  femaleAdult: 2600,
  maleTeen: 3000,
  maleAdult: 3400,
};

export const MAGNESIUM_BASE_BANDS: AgeBandTuple = {
  preg: [400, 350, 360],
  lact: [360, 310, 320],
  female: [360, 310, 320],
  male: [410, 400, 420],
};

export const MAGNESIUM_EAR_BANDS: AgeBandTuple = {
  preg: [335, 290, 300],
  lact: [300, 255, 265],
  female: [300, 255, 265],
  male: [340, 330, 350],
};

export const IRON_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 27,
  pregAdult: 27,
  lactTeen: 10,
  lactAdult: 9,
  femaleTeen: 15,
  femaleAdult: 18,
  femaleAdult51Plus: 8,
  maleTeen: 11,
  maleAdult: 8,
};

export const IRON_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 22,
  pregAdult: 22,
  lactTeen: 7.0,
  lactAdult: 6.5,
  femaleTeen: 7.9,
  femaleAdult: 8.1,
  femaleAdult51Plus: 6.0,
  maleTeen: 7.7,
  maleAdult: 6.0,
};

export const ZINC_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 12,
  pregAdult: 11,
  lactTeen: 13,
  lactAdult: 12,
  femaleTeen: 9,
  femaleAdult: 8,
  maleTeen: 11,
  maleAdult: 11,
};

export const ZINC_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 10.5,
  pregAdult: 9.5,
  lactTeen: 10.9,
  lactAdult: 10.4,
  femaleTeen: 7.3,
  femaleAdult: 6.8,
  maleTeen: 8.5,
  maleAdult: 9.4,
};

export const B1_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 1.4,
  pregAdult: 1.4,
  lactTeen: 1.4,
  lactAdult: 1.4,
  femaleTeen: 1.0,
  femaleAdult: 1.1,
  maleTeen: 1.2,
  maleAdult: 1.2,
};

export const B1_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 1.2,
  pregAdult: 1.2,
  lactTeen: 1.2,
  lactAdult: 1.2,
  femaleTeen: 0.9,
  femaleAdult: 0.9,
  maleTeen: 1.0,
  maleAdult: 1.0,
};

export const B2_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 1.4,
  pregAdult: 1.4,
  lactTeen: 1.6,
  lactAdult: 1.6,
  femaleTeen: 1.0,
  femaleAdult: 1.1,
  maleTeen: 1.3,
  maleAdult: 1.3,
};

export const B2_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 1.2,
  pregAdult: 1.2,
  lactTeen: 1.3,
  lactAdult: 1.3,
  femaleTeen: 0.9,
  femaleAdult: 0.9,
  maleTeen: 1.1,
  maleAdult: 1.1,
};

export const B3_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 18,
  pregAdult: 18,
  lactTeen: 17,
  lactAdult: 17,
  femaleTeen: 14,
  femaleAdult: 14,
  maleTeen: 16,
  maleAdult: 16,
};

export const B3_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 14,
  pregAdult: 14,
  lactTeen: 13,
  lactAdult: 13,
  femaleTeen: 11,
  femaleAdult: 11,
  maleTeen: 12,
  maleAdult: 12,
};

export const B5_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 6,
  pregAdult: 6,
  lactTeen: 7,
  lactAdult: 7,
  femaleTeen: 5,
  femaleAdult: 5,
  maleTeen: 5,
  maleAdult: 5,
};

export const B6_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 1.9,
  pregAdult: 1.9,
  lactTeen: 2.0,
  lactAdult: 2.0,
  femaleTeen: 1.2,
  femaleAdult: 1.3,
  femaleAdult51Plus: 1.5,
  maleTeen: 1.3,
  maleAdult: 1.3,
  maleAdult51Plus: 1.7,
};

export const B6_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 1.6,
  pregAdult: 1.6,
  lactTeen: 1.7,
  lactAdult: 1.7,
  femaleTeen: 1.0,
  femaleAdult: 1.1,
  femaleAdult51Plus: 1.3,
  maleTeen: 1.1,
  maleAdult: 1.1,
  maleAdult51Plus: 1.4,
};

export const B12_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 2.6,
  pregAdult: 2.6,
  lactTeen: 2.8,
  lactAdult: 2.8,
  femaleTeen: 2.4,
  femaleAdult: 2.4,
  maleTeen: 2.4,
  maleAdult: 2.4,
};

export const B12_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 2.2,
  pregAdult: 2.2,
  lactTeen: 2.4,
  lactAdult: 2.4,
  femaleTeen: 2.0,
  femaleAdult: 2.0,
  maleTeen: 2.0,
  maleAdult: 2.0,
};

export const VITAMIN_A_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 750,
  pregAdult: 770,
  lactTeen: 1200,
  lactAdult: 1300,
  femaleTeen: 700,
  femaleAdult: 700,
  maleTeen: 900,
  maleAdult: 900,
};

export const VITAMIN_A_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 530,
  pregAdult: 550,
  lactTeen: 885,
  lactAdult: 900,
  femaleTeen: 485,
  femaleAdult: 500,
  maleTeen: 630,
  maleAdult: 625,
};

export const VITAMIN_C_BASE_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 80,
  pregAdult: 85,
  lactTeen: 115,
  lactAdult: 120,
  femaleTeen: 65,
  femaleAdult: 75,
  maleTeen: 75,
  maleAdult: 90,
};

export const VITAMIN_C_EAR_DEMOGRAPHIC: DemographicValues = {
  pregTeen: 66,
  pregAdult: 70,
  lactTeen: 96,
  lactAdult: 100,
  femaleTeen: 56,
  femaleAdult: 60,
  maleTeen: 63,
  maleAdult: 75,
};
