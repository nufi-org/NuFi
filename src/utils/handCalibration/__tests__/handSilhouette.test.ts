import {
  HAND_SILHOUETTE_DEFAULTS,
  clampHandSilhouetteScale,
  computeHandSilhouetteMetrics,
  deriveCuppedHandMetric,
  deriveScaleFromPalmWidthMm,
} from "../index";
import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";

describe("Hand Silhouette scaling helpers", () => {
  it("clamps scale strictly inside [minScale, maxScale] and handles non-finite inputs", () => {
    expect(clampHandSilhouetteScale(0.2)).toBe(HAND_SILHOUETTE_DEFAULTS.minScale);
    expect(clampHandSilhouetteScale(2.5)).toBe(HAND_SILHOUETTE_DEFAULTS.maxScale);
    expect(clampHandSilhouetteScale(Number.NaN)).toBe(1);
    expect(clampHandSilhouetteScale(1.123)).toBe(1.12);
  });

  it("derives proportional palm, fist, and thumb dimensions in mm/mm²", () => {
    const nominal = computeHandSilhouetteMetrics(1.0);
    expect(nominal.palm.widthMm).toBe(85);
    expect(nominal.palm.lengthMm).toBe(105);
    expect(nominal.palm.areaMm2).toBe(8925);

    const larger = computeHandSilhouetteMetrics(1.2);
    expect(larger.palm.widthMm).toBeGreaterThan(nominal.palm.widthMm);
    expect(larger.fist.widthMm).toBeGreaterThan(nominal.fist.widthMm);
    expect(larger.thumb.lengthMm).toBeGreaterThan(nominal.thumb.lengthMm);
  });

  it("round-trips scale from palm width safely", () => {
    const scale = deriveScaleFromPalmWidthMm(102);
    expect(scale).toBe(1.2);
    expect(deriveScaleFromPalmWidthMm(0)).toBe(1);
    expect(deriveScaleFromPalmWidthMm(-20)).toBe(1);
  });

  it("keeps cuppedHand derived from silhouette palm with capped confidence", () => {
    const scaled = computeHandSilhouetteMetrics(1.1);
    const cupped = deriveCuppedHandMetric(
      {
        mode: "2d_contact",
        widthMm: scaled.palm.widthMm,
        lengthMm: scaled.palm.lengthMm,
        areaMm2: scaled.palm.areaMm2,
        confidence: 0.9,
        source: "card_calibration",
        manualLockOnMetric: false,
        measuredAt: "2026-12-22T00:00:00.000Z",
        definitionVersion: "1.0.0",
      },
      0.75,
    );
    expect(cupped.mode).toBe("derived_range");
    expect(cupped.softDependency).toBe("palm");
    expect(cupped.confidence).toBeLessThanOrEqual(0.75);
    expect(cupped.upperMm).toBeGreaterThan(cupped.medianMm);
    expect(cupped.medianMm).toBeGreaterThan(cupped.lowerMm);
  });

  it("maintains full EN/AR translation parity for flow and silhouette keys", () => {
    expect(Object.keys(ar.handCalibration.flow).sort()).toEqual(
      Object.keys(en.handCalibration.flow).sort(),
    );
    expect(Object.keys(ar.handCalibration.flow.steps).sort()).toEqual(
      Object.keys(en.handCalibration.flow.steps).sort(),
    );
    expect(Object.keys(ar.handCalibration.silhouette).sort()).toEqual(
      Object.keys(en.handCalibration.silhouette).sort(),
    );
  });
});
