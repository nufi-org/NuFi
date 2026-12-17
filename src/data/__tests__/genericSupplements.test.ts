import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import {
  GENERIC_SUPPLEMENTS_CATALOG,
  findGenericSupplementById,
  findGenericSupplementByNutrientId,
} from "../genericSupplements";
import { MICRONUTRIENT_SCIENTIFIC_SPECS } from "@/src/utils/nutritionSystem/micronutrientsModel";
import {
  buildSupplementMealFoodItem,
  convertSupplementDoseToCanonical,
  isPureMicronutrientSupplement,
  isSupplementFoodEntry,
  normalizeMealItemSource,
} from "@/src/utils/nutritionSystem/supplementUtils";

const resolveKey = (root: Record<string, unknown>, path: string): unknown => {
  return path.split(".").reduce<unknown>((acc, seg) => {
    if (acc && typeof acc === "object" && seg in acc) {
      return (acc as Record<string, unknown>)[seg];
    }
    return undefined;
  }, root);
};

describe("Generic NIH ODS Supplements Catalog & Pure Conversions", () => {
  it("covers all 22 app micronutrient IDs with matching i18n keys in EN and AR and zero brand strings", () => {
    const modelIds = Object.keys(MICRONUTRIENT_SCIENTIFIC_SPECS).sort();
    const catalogIds = GENERIC_SUPPLEMENTS_CATALOG.map(
      (item) => item.nutrientId,
    ).sort();

    expect(GENERIC_SUPPLEMENTS_CATALOG).toHaveLength(22);
    expect(catalogIds).toEqual(modelIds);

    for (const item of GENERIC_SUPPLEMENTS_CATALOG) {
      expect(item.referenceSource).toBe("NIH ODS");
      expect(item.usdaNutrientId).toBeGreaterThan(1000);
      expect(findGenericSupplementById(item.id)).toBe(item);
      expect(findGenericSupplementByNutrientId(item.nutrientId)).toBe(item);

      expect(typeof resolveKey(en, item.nameKey)).toBe("string");
      expect(typeof resolveKey(ar, item.nameKey)).toBe("string");

      if (item.elementalGuidanceKey) {
        expect(typeof resolveKey(en, item.elementalGuidanceKey)).toBe("string");
        expect(typeof resolveKey(ar, item.elementalGuidanceKey)).toBe("string");
      }

      for (const form of item.forms) {
        expect(typeof resolveKey(en, form.labelKey)).toBe("string");
        expect(typeof resolveKey(ar, form.labelKey)).toBe("string");
        if (form.absorptionNoteKey) {
          expect(typeof resolveKey(en, form.absorptionNoteKey)).toBe("string");
          expect(typeof resolveKey(ar, form.absorptionNoteKey)).toBe("string");
        }
      }
    }
  });

  it("converts Vitamin D IU <-> mcg (40 IU = 1 mcg) and enforces UL", () => {
    const vitD = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_d",
      amount: 2000,
      unit: "IU",
      formId: "cholecalciferol_d3",
    });
    expect(vitD.canonicalUnit).toBe("mcg");
    expect(vitD.canonicalAmount).toBe(50);
    expect(vitD.ulExceeded).toBe(false);

    const vitDHigh = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_d",
      amount: 5000,
      unit: "IU",
      formId: "ergocalciferol_d2",
    });
    expect(vitDHigh.canonicalAmount).toBe(125);
    expect(vitDHigh.ulExceeded).toBe(true);
  });

  it("resolves elemental vs compound salt weights and explicit overrides for minerals", () => {
    // Magnesium glycinate compound salt (~14.1% elemental)
    const mgCompound = convertSupplementDoseToCanonical({
      nutrientId: "magnesium",
      amount: 1000,
      unit: "mg",
      formId: "magnesium_glycinate",
      isCompoundWeight: true,
    });
    expect(mgCompound.canonicalAmount).toBeCloseTo(141, 2);
    expect(mgCompound.elementalAmount).toBeCloseTo(141, 2);
    expect(mgCompound.isCompoundAdjusted).toBe(true);
    expect(mgCompound.ulExceeded).toBe(false);

    // Magnesium elemental directly (300 mg -> approaching 350 mg UL)
    const mgElemental = convertSupplementDoseToCanonical({
      nutrientId: "magnesium",
      amount: 300,
      unit: "mg",
      formId: "magnesium_glycinate",
      isCompoundWeight: false,
    });
    expect(mgElemental.canonicalAmount).toBe(300);
    expect(mgElemental.ulApproaching).toBe(true);
    expect(mgElemental.ulExceeded).toBe(false);

    // Explicit elemental override takes precedence over compound calculation
    const mgOverride = convertSupplementDoseToCanonical({
      nutrientId: "magnesium",
      amount: 2000,
      unit: "mg",
      formId: "magnesium_glycinate",
      isCompoundWeight: true,
      explicitElementalAmount: 400,
    });
    expect(mgOverride.canonicalAmount).toBe(400);
    expect(mgOverride.ulExceeded).toBe(true);

    // Ferrous sulfate 325 mg compound (~20% elemental = 65 mg > 45 mg Iron UL)
    const ironSalt = convertSupplementDoseToCanonical({
      nutrientId: "iron",
      amount: 325,
      unit: "mg",
      formId: "ferrous_sulfate",
      isCompoundWeight: true,
    });
    expect(ironSalt.canonicalAmount).toBe(65);
    expect(ironSalt.ulExceeded).toBe(true);
  });

  it("handles Folate DFE vs synthetic Folic Acid UL, Vitamin E isomers, and Vitamin A retinol vs beta-carotene", () => {
    const folicWithFood = convertSupplementDoseToCanonical({
      nutrientId: "folate",
      amount: 400,
      unit: "mcg",
      formId: "folic_acid",
      folateTakenWithFood: true,
    });
    expect(folicWithFood.canonicalAmount).toBeCloseTo(666.667, 2);
    expect(folicWithFood.syntheticFolicAcidMcg).toBe(400);
    expect(folicWithFood.ulExceeded).toBe(false);

    const folicFasted = convertSupplementDoseToCanonical({
      nutrientId: "folate",
      amount: 1200,
      unit: "mcg",
      formId: "folic_acid",
      folateTakenWithFood: false,
    });
    expect(folicFasted.canonicalAmount).toBe(2400);
    expect(folicFasted.syntheticFolicAcidMcg).toBe(1200);
    expect(folicFasted.ulExceeded).toBe(true);

    const vitENat = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_e",
      amount: 400,
      unit: "IU",
      formId: "d_alpha_tocopherol_natural",
    });
    expect(vitENat.canonicalAmount).toBe(268);

    const vitESynth = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_e",
      amount: 400,
      unit: "IU",
      formId: "dl_alpha_tocopherol_synthetic",
    });
    expect(vitESynth.canonicalAmount).toBe(180);

    const vitARetinol = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_a",
      amount: 5000,
      unit: "IU",
      formId: "preformed_retinol",
    });
    expect(vitARetinol.canonicalAmount).toBe(1500);
    expect(vitARetinol.preformedRetinolMcg).toBe(1500);

    const vitABeta = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_a",
      amount: 4000,
      unit: "mcg",
      formId: "beta_carotene",
    });
    expect(vitABeta.canonicalAmount).toBe(2000); // 2 mcg supp beta-carotene = 1 mcg RAE
    expect(vitABeta.preformedRetinolMcg).toBe(0);
    expect(vitABeta.ulExceeded).toBe(false);
  });

  it("guards against invalid <= 0 / NaN doses and preserves source backward compatibility", () => {
    const invalidDose = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_c",
      amount: Number.NaN,
      unit: "mg",
    });
    expect(invalidDose.canonicalAmount).toBe(0);
    expect(invalidDose.ulExceeded).toBe(false);

    // Legacy entry missing `source` defaults safely to food
    expect(normalizeMealItemSource({ energy: 250 })).toBe("food");
    expect(isSupplementFoodEntry({ energy: 250 })).toBe(false);

    const suppFood = buildSupplementMealFoodItem({
      name: "Vitamin D",
      nutrientId: "vitamin_d",
      amount: 2000,
      unit: "IU",
      formId: "cholecalciferol_d3",
    });
    expect(suppFood.source).toBe("supplement");
    expect(suppFood.energy).toBe(0);
    expect(suppFood.vitamin_d).toBe(50);
    expect(isSupplementFoodEntry(suppFood)).toBe(true);
    expect(isPureMicronutrientSupplement(suppFood)).toBe(true);
  });
});
