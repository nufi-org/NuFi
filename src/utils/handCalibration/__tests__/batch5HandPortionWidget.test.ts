import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import { getBuiltInWidgets } from "@/src/screens/customization/builtInRegistry";
import {
  CATALOG_HAND_MAPPING_VERSION,
  SERVING_MAPPING_VERSION,
  applyScreenCalibrationUpdate,
  createDefaultHandCalibrationSession,
  evaluateHandPortionEstimate,
  extractCatalogCupGrams,
  rotateSessionOrientation,
  setSessionBiasFactor,
  updateSessionPalmMetric,
  updateSessionSecondaryHandMetrics,
  verifyBlockChecksums,
} from "../index";

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledStandaloneWidgets: jest.fn().mockResolvedValue({}),
}));

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-05T10:00:00.000Z";
const T_STALE = "2027-02-01T10:00:00.000Z";
const T_EXPIRED = "2027-04-01T10:00:00.000Z";

const RICE = {
  id: "usda_rice_01",
  categoryId: 20,
  nameEn: "Rice, white, cooked",
  nameAr: "أرز أبيض مطبوخ",
};

const PASTA = {
  id: "usda_pasta_01",
  categoryId: 20,
  nameEn: "Pasta, cooked",
  nameAr: "معكرونة مطبوخة",
};

const CHICKEN = {
  id: "usda_chicken_01",
  categoryId: 5,
  nameEn: "Chicken breast, grilled",
  nameAr: "صدر دجاج مشوي",
};

const PEANUT_BUTTER = {
  id: "usda_pb_01",
  categoryId: 12,
  nameEn: "Peanut butter, smooth",
  nameAr: "زبدة الفول السوداني",
};

const ALMONDS = {
  id: "usda_almonds_01",
  categoryId: 12,
  nameEn: "Almonds, raw",
  nameAr: "لوز نيء",
};

describe("Batch 5 — Hand Portion Widget, Hybrid Conversion & Dynamic Ratios", () => {
  it("uses hybrid cup bridge for fist/cuppedHand when cup exists, and falls back to density/state safely", () => {
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b5_hybrid",
      profileLabel: "Hybrid",
      nowIso: T0,
    });

    const withCup = evaluateHandPortionEstimate({
      food: RICE,
      measurements: [{ id: "cup-1", type: "cup", unit: 158, description_en: "1 cup cooked" }],
      session,
      quantity: 1,
      preparationState: "cooked",
      nowIso: T1,
    });
    expect(withCup.eligible).toBe(true);
    expect(withCup.unit).toBe("fist");
    expect(withCup.conversionPath).toBe("hybrid_cup");
    expect(withCup.catalogCupGrams).toBe(158);
    expect(withCup.cupRatio).not.toBeNull();
    expect(withCup.areaRatio).toBeNull();
    expect(withCup.estimatedGrams).toBeGreaterThan(100);

    const withoutCup = evaluateHandPortionEstimate({
      food: RICE,
      measurements: [{ id: "g-100", type: "serving", unit: 100, description_en: "100 g" }],
      session,
      quantity: 1,
      preparationState: "cooked",
      nowIso: T1,
    });
    expect(withoutCup.conversionPath).toBe("density_state_fallback");
    expect(withoutCup.catalogCupGrams).toBeNull();
    expect(withoutCup.disclaimerTier).toBe("reduced_confidence");
    expect(withoutCup.estimatedGrams).toBeGreaterThan(100);

    // Direct area path for palm and thumb (never forced through cup even if cup measurement exists!)
    const palmEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      measurements: [{ id: "cup-x", type: "cup", unit: 140, description_en: "1 cup diced" }],
      session,
      nowIso: T1,
    });
    expect(palmEst.unit).toBe("palm");
    expect(palmEst.conversionPath).toBe("direct_area");
    expect(palmEst.cupRatio).toBeNull();
    expect(palmEst.areaRatio).not.toBeNull();

    const thumbEst = evaluateHandPortionEstimate({
      food: PEANUT_BUTTER,
      measurements: [{ id: "cup-pb", type: "cup", unit: 258, description_en: "1 cup" }],
      session,
      nowIso: T1,
    });
    expect(thumbEst.unit).toBe("thumb");
    expect(thumbEst.conversionPath).toBe("direct_area");
    expect(thumbEst.cupRatio).toBeNull();
    expect(thumbEst.areaRatio).not.toBeNull();

    expect(extractCatalogCupGrams([{ type: "slice", unit: 28 }])).toBeNull();
    expect(extractCatalogCupGrams([{ type: "serving", unit: 190, description_ar: "1 كوب مطبوخ" }])).toBe(190);
  });

  it("derives dynamic ratios from active hand dimensions and recomputes inputFingerprint on calibration/generation changes", () => {
    const base = createDefaultHandCalibrationSession({
      calibrationId: "cal_b5_dyn",
      profileLabel: "Dyn",
      nowIso: T0,
    });
    const smallHand = updateSessionSecondaryHandMetrics(
      updateSessionPalmMetric(
        base,
        { widthMm: 68, lengthMm: 86, areaMm2: 68 * 86 },
        T1,
      ),
      {
        fist: {
          ...base.handMetrics.fist,
          widthMm: 64,
          lengthMm: 74,
          areaMm2: 64 * 74,
        },
      },
      T1,
    );
    const largeHand = updateSessionSecondaryHandMetrics(
      updateSessionPalmMetric(
        base,
        { widthMm: 102, lengthMm: 122, areaMm2: 102 * 122 },
        T1,
      ),
      {
        fist: {
          ...base.handMetrics.fist,
          widthMm: 98,
          lengthMm: 112,
          areaMm2: 98 * 112,
        },
      },
      T1,
    );

    const estSmall = evaluateHandPortionEstimate({ food: CHICKEN, session: smallHand, nowIso: T1 });
    const estLarge = evaluateHandPortionEstimate({ food: CHICKEN, session: largeHand, nowIso: T1 });
    expect(estLarge.areaRatio!).toBeGreaterThan(estSmall.areaRatio!);
    expect(estLarge.estimatedGrams!).toBeGreaterThan(estSmall.estimatedGrams!);
    expect(estLarge.inputFingerprint).not.toBe(estSmall.inputFingerprint);

    // Changing generationId/fingerprint (pivotLock=false rotation) updates inputFingerprint automatically
    const rotatedNoLock = rotateSessionOrientation(
      applyScreenCalibrationUpdate(base, { pivotLock: false }, T0),
      90,
      T1,
    );
    const estBase = evaluateHandPortionEstimate({ food: CHICKEN, session: base, nowIso: T1 });
    const estRotated = evaluateHandPortionEstimate({ food: CHICKEN, session: rotatedNoLock, nowIso: T1 });
    expect(estRotated.generationId).toBeGreaterThan(estBase.generationId);
    expect(estRotated.calibrationFingerprint).not.toBe(estBase.calibrationFingerprint);
    expect(estRotated.inputFingerprint).not.toBe(estBase.inputFingerprint);

    // Secondary hand requires explicit confirmation before switching
    const withSecondary = updateSessionSecondaryHandMetrics(
      base,
      {
        palm: {
          ...base.handMetrics.palm,
          widthMm: 96,
          lengthMm: 116,
          areaMm2: 96 * 116,
        },
      },
      T1,
    );
    const unconfirmed = evaluateHandPortionEstimate({
      food: CHICKEN,
      session: withSecondary,
      handSelection: "secondary",
      secondaryHandConfirmed: false,
      nowIso: T1,
    });
    const confirmed = evaluateHandPortionEstimate({
      food: CHICKEN,
      session: withSecondary,
      handSelection: "secondary",
      secondaryHandConfirmed: true,
      nowIso: T1,
    });
    expect(unconfirmed.activeHand).toBe("dominant");
    expect(confirmed.activeHand).toBe("secondary");
    expect(confirmed.estimatedGrams!).toBeGreaterThan(unconfirmed.estimatedGrams!);
  });

  it("keeps density and preparation state strictly separate from handMetrics, blockChecksums, and version constants", () => {
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b5_sep",
      profileLabel: "Sep",
      nowIso: T0,
    });
    const checksumsBefore = { ...session.blockChecksums };
    const metricsBefore = JSON.stringify(session.handMetrics);

    const riceCooked = evaluateHandPortionEstimate({
      food: RICE,
      session,
      preparationState: "cooked",
      nowIso: T1,
    });
    const pastaCooked = evaluateHandPortionEstimate({
      food: PASTA,
      session,
      preparationState: "cooked",
      nowIso: T1,
    });
    const riceHeaped = evaluateHandPortionEstimate({
      food: RICE,
      session,
      preparationState: "heaped",
      nowIso: T1,
    });

    // Identical hand size yields distinct grams for rice vs pasta & cooked vs heaped!
    expect(riceCooked.estimatedGrams!).toBeGreaterThan(pastaCooked.estimatedGrams!);
    expect(riceHeaped.estimatedGrams!).toBeGreaterThan(riceCooked.estimatedGrams!);
    expect(riceCooked.densityWarningKey).toBe("handPortionWidget.densityWarning");

    // Zero mutation of handMetrics, blockChecksums, or mapping versions
    expect(JSON.stringify(session.handMetrics)).toBe(metricsBefore);
    expect(session.blockChecksums).toEqual(checksumsBefore);
    expect(verifyBlockChecksums(session)).toEqual({
      screen: true,
      metrics: true,
      corrections: true,
    });
    expect(SERVING_MAPPING_VERSION).toBe("1.0.0");
    expect(CATALOG_HAND_MAPPING_VERSION).toBe("4.0.0-shadow");
  });

  it("excludes all 6 exclusion categories cleanly with null grams", () => {
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b5_excl",
      profileLabel: "Excl",
      nowIso: T0,
    });
    const excluded = [
      { id: "x1", categoryId: 14, nameEn: "Coffee, brewed", nameAr: "قهوة", expected: "liquid_beverage" },
      { id: "x2", categoryId: 26, nameEn: "Brand bar", nameAr: "بار معبأ", source: "branded" as const, expected: "packaged_fixed_value" },
      { id: "x3", categoryId: 2, nameEn: "Cinnamon, ground", nameAr: "قرفة مطحونة", expected: "spice_or_micro_sweetener" },
      { id: "x4", categoryId: 1, nameEn: "Whey protein powder", nameAr: "واي بروتين بودرة", expected: "powder_or_supplement" },
      { id: "x5", categoryId: 21, nameEn: "Pepperoni pizza", nameAr: "بيتزا", expected: "heterogeneous_composite" },
      { id: "x6", categoryId: 27, nameEn: "", nameAr: "", expected: "missing_classification" },
    ];
    for (const item of excluded) {
      const res = evaluateHandPortionEstimate({ food: item, session, nowIso: T1 });
      expect(res.eligible).toBe(false);
      expect(res.exclusionReason).toBe(item.expected);
      expect(res.estimatedGrams).toBeNull();
      expect(res.rangeGrams).toBeNull();
    }
  });

  it("enforces cuppedHand derived_range_only, Shadow Mode autoPromotionBlocked, soft expiry, manualLockOnMetric, and biasFactor freeze", () => {
    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b5_guards",
      profileLabel: "Guards",
      nowIso: T0,
    });

    // cuppedHand stays derived_range_only; healthy Shadow Mode allows promotion while errorRing/drift lock re-blocks immediately
    const almondsEst = evaluateHandPortionEstimate({
      food: ALMONDS,
      session,
      quantity: 2,
      nowIso: T1,
    });
    expect(almondsEst.unit).toBe("cuppedHand");
    expect(almondsEst.disclaimerTier).toBe("derived_range_only");
    expect(almondsEst.rangeGrams).not.toBeNull();
    expect(almondsEst.rangeGrams!.min).toBeLessThan(almondsEst.rangeGrams!.median);
    expect(almondsEst.rangeGrams!.median).toBeLessThan(almondsEst.rangeGrams!.max);
    expect(almondsEst.shadowMode).toBe(true);
    expect(almondsEst.autoPromotionBlocked).toBe(false);

    const driftRollback = evaluateHandPortionEstimate({
      food: ALMONDS,
      session: applyScreenCalibrationUpdate(session, { driftRatio: 0.12 }, T1),
      quantity: 2,
      nowIso: T1,
    });
    expect(driftRollback.autoPromotionBlocked).toBe(true);

    const errorRingRollback = evaluateHandPortionEstimate({
      food: ALMONDS,
      session: {
        ...session,
        errorRing: [{ seq: 1, code: 905, tsMs: Date.parse(T1) }],
      },
      quantity: 2,
      nowIso: T1,
    });
    expect(errorRingRollback.autoPromotionBlocked).toBe(true);

    // Explicit promotion toggle clears shadow lock only when opted in
    const optedIn = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      explicitlyPromoted: true,
      nowIso: T1,
    });
    expect(optedIn.shadowMode).toBe(false);
    expect(optedIn.autoPromotionBlocked).toBe(false);

    // Soft expiry: stale -> calibration_stale, expired -> needs_recheck
    expect(evaluateHandPortionEstimate({ food: CHICKEN, session, nowIso: T_STALE }).recheckStatus).toBe("calibration_stale");
    expect(evaluateHandPortionEstimate({ food: CHICKEN, session, nowIso: T_EXPIRED }).recheckStatus).toBe("needs_recheck");

    // biasFactor (1.10) applies when unlocked, freezes on radical scale shift (>25%) or manualLockOnMetric
    session = setSessionBiasFactor(session, 1.1, true, T0);
    const withBias = evaluateHandPortionEstimate({ food: CHICKEN, session, nowIso: T1 });
    expect(withBias.biasApplied).toBe(true);
    expect(withBias.effectiveBiasFactor).toBe(1.1);

    const frozenShift = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      previousScalePxPerMm: session.screenCalibration.pxPerMmX * 0.5,
      nowIso: T1,
    });
    expect(frozenShift.biasApplied).toBe(false);
    expect(frozenShift.biasDisabledReason).toBe("scale_shift_frozen");

    const manualLockedSession = updateSessionPalmMetric(
      session,
      { manualLockOnMetric: true },
      T1,
    );
    const lockedEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      session: manualLockedSession,
      nowIso: T1,
    });
    expect(lockedEst.manualLocked).toBe(true);
    expect(lockedEst.biasApplied).toBe(false);
    expect(lockedEst.effectiveBiasFactor).toBe(1);
    expect(lockedEst.biasDisabledReason).toBe("superseded_by_higher_priority");
  });

  it("registers nutrition.hand_portion_widget in builtInRegistry as unlocked, resizable, and removable", () => {
    const widget = getBuiltInWidgets("measurement").find(
      (item) => item.id === "nutrition.hand_portion_widget",
    );
    expect(widget).toBeDefined();
    expect(widget).toMatchObject({
      screenId: "measurement",
      locked: false,
      defaultSize: "full",
      supportedSizes: ["compact", "half", "full"],
      integration: { component: "measurement.handPortion", presentation: "inline" },
      targetScreens: ["measurement", "food_detail"],
    });
  });

  it("maintains full EN and AR key parity for handPortionWidget and customization.widgets.handPortion", () => {
    const collect = (obj: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        typeof v === "string"
          ? [prefix ? `${prefix}.${k}` : k]
          : v && typeof v === "object"
            ? collect(v as Record<string, unknown>, prefix ? `${prefix}.${k}` : k)
            : [],
      );
    expect(en.customization.widgets.handPortion).toBeTruthy();
    expect(ar.customization.widgets.handPortion).toBeTruthy();
    expect(collect(en.handPortionWidget).sort()).toEqual(
      collect(ar.handPortionWidget).sort(),
    );
  });
});
