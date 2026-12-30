import Storage, { STORAGE_KEYS } from "@/src/storage";
import {
  normalizeFoodVisualText,
  resolvePureFoodVisual,
} from "../resolveFoodVisual";
import {
  getRankedFoodVisualDemand,
  rankFoodVisualDemand,
  recordFoodSelection,
  recordZeroResultQuery,
  resetFoodVisualDemandForTests,
} from "../demand";
import { resolveFoodVisualAsset } from "../assetRegistry";

describe("foodVisuals resolver", () => {
  it("normalizes Arabic diacritics and letter variants deterministically", () => {
    expect(normalizeFoodVisualText("  تُفَّاحَةٌ  ")).toBe("تفاحه");
    expect(normalizeFoodVisualText("أَرُزّ")).toBe("ارز");
  });

  it("resolves exact ids and safe image URIs before symbolic tiers", () => {
    expect(
      resolvePureFoodVisual({ id: "local-apple", name: "Apple" }),
    ).toEqual({ tier: "exact", key: "dish_apple", symbolic: false });

    expect(
      resolvePureFoodVisual({ name: "Apple", image: "data:image/png;base64,abc" }),
    ).toEqual({
      tier: "exact",
      key: null,
      imageUri: "data:image/png;base64,abc",
      symbolic: false,
    });

    expect(
      resolvePureFoodVisual({ name: "Apple", image: " javascript:alert(1)" }).tier,
    ).toBe("canonical");
  });

  it("prefers canonical dishes, then category/preparation, without misleading renders", () => {
    expect(resolvePureFoodVisual({ name: "تفاح" })).toEqual({
      tier: "canonical",
      key: "dish_apple",
      symbolic: false,
    });
    expect(resolvePureFoodVisual({ name: "Cucumber", categoryId: 11 })).toEqual({
      tier: "category",
      key: "cat_vegetables",
      symbolic: false,
    });
    expect(resolvePureFoodVisual({ name: "Apple juice", categoryId: 9 })).toEqual({
      tier: "category",
      key: "cat_beverage",
      symbolic: false,
    });
    expect(resolvePureFoodVisual({ name: "Mystery smoothie" })).toEqual({
      tier: "category",
      key: "cat_beverage",
      symbolic: false,
    });
  });

  it("uses symbolic micronutrient badges and packaged indicators instead of meal photos", () => {
    expect(
      resolvePureFoodVisual({ name: "Vitamin C supplement", categoryId: 1 }),
    ).toEqual({ tier: "micronutrient", key: "badge_micronutrient", symbolic: true });
    expect(
      resolvePureFoodVisual({ name: "Canned chicken", categoryId: 5 }),
    ).toEqual({ tier: "packaged", key: "indicator_packaged", symbolic: true });
    expect(resolvePureFoodVisual({ name: "Unknown item", categoryId: 26 })).toEqual(
      { tier: "packaged", key: "indicator_packaged", symbolic: true },
    );
    expect(resolvePureFoodVisual({ name: "Mystery item" })).toEqual({
      tier: "fallback",
      key: null,
      symbolic: true,
    });
  });

  it("resolves light/dark asset pairs and null fallback sources", () => {
    const light = resolveFoodVisualAsset({ name: "Apple" }, { isDark: false });
    const dark = resolveFoodVisualAsset({ name: "Apple" }, { isDark: true });
    expect(light.source).not.toBeNull();
    expect(dark.source).not.toBeNull();
    expect(light.source).not.toEqual(dark.source);
    expect(light.variant).toBe("light");
    expect(dark.variant).toBe("dark");
    expect(resolveFoodVisualAsset({ name: "Mystery item" }).source).toBeNull();
  });
});

describe("foodVisuals demand tracking", () => {
  beforeEach(() => {
    resetFoodVisualDemandForTests();
    jest.clearAllMocks();
  });

  it("records selections and zero-result queries with deterministic ranking", () => {
    recordFoodSelection({ id: "local-apple", name: "Apple" }, 100);
    recordFoodSelection({ id: "local-apple", name: "Apple" }, 200);
    recordZeroResultQuery("  dragon fruit  ", 300);
    recordZeroResultQuery("dragon fruit", 400);
    recordZeroResultQuery("x", 500);

    const ranked = getRankedFoodVisualDemand();
    expect(ranked[0]).toMatchObject({
      key: "query:dragon fruit",
      selections: 0,
      zeroResultQueries: 2,
      score: 6,
    });
    expect(ranked.find((entry) => entry.key === "dish_apple")).toMatchObject({
      selections: 2,
      zeroResultQueries: 0,
      score: 4,
    });
    expect(ranked.some((entry) => entry.key.includes("query:x"))).toBe(false);
  });

  it("prunes demand counters to a bounded deterministic set", () => {
    for (let index = 0; index < 130; index += 1) {
      recordZeroResultQuery(`query term ${index}`, index);
    }
    const snapshot = getRankedFoodVisualDemand();
    expect(snapshot.length).toBeLessThanOrEqual(120);
  });

  it("quarantines corrupted persisted demand payloads and recovers to empty", () => {
    Storage.setItem(STORAGE_KEYS.FOOD_VISUAL_DEMAND, "{not-json");
    expect(
      rankFoodVisualDemand({
        selections: {},
        zeroResultQueries: {},
      }),
    ).toEqual([]);
    expect(getRankedFoodVisualDemand()).toEqual([]);
    const quarantined = Storage.getItem(STORAGE_KEYS.FOOD_VISUAL_DEMAND_QUARANTINE);
    expect(quarantined).toBeTruthy();
    expect(JSON.parse(quarantined as string).reason).toBe("invalid_json");
  });
});
