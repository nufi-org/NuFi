import { __testing } from "../foodAddonAdapter";

describe("addon adapter regex safety", () => {
  it("strips parenthesized nutrient notes without regex backtracking", () => {
    const standard = __testing.resolveNutrientDefinition(undefined, "Vitamin D (D3)");
    expect(standard?.id).toBe(1114);

    const malformed = `Vitamin D ${"(".repeat(20000)}`;
    expect(__testing.resolveNutrientDefinition(undefined, malformed)?.id).toBe(1114);
  });

  it("parses serving grams with bounded numeric and unit scanning", () => {
    expect(__testing.parseServingGrams("250 grams")).toBe(250);
    expect(__testing.parseServingGrams("1,5 g")).toBe(1.5);
    expect(__testing.parseServingGrams("100 g")).toBe(100);
    expect(__testing.parseServingGrams("9".repeat(20000))).toBeUndefined();
  });

  it("builds record slugs with linear edge trimming", () => {
    expect(__testing.buildRecordSlug({ slugSource: "  Hello World  " })).toBe(
      "hello-world",
    );
    expect(__testing.buildRecordSlug({ slugSource: "---Custom--Food---" })).toBe(
      "custom-food",
    );
    expect(__testing.buildRecordSlug({ slugSource: "-".repeat(20000) })).toBe("");
    expect(__testing.buildRecordSlug({ slugSource: undefined })).toBe("");
    expect(
      __testing.buildRecordSlug({ slugSource: "a".repeat(100) }),
    ).toHaveLength(48);
  });
});
