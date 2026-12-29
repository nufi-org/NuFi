import {
  CARD_STAGE_SCALE_BOUNDS,
  HAND_SILHOUETTE_DEFAULTS,
  ISO_ID1_CARD,
  clampHandSilhouetteScale,
  computeCardStageFrameSize,
  computeHandSilhouetteMetrics,
  computeVisualSilhouetteBox,
  deriveCuppedHandMetric,
  deriveScaleFromFistWidthMm,
  deriveScaleFromPalmWidthMm,
  deriveScaleFromThumbLengthMm,
} from "../index";
import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";

describe("Hand Silhouette & Shape scaling helpers", () => {
  it("clamps scale strictly inside [minScale, maxScale] and handles non-finite inputs", () => {
    expect(HAND_SILHOUETTE_DEFAULTS.minScale).toBeLessThanOrEqual(0.65);
    expect(HAND_SILHOUETTE_DEFAULTS.maxScale).toBeGreaterThanOrEqual(1.65);
    expect(clampHandSilhouetteScale(0.2)).toBe(HAND_SILHOUETTE_DEFAULTS.minScale);
    expect(clampHandSilhouetteScale(2.5)).toBe(HAND_SILHOUETTE_DEFAULTS.maxScale);
    expect(clampHandSilhouetteScale(Number.NaN)).toBe(1);
    expect(clampHandSilhouetteScale(1.123)).toBe(1.12);
  });

  it("derives proportional palm, fist, and thumb dimensions in mm/mm² including XL hands", () => {
    const nominal = computeHandSilhouetteMetrics(1.0);
    expect(nominal.palm.widthMm).toBe(85);
    expect(nominal.palm.lengthMm).toBe(105);
    expect(nominal.palm.areaMm2).toBe(8925);

    const large = computeHandSilhouetteMetrics(1.3);
    const xl = computeHandSilhouetteMetrics(HAND_SILHOUETTE_DEFAULTS.maxScale);
    expect(large.palm.widthMm).toBeGreaterThan(nominal.palm.widthMm);
    expect(xl.palm.widthMm).toBeGreaterThan(large.palm.widthMm);
    expect(xl.palm.widthMm).toBeGreaterThanOrEqual(140);
    expect(xl.fist.widthMm).toBeGreaterThan(large.fist.widthMm);
    expect(xl.thumb.lengthMm).toBeGreaterThan(large.thumb.lengthMm);
  });

  it("renders life-sized silhouettes on phone stages without shrinking Medium down to narrow width", () => {
    const phoneMed = computeVisualSilhouetteBox({
      viewBoxW: 240,
      viewBoxH: 300,
      scale: 1.0,
      stageWidthPx: 340,
      stageHeightPx: 420,
      shapeKind: "hand",
    });
    const phoneXl = computeVisualSilhouetteBox({
      viewBoxW: 240,
      viewBoxH: 300,
      scale: HAND_SILHOUETTE_DEFAULTS.maxScale,
      stageWidthPx: 340,
      stageHeightPx: 420,
      shapeKind: "hand",
    });
    expect(phoneMed.renderH).toBeGreaterThanOrEqual(420);
    expect(phoneXl.renderH).toBeGreaterThan(phoneMed.renderH);
    expect(phoneXl.renderW).toBeGreaterThan(phoneMed.renderW);

    for (const kind of ["hand", "palm", "fist", "thumb"] as const) {
      const s = computeVisualSilhouetteBox({
        viewBoxW: 200,
        viewBoxH: 240,
        scale: 0.85,
        stageWidthPx: 340,
        stageHeightPx: 420,
        shapeKind: kind,
      });
      const xl = computeVisualSilhouetteBox({
        viewBoxW: 200,
        viewBoxH: 240,
        scale: 1.65,
        stageWidthPx: 340,
        stageHeightPx: 420,
        shapeKind: kind,
      });
      expect(xl.renderH).toBeGreaterThan(s.renderH);
    }
  });

  it("resizes the rendered card frame monotonically, keeps rulers synced, and flags wide 0° phone overflow", () => {
    const scales = [
      CARD_STAGE_SCALE_BOUNDS.minScale,
      0.85,
      1.0,
      1.35,
      CARD_STAGE_SCALE_BOUNDS.maxScale,
    ];
    const frames = scales.map((cardScale) =>
      computeCardStageFrameSize({
        orientationDeg: 0,
        cardScale,
        aspectLock: true,
        stageInnerWidthPx: 340,
        stageInnerHeightPx: 380,
      }),
    );

    for (let i = 1; i < frames.length; i += 1) {
      expect(frames[i].widthPx).toBeGreaterThan(frames[i - 1].widthPx);
      expect(frames[i].heightPx).toBeGreaterThan(frames[i - 1].heightPx);
      expect(frames[i].rulerPxPerMmX).toBeCloseTo(
        frames[i].widthPx / ISO_ID1_CARD.widthMm,
        1,
      );
      expect(frames[i].rulerPxPerMmY).toBeCloseTo(
        frames[i].heightPx / ISO_ID1_CARD.heightMm,
        1,
      );
    }

    // At 1.0× on a narrow phone, 0° fits comfortably; at maxScale it flags exceedsStageWidth
    expect(frames[2].exceedsStageWidth).toBe(false);
    expect(frames[4].exceedsStageWidth).toBe(true);

    // Rotating 90° keeps 1.35× within narrow phone width
    const rotated = computeCardStageFrameSize({
      orientationDeg: 90,
      cardScale: 1.35,
      aspectLock: true,
      stageInnerWidthPx: 340,
      stageInnerHeightPx: 500,
    });
    expect(rotated.widthPx).toBeLessThanOrEqual(340);
    expect(rotated.exceedsStageWidth).toBe(false);
  });

  it("round-trips scale safely from palm, fist, and thumb dimensions", () => {
    expect(deriveScaleFromPalmWidthMm(102)).toBe(1.2);
    expect(deriveScaleFromPalmWidthMm(0)).toBe(1);
    expect(deriveScaleFromPalmWidthMm(-20)).toBe(1);

    const nominal = computeHandSilhouetteMetrics(1.0);
    expect(deriveScaleFromFistWidthMm(nominal.fist.widthMm)).toBe(1);
    expect(deriveScaleFromThumbLengthMm(nominal.thumb.lengthMm)).toBe(1);

    const large = computeHandSilhouetteMetrics(1.3);
    expect(deriveScaleFromFistWidthMm(large.fist.widthMm)).toBeCloseTo(1.3, 1);
    expect(deriveScaleFromThumbLengthMm(large.thumb.lengthMm)).toBeCloseTo(1.3, 1);
  });

  it("keeps cuppedHand derived from silhouette palm with capped confidence", () => {
    const scaled = computeHandSilhouetteMetrics(1.1);
    const cupped = deriveCuppedHandMetric({
      palm: {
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
      spreadConfidence: 0.75,
    });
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

