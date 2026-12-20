import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { searchAllFoods } from "@/src/utils/usdaDatabase";
import {
  TAXONOMY_VERSION,
  detectBrandOwnerFromDescription,
  evaluateFoodRecordIntent,
  extractUpfAdditiveFlags,
  formatConciseDisplayName,
  invalidateVersionedCache,
  normalizeBrandedFoodRecord,
} from "@/src/utils/foodTaxonomy";
import {
  clearReferenceLookupCache,
  lookupFoodClassification,
  invalidateStaleReferenceLookupCache,
} from "@/src/utils/aiRecommendations/referenceLookup";

describe("Phase 1 Food Taxonomy, USDA Intent Gate, Branded Schema & Display Names", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  it("never auto-labels Foundation or SR Legacy reference records as NOVA 4", () => {
    const samples = [
      { id: 169655, src: "foundation", cat: 19, name: "Sugars, granulated", expectedNova: 2 },
      { id: 174678, src: "foundation", cat: 9, name: "Grapefruit juice, white, canned or bottled, unsweetened", expectedNova: 1 },
      { id: 2346414, src: "foundation", cat: 9, name: "Applesauce, unsweetened, with added vitamin C", expectedNova: 1 },
      { id: 1104913, src: "foundation", cat: 20, name: "Flour, pastry, unenriched, unbleached", expectedNova: 2 },
      { id: 1999630, src: "foundation", cat: 16, name: "Soy milk, unsweetened, plain, shelf stable", expectedNova: 1 },
      { id: 1999631, src: "foundation", cat: 14, name: "Almond milk, unsweetened, plain, shelf stable", expectedNova: 1 },
      { id: 2257046, src: "foundation", cat: 14, name: "Oat milk, unsweetened, plain, refrigerated", expectedNova: 1 },
      { id: 167771, src: "sr_legacy", cat: 9, name: "Apple juice, canned or bottled, unsweetened, with added ascorbic acid", expectedNova: 1 },
      { id: 168173, src: "sr_legacy", cat: 9, name: "Strawberries, frozen, unsweetened (Includes foods for USDA's Food Distribution Program)", expectedNova: 1 },
      { id: 170170, src: "sr_legacy", cat: 12, name: "Nuts, coconut meat, dried (desiccated), not sweetened", expectedNova: 1 },
      { id: 172012, src: "foundation", cat: 7, name: "Bologna, beef", expectedNova: null },
      { id: 333008, src: "foundation", cat: 18, name: "Cookies, oatmeal, soft, with raisins", expectedNova: null },
      { id: 168444, src: "sr_legacy", cat: 11, name: "Potatoes, french fried, steak fries, salt added in processing, frozen, as purchased", expectedNova: null },
    ] as const;

    for (const s of samples) {
      const intent = evaluateFoodRecordIntent({
        fdcId: s.id,
        dataType: s.src,
        foodCategoryId: s.cat,
        description: s.name,
      });
      expect(intent.novaGroup).not.toBe(4);
      expect(intent.novaGroup).toBe(s.expectedNova);
      expect(intent.taxonomyVersion).toBe(TAXONOMY_VERSION);

      const lookup = lookupFoodClassification({
        name: s.name,
        categoryId: s.cat,
        dataType: s.src,
        fdcId: s.id,
      });
      expect(lookup.novaGroup).not.toBe(4);
      if (s.expectedNova === null) {
        expect(lookup.recordGroundingStatus).toBe("needs_ingredient_check");
        expect(lookup.suppressVerifiedBadge).toBe(true);
      }
    }
  });

  it("checks FNDDS cottage cheese with gelatin dessert separately from plain cottage cheese", () => {
    const plain = lookupFoodClassification({
      name: "Cottage cheese, full fat, large or small curd",
      categoryId: 1,
      dataType: "foundation",
      fdcId: 2346384,
    });
    expect(plain.novaGroup).toBe(3);
    expect(plain.recordGroundingStatus).toBe("ambiguous");
    expect(plain.preparationOrigin).toBe("commercial_standard");

    const withDessert = lookupFoodClassification({
      name: "Cheese, cottage cheese, with gelatin dessert",
      categoryId: 1,
      dataType: "fndds",
      fdcId: 2705778,
    });
    expect(withDessert.novaGroup).toBeNull();
    expect(withDessert.recordGroundingStatus).toBe("needs_ingredient_check");
    expect(withDessert.suppressVerifiedBadge).toBe(true);
    expect(withDessert.sourceNoteKey).toBe("aiRecommendation.lookup.cottageCheeseDessertNote");

    const additiveBrand = lookupFoodClassification({
      name: "Commercial Cottage Cheese",
      categoryId: 26,
      dataType: "branded",
      ingredientsText: "Cultured milk, modified food starch, guar gum, artificial flavor",
    });
    expect(additiveBrand.novaGroup).toBe(4);
    expect(additiveBrand.recordGroundingStatus).toBe("verified_item");
    expect(additiveBrand.preparationOrigin).toBe("commercial_ultra_processed");
    expect(additiveBrand.upfAdditiveFlags).toEqual(
      expect.arrayContaining(["modified_starch", "guar_gum", "artificial_flavor"]),
    );
  });

  it("decouples homemade, unspecified, and commercial fries cleanly", () => {
    const homemade = evaluateFoodRecordIntent({
      dataType: "custom_user",
      description: "Homemade fried potatoes",
      foodCategoryId: 11,
    });
    expect(homemade.novaGroup).toBe(1);
    expect(homemade.preparationOrigin).toBe("homemade");
    expect(homemade.groundingStatus).toBe("verified_item");

    const unspecifiedFndds = evaluateFoodRecordIntent({
      fdcId: 2709456,
      dataType: "fndds",
      description: "Potato, french fries, NFS",
      foodCategoryId: 11,
    });
    expect(unspecifiedFndds.novaGroup).toBeNull();
    expect(unspecifiedFndds.preparationOrigin).toBe("unknown_origin");
    expect(unspecifiedFndds.suppressVerifiedBadge).toBe(true);

    const chainNoIngredients = evaluateFoodRecordIntent({
      fdcId: 167672,
      dataType: "sr_legacy",
      description: "DENNY'S, french fries",
      foodCategoryId: 21,
    });
    expect(chainNoIngredients.novaGroup).toBeNull();
    expect(chainNoIngredients.groundingStatus).toBe("needs_ingredient_check");
    expect(chainNoIngredients.suppressVerifiedBadge).toBe(true);
    expect(chainNoIngredients.preparationOrigin).toBe("commercial_standard");
  });

  it("builds minimal normalized branded records without forcing NOVA 4 when ingredients are missing", () => {
    const missing = normalizeBrandedFoodRecord({
      fdcId: 999001,
      description: "ACME, Protein Snack Bar",
      foodCategoryId: 26,
      brandOwner: "ACME",
    });
    expect(missing).toEqual({
      fdcId: 999001,
      dataType: "branded",
      brandOwner: "ACME",
      ingredientsSummary: null,
      upfAdditiveFlags: [],
      groundingStatus: "needs_ingredient_check",
      preparationOrigin: "commercial_standard",
      novaGroup: null,
      suppressVerifiedBadge: true,
      referenceCitation: "FAO 2019 (Monteiro et al.)",
      taxonomyVersion: TAXONOMY_VERSION,
    });

    const verifiedUpf = normalizeBrandedFoodRecord({
      fdcId: 999002,
      description: "ACME, Protein Snack Bar",
      foodCategoryId: 26,
      brandOwner: "ACME",
      ingredients: "Whey, maltodextrin, soy lecithin, artificial flavor, sucralose",
    });
    expect(verifiedUpf.novaGroup).toBe(4);
    expect(verifiedUpf.groundingStatus).toBe("verified_item");
    expect(verifiedUpf.preparationOrigin).toBe("commercial_ultra_processed");
    expect(verifiedUpf.suppressVerifiedBadge).toBe(false);
    expect(verifiedUpf.upfAdditiveFlags).toEqual(
      expect.arrayContaining(["maltodextrin", "emulsifier", "artificial_flavor", "non_nutritive_sweetener"]),
    );
    expect(extractUpfAdditiveFlags("")).toEqual([]);
  });

  it("formats concise deterministic display names while preserving raw USDA recall", async () => {
    expect(
      formatConciseDisplayName({
        rawName: "Apple juice, canned or bottled, unsweetened, with added ascorbic acid",
        dataType: "sr_legacy",
      }),
    ).toBe("Apple juice (unsweetened)");

    expect(
      formatConciseDisplayName({
        rawName: "Strawberries, frozen, unsweetened (Includes foods for USDA's Food Distribution Program)",
        dataType: "sr_legacy",
      }),
    ).toBe("Strawberries (unsweetened)");

    expect(
      formatConciseDisplayName({
        rawName: "DENNY'S, french fries",
        dataType: "sr_legacy",
      }),
    ).toBe("french fries — DENNY'S");

    expect(
      formatConciseDisplayName({
        rawName: "Potatoes, french fried, all types, salt added in processing, frozen, unprepared",
        dataType: "sr_legacy",
      }),
    ).toBe("Potatoes, french fried (frozen)");

    expect(detectBrandOwnerFromDescription("DENNY'S, french fries")).toBe("DENNY'S");
    expect(detectBrandOwnerFromDescription("Apples, raw")).toBeNull();

    // Verify search recall on raw USDA terms is completely preserved
    const rawRecall = await searchAllFoods({
      searchTerm: "ascorbic acid apple juice",
      page: 1,
      pageSize: 5,
    });
    expect(rawRecall.total).toBeGreaterThan(0);
    expect(rawRecall.data[0].name_en.toLowerCase()).toContain("ascorbic acid");
    expect(rawRecall.data.some((d) => d.name_en.toLowerCase().includes("apple juice") || d.fdcId === 167771)).toBe(true);
    expect(rawRecall.data[0].fdcId).toBeGreaterThan(0);

    const distributionRecall = await searchAllFoods({
      searchTerm: "food distribution program strawberries",
      page: 1,
      pageSize: 5,
    });
    expect(distributionRecall.total).toBeGreaterThan(0);
    expect(distributionRecall.data.some((d) => d.fdcId === 168173)).toBe(true);
  });

  it("invalidates stale versioned caches idempotently", () => {
    const cache = new Map<string, { taxonomyVersion?: string; value: number }>([
      ["old-1", { taxonomyVersion: "2026.01.old", value: 1 }],
      ["old-2", { value: 2 }],
      ["fresh", { taxonomyVersion: TAXONOMY_VERSION, value: 3 }],
    ]);

    const firstPass = invalidateVersionedCache(cache, TAXONOMY_VERSION);
    expect(firstPass).toBe(2);
    expect(cache.has("fresh")).toBe(true);
    expect(cache.size).toBe(1);

    // Re-running yields 0 mutations (idempotent)
    const secondPass = invalidateVersionedCache(cache, TAXONOMY_VERSION);
    expect(secondPass).toBe(0);
    expect(cache.size).toBe(1);

    expect(invalidateStaleReferenceLookupCache(TAXONOMY_VERSION)).toBe(0);
  });

  it("does not fabricate saturated fat from total fat in unhydrated local FOOD_CATALOG", () => {
    expect(FOOD_CATALOG.length).toBe(6);
    for (const item of FOOD_CATALOG) {
      expect(item.fatty_acids).toBe(0);
    }
  });
});
