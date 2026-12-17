import type {
  MicronutrientKind,
  MicronutrientUlScope,
} from "@/src/types/nutritionSystem";

export type SupplementUnit = "mg" | "mcg" | "IU";
export type CanonicalSupplementUnit = "mg" | "mcg";

export type SupplementConversionVariant =
  | "standard"
  | "vit_d"
  | "vit_a_retinol"
  | "vit_a_beta_carotene"
  | "folic_acid_with_food"
  | "folate_natural"
  | "vit_e_natural"
  | "vit_e_synthetic";

export interface GenericSupplementForm {
  id: string;
  labelKey: string;
  /** Exact elemental fraction when weight is entered as compound salt (NIH ODS / USP molecular ratio) */
  compoundElementalRatio?: number;
  conversionVariant?: SupplementConversionVariant;
  isPreformedRetinol?: boolean;
  isSyntheticSupplementUl?: boolean;
  absorptionNoteKey?: string;
}

export interface SupplementDosePreset {
  amount: number;
  unit: SupplementUnit;
}

export interface GenericSupplementCatalogItem {
  id: string;
  nutrientId: string;
  usdaNutrientId: number;
  kind: MicronutrientKind;
  nameKey: string;
  canonicalUnit: CanonicalSupplementUnit;
  supportedUnits: SupplementUnit[];
  defaultUnit: SupplementUnit;
  forms: GenericSupplementForm[];
  defaultFormId: string;
  dosePresets: SupplementDosePreset[];
  supplementUl: {
    amount: number | null;
    unit: CanonicalSupplementUnit;
    scope: MicronutrientUlScope;
  };
  supportsElementalCompound: boolean;
  elementalGuidanceKey?: string;
  referenceSource: "NIH ODS";
}

/**
 * Generic, non-commercial vitamin & mineral supplement catalog grounded strictly in
 * official NIH Office of Dietary Supplements (ods.od.nih.gov) Fact Sheets & DRIs.
 * Reuses the application's exact 22 micronutrient IDs and USDA nutrient IDs.
 */
export const GENERIC_SUPPLEMENTS_CATALOG: GenericSupplementCatalogItem[] = [
  {
    id: "supp-vitamin-d",
    nutrientId: "vitamin_d",
    usdaNutrientId: 1114,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitD",
    canonicalUnit: "mcg",
    supportedUnits: ["IU", "mcg"],
    defaultUnit: "IU",
    defaultFormId: "cholecalciferol_d3",
    forms: [
      {
        id: "cholecalciferol_d3",
        labelKey: "supplements.forms.cholecalciferol_d3",
        conversionVariant: "vit_d",
        absorptionNoteKey: "supplements.notes.fatSolubleWithMeal",
      },
      {
        id: "ergocalciferol_d2",
        labelKey: "supplements.forms.ergocalciferol_d2",
        conversionVariant: "vit_d",
        absorptionNoteKey: "supplements.notes.fatSolubleWithMeal",
      },
    ],
    dosePresets: [
      { amount: 400, unit: "IU" },
      { amount: 1000, unit: "IU" },
      { amount: 2000, unit: "IU" },
      { amount: 4000, unit: "IU" },
    ],
    supplementUl: { amount: 100, unit: "mcg", scope: "total" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-magnesium",
    nutrientId: "magnesium",
    usdaNutrientId: 1090,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.magnesium",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "magnesium_glycinate",
    forms: [
      {
        id: "magnesium_glycinate",
        labelKey: "supplements.forms.magnesium_glycinate",
        compoundElementalRatio: 0.141,
        isSyntheticSupplementUl: true,
        absorptionNoteKey: "supplements.notes.magnesiumChelated",
      },
      {
        id: "magnesium_citrate",
        labelKey: "supplements.forms.magnesium_citrate",
        compoundElementalRatio: 0.162,
        isSyntheticSupplementUl: true,
        absorptionNoteKey: "supplements.notes.magnesiumCitrate",
      },
      {
        id: "magnesium_oxide",
        labelKey: "supplements.forms.magnesium_oxide",
        compoundElementalRatio: 0.603,
        isSyntheticSupplementUl: true,
        absorptionNoteKey: "supplements.notes.magnesiumOxide",
      },
      {
        id: "magnesium_chloride",
        labelKey: "supplements.forms.magnesium_chloride",
        compoundElementalRatio: 0.12,
        isSyntheticSupplementUl: true,
      },
      {
        id: "elemental_magnesium",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
        isSyntheticSupplementUl: true,
      },
    ],
    dosePresets: [
      { amount: 100, unit: "mg" },
      { amount: 200, unit: "mg" },
      { amount: 300, unit: "mg" },
      { amount: 350, unit: "mg" },
    ],
    supplementUl: { amount: 350, unit: "mg", scope: "supplement_or_fortified" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-iron",
    nutrientId: "iron",
    usdaNutrientId: 1089,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.iron",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "ferrous_sulfate",
    forms: [
      {
        id: "ferrous_sulfate",
        labelKey: "supplements.forms.ferrous_sulfate",
        compoundElementalRatio: 0.2,
        absorptionNoteKey: "supplements.notes.ironSpacing",
      },
      {
        id: "ferrous_fumarate",
        labelKey: "supplements.forms.ferrous_fumarate",
        compoundElementalRatio: 0.33,
        absorptionNoteKey: "supplements.notes.ironSpacing",
      },
      {
        id: "ferrous_gluconate",
        labelKey: "supplements.forms.ferrous_gluconate",
        compoundElementalRatio: 0.12,
        absorptionNoteKey: "supplements.notes.ironSpacing",
      },
      {
        id: "elemental_iron",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
        absorptionNoteKey: "supplements.notes.ironSpacing",
      },
    ],
    dosePresets: [
      { amount: 18, unit: "mg" },
      { amount: 27, unit: "mg" },
      { amount: 45, unit: "mg" },
      { amount: 65, unit: "mg" },
    ],
    supplementUl: { amount: 45, unit: "mg", scope: "total" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-calcium",
    nutrientId: "calcium",
    usdaNutrientId: 1087,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.calcium",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "calcium_citrate",
    forms: [
      {
        id: "calcium_citrate",
        labelKey: "supplements.forms.calcium_citrate",
        compoundElementalRatio: 0.21,
        absorptionNoteKey: "supplements.notes.calciumCitrateAnytime",
      },
      {
        id: "calcium_carbonate",
        labelKey: "supplements.forms.calcium_carbonate",
        compoundElementalRatio: 0.4,
        absorptionNoteKey: "supplements.notes.calciumCarbonateWithFood",
      },
      {
        id: "elemental_calcium",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
        absorptionNoteKey: "supplements.notes.calciumCitrateAnytime",
      },
    ],
    dosePresets: [
      { amount: 250, unit: "mg" },
      { amount: 500, unit: "mg" },
      { amount: 600, unit: "mg" },
    ],
    supplementUl: { amount: 2500, unit: "mg", scope: "total" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-zinc",
    nutrientId: "zinc",
    usdaNutrientId: 1095,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.zinc",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "zinc_gluconate",
    forms: [
      {
        id: "zinc_gluconate",
        labelKey: "supplements.forms.zinc_gluconate",
        compoundElementalRatio: 0.143,
        absorptionNoteKey: "supplements.notes.zincWithFood",
      },
      {
        id: "zinc_citrate",
        labelKey: "supplements.forms.zinc_citrate",
        compoundElementalRatio: 0.31,
        absorptionNoteKey: "supplements.notes.zincWithFood",
      },
      {
        id: "zinc_picolinate",
        labelKey: "supplements.forms.zinc_picolinate",
        compoundElementalRatio: 0.21,
        absorptionNoteKey: "supplements.notes.zincWithFood",
      },
      {
        id: "elemental_zinc",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
        absorptionNoteKey: "supplements.notes.zincWithFood",
      },
    ],
    dosePresets: [
      { amount: 11, unit: "mg" },
      { amount: 15, unit: "mg" },
      { amount: 25, unit: "mg" },
      { amount: 30, unit: "mg" },
    ],
    supplementUl: { amount: 40, unit: "mg", scope: "total" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-folate",
    nutrientId: "folate",
    usdaNutrientId: 1190,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.folate",
    canonicalUnit: "mcg",
    supportedUnits: ["mcg"],
    defaultUnit: "mcg",
    defaultFormId: "folic_acid",
    forms: [
      {
        id: "folic_acid",
        labelKey: "supplements.forms.folic_acid",
        conversionVariant: "folic_acid_with_food",
        isSyntheticSupplementUl: true,
        absorptionNoteKey: "supplements.notes.folicAcidDfe",
      },
      {
        id: "l_methylfolate",
        labelKey: "supplements.forms.l_methylfolate",
        conversionVariant: "folate_natural",
        isSyntheticSupplementUl: false,
      },
    ],
    dosePresets: [
      { amount: 400, unit: "mcg" },
      { amount: 600, unit: "mcg" },
      { amount: 800, unit: "mcg" },
    ],
    supplementUl: { amount: 1000, unit: "mcg", scope: "supplement_or_fortified" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-b12",
    nutrientId: "vitamin_b12",
    usdaNutrientId: 1178,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.b12",
    canonicalUnit: "mcg",
    supportedUnits: ["mcg"],
    defaultUnit: "mcg",
    defaultFormId: "cyanocobalamin",
    forms: [
      {
        id: "cyanocobalamin",
        labelKey: "supplements.forms.cyanocobalamin",
      },
      {
        id: "methylcobalamin",
        labelKey: "supplements.forms.methylcobalamin",
      },
    ],
    dosePresets: [
      { amount: 2.4, unit: "mcg" },
      { amount: 100, unit: "mcg" },
      { amount: 500, unit: "mcg" },
      { amount: 1000, unit: "mcg" },
    ],
    supplementUl: { amount: null, unit: "mcg", scope: "none" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-c",
    nutrientId: "vitamin_c",
    usdaNutrientId: 1162,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitC",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "ascorbic_acid",
    forms: [
      {
        id: "ascorbic_acid",
        labelKey: "supplements.forms.ascorbic_acid",
      },
      {
        id: "buffered_ascorbate",
        labelKey: "supplements.forms.buffered_ascorbate",
      },
    ],
    dosePresets: [
      { amount: 100, unit: "mg" },
      { amount: 250, unit: "mg" },
      { amount: 500, unit: "mg" },
      { amount: 1000, unit: "mg" },
    ],
    supplementUl: { amount: 2000, unit: "mg", scope: "total" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-a",
    nutrientId: "vitamin_a",
    usdaNutrientId: 1106,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitA",
    canonicalUnit: "mcg",
    supportedUnits: ["IU", "mcg"],
    defaultUnit: "mcg",
    defaultFormId: "preformed_retinol",
    forms: [
      {
        id: "preformed_retinol",
        labelKey: "supplements.forms.preformed_retinol",
        conversionVariant: "vit_a_retinol",
        isPreformedRetinol: true,
        absorptionNoteKey: "supplements.notes.vitARetinolUl",
      },
      {
        id: "beta_carotene",
        labelKey: "supplements.forms.beta_carotene",
        conversionVariant: "vit_a_beta_carotene",
        isPreformedRetinol: false,
        absorptionNoteKey: "supplements.notes.vitABetaCarotene",
      },
    ],
    dosePresets: [
      { amount: 900, unit: "mcg" },
      { amount: 3000, unit: "IU" },
      { amount: 5000, unit: "IU" },
    ],
    supplementUl: { amount: 3000, unit: "mcg", scope: "preformed_retinol" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-e",
    nutrientId: "vitamin_e",
    usdaNutrientId: 1109,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitE",
    canonicalUnit: "mg",
    supportedUnits: ["mg", "IU"],
    defaultUnit: "mg",
    defaultFormId: "d_alpha_tocopherol_natural",
    forms: [
      {
        id: "d_alpha_tocopherol_natural",
        labelKey: "supplements.forms.d_alpha_tocopherol_natural",
        conversionVariant: "vit_e_natural",
        isSyntheticSupplementUl: true,
        absorptionNoteKey: "supplements.notes.fatSolubleWithMeal",
      },
      {
        id: "dl_alpha_tocopherol_synthetic",
        labelKey: "supplements.forms.dl_alpha_tocopherol_synthetic",
        conversionVariant: "vit_e_synthetic",
        isSyntheticSupplementUl: true,
        absorptionNoteKey: "supplements.notes.fatSolubleWithMeal",
      },
    ],
    dosePresets: [
      { amount: 15, unit: "mg" },
      { amount: 100, unit: "IU" },
      { amount: 400, unit: "IU" },
    ],
    supplementUl: { amount: 1000, unit: "mg", scope: "supplement_or_fortified" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-k",
    nutrientId: "vitamin_k",
    usdaNutrientId: 1185,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.vitK",
    canonicalUnit: "mcg",
    supportedUnits: ["mcg"],
    defaultUnit: "mcg",
    defaultFormId: "phylloquinone_k1",
    forms: [
      {
        id: "phylloquinone_k1",
        labelKey: "supplements.forms.phylloquinone_k1",
        absorptionNoteKey: "supplements.notes.fatSolubleWithMeal",
      },
      {
        id: "menaquinone_k2",
        labelKey: "supplements.forms.menaquinone_k2",
        absorptionNoteKey: "supplements.notes.fatSolubleWithMeal",
      },
    ],
    dosePresets: [
      { amount: 90, unit: "mcg" },
      { amount: 120, unit: "mcg" },
    ],
    supplementUl: { amount: null, unit: "mcg", scope: "none" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-b1",
    nutrientId: "vitamin_b1",
    usdaNutrientId: 1165,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.b1",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "thiamin_hcl",
    forms: [{ id: "thiamin_hcl", labelKey: "supplements.forms.thiamin_hcl" }],
    dosePresets: [
      { amount: 1.2, unit: "mg" },
      { amount: 50, unit: "mg" },
      { amount: 100, unit: "mg" },
    ],
    supplementUl: { amount: null, unit: "mg", scope: "none" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-b2",
    nutrientId: "vitamin_b2",
    usdaNutrientId: 1166,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.b2",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "riboflavin",
    forms: [{ id: "riboflavin", labelKey: "supplements.forms.riboflavin" }],
    dosePresets: [
      { amount: 1.3, unit: "mg" },
      { amount: 25, unit: "mg" },
      { amount: 100, unit: "mg" },
    ],
    supplementUl: { amount: null, unit: "mg", scope: "none" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-b3",
    nutrientId: "vitamin_b3",
    usdaNutrientId: 1167,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.b3",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "niacinamide",
    forms: [
      {
        id: "niacinamide",
        labelKey: "supplements.forms.niacinamide",
        isSyntheticSupplementUl: true,
      },
      {
        id: "nicotinic_acid",
        labelKey: "supplements.forms.nicotinic_acid",
        isSyntheticSupplementUl: true,
      },
    ],
    dosePresets: [
      { amount: 16, unit: "mg" },
      { amount: 25, unit: "mg" },
      { amount: 35, unit: "mg" },
    ],
    supplementUl: { amount: 35, unit: "mg", scope: "supplement_or_fortified" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-b5",
    nutrientId: "vitamin_b5",
    usdaNutrientId: 1170,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.b5",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "calcium_pantothenate",
    forms: [
      {
        id: "calcium_pantothenate",
        labelKey: "supplements.forms.calcium_pantothenate",
      },
    ],
    dosePresets: [
      { amount: 5, unit: "mg" },
      { amount: 50, unit: "mg" },
    ],
    supplementUl: { amount: null, unit: "mg", scope: "none" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-vitamin-b6",
    nutrientId: "vitamin_b6",
    usdaNutrientId: 1175,
    kind: "vitamin",
    nameKey: "nutritionSystem.micros.items.b6",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "pyridoxine_hcl",
    forms: [
      {
        id: "pyridoxine_hcl",
        labelKey: "supplements.forms.pyridoxine_hcl",
      },
      {
        id: "pyridoxal_5_phosphate",
        labelKey: "supplements.forms.pyridoxal_5_phosphate",
      },
    ],
    dosePresets: [
      { amount: 2, unit: "mg" },
      { amount: 10, unit: "mg" },
      { amount: 25, unit: "mg" },
    ],
    supplementUl: { amount: 100, unit: "mg", scope: "total" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-potassium",
    nutrientId: "potassium",
    usdaNutrientId: 1092,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.potassium",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "potassium_citrate",
    forms: [
      {
        id: "potassium_citrate",
        labelKey: "supplements.forms.potassium_citrate",
        compoundElementalRatio: 0.36,
      },
      {
        id: "potassium_chloride",
        labelKey: "supplements.forms.potassium_chloride",
        compoundElementalRatio: 0.524,
      },
      {
        id: "elemental_potassium",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
      },
    ],
    dosePresets: [
      { amount: 99, unit: "mg" },
      { amount: 200, unit: "mg" },
    ],
    supplementUl: { amount: null, unit: "mg", scope: "none" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-sodium",
    nutrientId: "sodium",
    usdaNutrientId: 1093,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.sodium",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "sodium_chloride",
    forms: [
      {
        id: "sodium_chloride",
        labelKey: "supplements.forms.sodium_chloride",
        compoundElementalRatio: 0.393,
      },
      {
        id: "sodium_citrate",
        labelKey: "supplements.forms.sodium_citrate",
        compoundElementalRatio: 0.267,
      },
      {
        id: "elemental_sodium",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
      },
    ],
    dosePresets: [
      { amount: 250, unit: "mg" },
      { amount: 500, unit: "mg" },
    ],
    supplementUl: { amount: 2300, unit: "mg", scope: "cdrr" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-phosphorus",
    nutrientId: "phosphorus",
    usdaNutrientId: 1091,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.phosphorus",
    canonicalUnit: "mg",
    supportedUnits: ["mg"],
    defaultUnit: "mg",
    defaultFormId: "elemental_phosphorus",
    forms: [
      {
        id: "elemental_phosphorus",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
      },
    ],
    dosePresets: [
      { amount: 100, unit: "mg" },
      { amount: 250, unit: "mg" },
    ],
    supplementUl: { amount: 4000, unit: "mg", scope: "total" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-iodine",
    nutrientId: "iodine",
    usdaNutrientId: 1100,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.iodine",
    canonicalUnit: "mcg",
    supportedUnits: ["mcg"],
    defaultUnit: "mcg",
    defaultFormId: "potassium_iodide",
    forms: [
      {
        id: "potassium_iodide",
        labelKey: "supplements.forms.potassium_iodide",
        compoundElementalRatio: 0.764,
      },
      {
        id: "elemental_iodine",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
      },
    ],
    dosePresets: [
      { amount: 150, unit: "mcg" },
      { amount: 225, unit: "mcg" },
    ],
    supplementUl: { amount: 1100, unit: "mcg", scope: "total" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-selenium",
    nutrientId: "selenium",
    usdaNutrientId: 1103,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.selenium",
    canonicalUnit: "mcg",
    supportedUnits: ["mcg"],
    defaultUnit: "mcg",
    defaultFormId: "selenomethionine",
    forms: [
      {
        id: "selenomethionine",
        labelKey: "supplements.forms.selenomethionine",
        compoundElementalRatio: 1,
      },
    ],
    dosePresets: [
      { amount: 55, unit: "mcg" },
      { amount: 100, unit: "mcg" },
      { amount: 200, unit: "mcg" },
    ],
    supplementUl: { amount: 400, unit: "mcg", scope: "total" },
    supportsElementalCompound: false,
    referenceSource: "NIH ODS",
  },
  {
    id: "supp-copper",
    nutrientId: "copper",
    usdaNutrientId: 1098,
    kind: "mineral",
    nameKey: "nutritionSystem.micros.items.copper",
    canonicalUnit: "mcg",
    supportedUnits: ["mcg", "mg"],
    defaultUnit: "mcg",
    defaultFormId: "copper_gluconate",
    forms: [
      {
        id: "copper_gluconate",
        labelKey: "supplements.forms.copper_gluconate",
        compoundElementalRatio: 0.14,
      },
      {
        id: "copper_bisglycinate",
        labelKey: "supplements.forms.copper_bisglycinate",
        compoundElementalRatio: 0.25,
      },
      {
        id: "elemental_copper",
        labelKey: "supplements.forms.elemental_mineral",
        compoundElementalRatio: 1,
      },
    ],
    dosePresets: [
      { amount: 900, unit: "mcg" },
      { amount: 2, unit: "mg" },
    ],
    supplementUl: { amount: 10000, unit: "mcg", scope: "total" },
    supportsElementalCompound: true,
    elementalGuidanceKey: "supplements.notes.elementalMineralLabel",
    referenceSource: "NIH ODS",
  },
];

export const findGenericSupplementById = (
  id: string,
): GenericSupplementCatalogItem | undefined =>
  GENERIC_SUPPLEMENTS_CATALOG.find((item) => item.id === id);

export const findGenericSupplementByNutrientId = (
  nutrientId: string,
): GenericSupplementCatalogItem | undefined =>
  GENERIC_SUPPLEMENTS_CATALOG.find((item) => item.nutrientId === nutrientId);
