import {
  hasCanonicalNutrientId,
  inferNutrientGroup,
  resolveNutrientDefinition,
} from "./canonicalNutrients";

const idFor = (rawId: unknown, rawName: unknown): number | undefined =>
  resolveNutrientDefinition(rawId, rawName)?.id;

describe("canonicalNutrients", () => {
  it("resolves primary and secondary numeric nutrient definitions", () => {
    expect(hasCanonicalNutrientId({ id: 1008 })).toBe(true);
    expect(hasCanonicalNutrientId({ id: 999999 })).toBe(false);
    expect(idFor(1008, "")).toBe(1008);
    expect(idFor(1050, "")).toBe(1005);
    expect(idFor(1085, "")).toBe(1004);
    expect(idFor(2033, "")).toBe(1079);
    expect(idFor(1063, "")).toBe(2000);
  });

  it("resolves string ids, aliases, and missing definitions", () => {
    expect(idFor("1003", "")).toBe(1003);
    expect(idFor("not-an-id", "Vitamin D (D3)")).toBe(1114);
    expect(idFor("unknown-name", undefined)).toBeUndefined();
    expect(idFor(undefined, "   ")).toBeUndefined();
    expect(idFor(null, null)).toBeUndefined();
    expect(idFor(undefined, "b1")).toBe(1165);
    expect(idFor(undefined, "unknown nutrient")).toBeUndefined();
  });

  it("handles malformed and parenthesized nutrient names without backtracking", () => {
    expect(idFor(undefined, "Vitamin D (" + "(".repeat(5000))).toBe(1114);
    expect(idFor(undefined, "Protein (g)")).toBe(1003);
    expect(idFor(undefined, "alphaTocopherol (mg)")).toBe(1109);
  });

  it("infers nutrient groups from explicit groups and fallback names", () => {
    expect(
      inferNutrientGroup({ rawGroup: "vitamins", name: "", fallback: "other" }),
    ).toBe("vitamin");
    expect(
      inferNutrientGroup({ rawGroup: "mineral", name: "", fallback: "other" }),
    ).toBe("mineral");
    expect(
      inferNutrientGroup({
        rawGroup: "carbohydrate",
        name: "",
        fallback: "other",
      }),
    ).toBe("carbohydrate");
    expect(
      inferNutrientGroup({ rawGroup: "amino acid", name: "", fallback: "other" }),
    ).toBe("amino_acid");
    expect(
      inferNutrientGroup({
        rawGroup: "fatty acid",
        name: "Vitamin D",
        fallback: "other",
      }),
    ).toBe("vitamin");
    expect(
      inferNutrientGroup({
        rawGroup: "fatty acid",
        name: "Calcium",
        fallback: "other",
      }),
    ).toBe("mineral");
    expect(
      inferNutrientGroup({
        rawGroup: "fatty acid",
        name: "Omega 3",
        fallback: "other",
      }),
    ).toBe("fatty_acid");
    expect(
      inferNutrientGroup({ rawGroup: "amino", name: "", fallback: "other" }),
    ).toBe("amino_acid");
    expect(
      inferNutrientGroup({ rawGroup: "other", name: "Protein", fallback: "other" }),
    ).toBe("other");
    expect(
      inferNutrientGroup({ rawGroup: "", name: "Protein", fallback: "macro" }),
    ).toBe("macro");
  });

  it("infers groups from names when fallback is other", () => {
    expect(
      inferNutrientGroup({ rawGroup: "", name: "Vitamin C", fallback: "other" }),
    ).toBe("vitamin");
    expect(
      inferNutrientGroup({ rawGroup: "", name: "Iron", fallback: "other" }),
    ).toBe("mineral");
    expect(
      inferNutrientGroup({ rawGroup: "", name: "Fiber", fallback: "other" }),
    ).toBe("carbohydrate");
    expect(
      inferNutrientGroup({ rawGroup: "", name: "Total fat", fallback: "other" }),
    ).toBe("fatty_acid");
    expect(
      inferNutrientGroup({ rawGroup: "", name: "Caffeine", fallback: "other" }),
    ).toBe("other");
  });
});
