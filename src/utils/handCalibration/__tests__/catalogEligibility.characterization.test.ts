import type {
  HandCalibrationSession,
  HandMetricKey,
} from "@/src/types/handCalibration";
import {
  classifyCatalogHandEligibility,
  createDefaultHandCalibrationSession,
  evaluateCatalogShadowMode,
  getSessionDimensionForUnit,
  getUnitThresholds,
  normalizeDimensionToMillimeters,
  usdaPackedRowToEligibilityInput,
} from "../index";
import type { AbstractSizeBucket } from "../shadowMode";

const NOW = "2026-12-20T12:00:00.000Z";

const DIMENSION_CASES: {
  unit: HandMetricKey;
  categoryId: number;
  nameEn: string;
  threshold: number;
  atThreshold: AbstractSizeBucket;
  overThreshold: AbstractSizeBucket;
}[] = [
  { unit: "palm", categoryId: 5, nameEn: "Chicken breast", threshold: 74, atThreshold: "S", overThreshold: "M" },
  { unit: "palm", categoryId: 5, nameEn: "Chicken breast", threshold: 84, atThreshold: "M", overThreshold: "L" },
  { unit: "palm", categoryId: 5, nameEn: "Chicken breast", threshold: 94, atThreshold: "L", overThreshold: "XL" },
  { unit: "fist", categoryId: 20, nameEn: "Rice, cooked", threshold: 76, atThreshold: "S", overThreshold: "M" },
  { unit: "fist", categoryId: 20, nameEn: "Rice, cooked", threshold: 88, atThreshold: "M", overThreshold: "L" },
  { unit: "fist", categoryId: 20, nameEn: "Rice, cooked", threshold: 100, atThreshold: "L", overThreshold: "XL" },
  { unit: "thumb", categoryId: 4, nameEn: "Edible fat", threshold: 50, atThreshold: "S", overThreshold: "M" },
  { unit: "thumb", categoryId: 4, nameEn: "Edible fat", threshold: 58, atThreshold: "M", overThreshold: "L" },
  { unit: "thumb", categoryId: 4, nameEn: "Edible fat", threshold: 66, atThreshold: "L", overThreshold: "XL" },
  { unit: "cuppedHand", categoryId: 12, nameEn: "Almonds", threshold: 68, atThreshold: "S", overThreshold: "M" },
  { unit: "cuppedHand", categoryId: 12, nameEn: "Almonds", threshold: 78, atThreshold: "M", overThreshold: "L" },
  { unit: "cuppedHand", categoryId: 12, nameEn: "Almonds", threshold: 88, atThreshold: "L", overThreshold: "XL" },
];

const withDimension = (
  session: HandCalibrationSession,
  unit: HandMetricKey,
  dimensionMm: number,
): HandCalibrationSession => {
  switch (unit) {
    case "palm":
      return {
        ...session,
        handMetrics: {
          ...session.handMetrics,
          palm: { ...session.handMetrics.palm, widthMm: dimensionMm },
        },
      };
    case "fist":
      return {
        ...session,
        handMetrics: {
          ...session.handMetrics,
          fist: { ...session.handMetrics.fist, widthMm: dimensionMm },
        },
      };
    case "thumb":
      return {
        ...session,
        handMetrics: {
          ...session.handMetrics,
          thumb: { ...session.handMetrics.thumb, lengthMm: dimensionMm },
        },
      };
    case "cuppedHand":
      return {
        ...session,
        handMetrics: {
          ...session.handMetrics,
          cuppedHand: { ...session.handMetrics.cuppedHand, medianMm: dimensionMm },
        },
      };
  }
};

const buildSession = () =>
  createDefaultHandCalibrationSession({
    calibrationId: "cal_catalog_characterization",
    profileLabel: "Catalog characterization",
    nowIso: NOW,
  });

describe("catalog eligibility characterization", () => {
  it.each(DIMENSION_CASES)(
    "keeps $unit thresholds at $threshold mm inclusive",
    ({ unit, categoryId, nameEn, threshold, atThreshold, overThreshold }) => {
      const item = { id: `food-${unit}`, categoryId, nameEn };
      const base = buildSession();
      const atSession = withDimension(base, unit, threshold);
      const overSession = withDimension(base, unit, threshold + 0.01);

      const atReport = evaluateCatalogShadowMode(
        [item],
        atSession,
        atSession,
        { nowIso: NOW },
      );
      const overReport = evaluateCatalogShadowMode(
        [item],
        overSession,
        overSession,
        { nowIso: NOW },
      );

      expect(atReport.baselineBuckets).toEqual([atThreshold]);
      expect(overReport.baselineBuckets).toEqual([overThreshold]);
      expect(atReport.baselineBuckets).toEqual(atReport.shadowBuckets);
    },
  );

  it("keeps classification exclusion codes and fails closed for unknown items", () => {
    const excluded = classifyCatalogHandEligibility({
      id: "qc",
      categoryId: 27,
      nameEn: "Unknown",
    });
    expect(excluded.status).toBe("excluded");
    expect(excluded.exclusionReason).toBe("missing_classification");
    expect(excluded.matchedRule).toBe("usda_cat_27_qc");

    const eligible = classifyCatalogHandEligibility({
      id: "rice",
      categoryId: 20,
      nameEn: "Rice, cooked",
    });
    expect(eligible.status).toBe("eligible");
    expect(eligible.defaultUnit).toBe("fist");
  });

  it("keeps public threshold tables in millimeters and reads session dimensions canonically", () => {
    expect(getUnitThresholds("palm")).toEqual({
      sMax: 74,
      mMax: 84,
      lMax: 94,
    });
    expect(getSessionDimensionForUnit(withDimension(buildSession(), "palm", 74), "palm")).toBe(
      74,
    );
  });

  it("maps valid packed rows without changing the legacy output shape", () => {
    expect(
      usdaPackedRowToEligibilityInput([
        123,
        5,
        "Chicken breast",
        "صدر دجاج",
        ["chicken"],
        165,
        31,
        0,
        3.6,
        "foundation",
      ]),
    ).toEqual({
      id: "usda_123",
      fdcId: 123,
      categoryId: 5,
      nameEn: "Chicken breast",
      nameAr: "صدر دجاج",
      source: "foundation",
    });
  });

  it.each([
    ["missing", undefined],
    ["missing", null],
    ["missing", [undefined, 5, "Rice", ""]],
    ["missing", [123, 5, "   ", ""]],
    ["invalid_type", ["not-an-id", 5, "Rice", ""]],
    ["invalid_type", {}],
    ["invalid_type", [123, 5, 42, ""]],
    ["invalid_type", [123, 5, "Rice", "", null]],
    ["invalid_type", [123, 5, "Rice", "", [], "165"]],
    ["invalid_type", [123, 5, "Rice", "", [], 165, 31, 0, 3.6, "unknown"]],
    ["out_of_range", [0, 5, "Rice", ""]],
    ["out_of_range", [Number.POSITIVE_INFINITY, 5, "Rice", ""]],
    ["out_of_range", [123, Number.NaN, "Rice", ""]],
    ["out_of_range", [123, 28, "Rice", ""]],
    ["out_of_range", [123, 5, "Rice", "", [], Number.NaN]],
    ["out_of_range", [123, 5, "Rice", "", [], 165, -1]],
  ] as const)(
    "rejects packed USDA rows with a %s failure",
    (expectedReason, row) => {
      let thrown: unknown;
      try {
        usdaPackedRowToEligibilityInput(row as never);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toMatchObject({ reason: expectedReason });
    },
  );

  it("normalizes centimeter and millimeter measurements to the same canonical value", () => {
    expect(normalizeDimensionToMillimeters(7.4, "cm")).toBe(74);
    expect(normalizeDimensionToMillimeters(74, "mm")).toBe(74);
    expect(normalizeDimensionToMillimeters(7.401, "cm")).toBe(74.01);
    expect(normalizeDimensionToMillimeters(74.005, "mm")).toBe(
      normalizeDimensionToMillimeters(7.4005, "cm"),
    );
  });

  it("produces deterministic shadow reports without mutating input records", () => {
    const items = Object.freeze([
      Object.freeze({
        id: "rice",
        categoryId: 20,
        nameEn: "Rice, cooked",
      }),
      Object.freeze({
        id: "juice",
        categoryId: 9,
        nameEn: "Orange juice",
      }),
    ]);
    const baseline = buildSession();
    const before = items.map((item) => ({ ...item }));
    const first = evaluateCatalogShadowMode(items, baseline, baseline, {
      nowIso: NOW,
    });
    const second = evaluateCatalogShadowMode(items, baseline, baseline, {
      nowIso: NOW,
    });

    expect(first).toEqual(second);
    expect(first.classificationParity).toEqual({
      comparedCount: 2,
      mismatchCount: 0,
      samples: [
        {
          id: "rice",
          legacyDecision: "eligible",
          candidateDecision: "eligible",
          mismatchReason: null,
        },
        {
          id: "juice",
          legacyDecision: "excluded",
          candidateDecision: "excluded",
          mismatchReason: null,
        },
      ],
    });
    expect(items).toEqual(before);
  });
});
