import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import {
  BUCKET_SHIFT_GATE_MAX_RATIO,
  applyScreenCalibrationUpdate,
  buildShadowModeReport,
  buildThreeLineHumanSummary,
  createDefaultHandCalibrationSession,
  createInMemoryStorageDriver,
  evaluateBucketShiftGate,
  evaluateExtendedConsistencyWarning,
  evaluateSoftExpiry,
  exportProfilePiiStrippedJson,
  importProfileFromJson,
  isMetricOutOfAnthropometricRange,
  requiresDoubleConfirmForDeleteOrReplace,
  resolveStorageFallback,
  setSessionBiasFactor,
  updateSessionPalmMetric,
} from "../index";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-05T10:00:00.000Z";
const STALE = "2027-02-01T10:00:00.000Z";

describe("Hand Calibration Batch 3 — Export/Import, Fallbacks, Soft Expiry & Shadow Mode", () => {
  it("resolves storage fallback chain mmkv/sqlite -> localStorage -> memory safely", () => {
    const brokenDriver = createInMemoryStorageDriver();
    brokenDriver.getItem = () => {
      throw new Error("MMKV unavailable");
    };
    const healthyLocal = createInMemoryStorageDriver();

    const pickedLocal = resolveStorageFallback([
      { tier: "mmkv", isAvailable: () => true, driver: brokenDriver },
      { tier: "localstorage", isAvailable: () => true, driver: healthyLocal },
    ]);
    expect(pickedLocal.activeTier).toBe("localstorage");
    expect(pickedLocal.attemptedTiers).toEqual(["mmkv", "localstorage"]);

    const pickedMemory = resolveStorageFallback([
      { tier: "sqlite", isAvailable: () => false, driver: brokenDriver },
      { tier: "mmkv", isAvailable: () => true, driver: brokenDriver },
      { tier: "localstorage", isAvailable: () => false, driver: brokenDriver },
    ]);
    expect(pickedMemory.activeTier).toBe("memory");
    pickedMemory.driver.setItem("ok");
    expect(pickedMemory.driver.getItem()).toBe("ok");
  });

  it("exports PII-stripped JSON, formats 3-line summary, and imports with importedFromId", () => {
    let source = createDefaultHandCalibrationSession({
      calibrationId: "cal_src_b3",
      profileLabel: "Personal Hand",
      nowIso: T0,
    });
    source = applyScreenCalibrationUpdate(
      source,
      { method: "card_template", confidence: 0.93 },
      T0,
    );
    source = setSessionBiasFactor(source, 1.06, true, T0);

    const exported = exportProfilePiiStrippedJson(source);
    expect(exported).not.toContain("Personal Hand");
    expect(exported).not.toContain("photoUri");
    expect(exported).not.toContain("deviceId");

    const lines = buildThreeLineHumanSummary(source, T1, {
      line1: (p) => `${p.label}|${p.method}|${p.deg}|${p.state}`,
      line2: (p) => `${p.palmW}x${p.palmL}|${p.fistW}|${p.thumbL}|${p.cupMed}`,
      line3: (p) => `${p.confidencePct}%|${p.ageStatus}|${p.bias}`,
    });
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("card_template");
    expect(lines[2]).toContain("1.06");

    const imported = importProfileFromJson(exported, {
      newCalibrationId: "cal_imp_b3",
      profileLabel: "Imported Hand",
      nowIso: T1,
    });
    expect(imported.ok).toBe(true);
    expect(imported.session?.calibrationId).toBe("cal_imp_b3");
    expect(imported.session?.importedFromId).toBe("cal_src_b3");
    expect(imported.session?.optionalCorrections.enabled).toBe(false);
    expect(imported.session?.optionalCorrections.disabledReason).toBe(
      "fingerprint_changed",
    );

    // Rejects tampered checksum JSON
    const tampered = exported.replace('"widthMm": 82', '"widthMm": 99');
    expect(
      importProfileFromJson(tampered, {
        newCalibrationId: "cal_imp_bad",
        profileLabel: "Bad",
        nowIso: T1,
      }),
    ).toEqual({ ok: false, errorCode: "CHECKSUM_MISMATCH" });

    // Rejects temporary non_standard_card export from multi-profile import
    const temp = applyScreenCalibrationUpdate(
      source,
      { method: "non_standard_card" },
      T0,
    );
    const tempExport = exportProfilePiiStrippedJson(temp);
    expect(
      importProfileFromJson(tempExport, {
        newCalibrationId: "cal_imp_temp",
        profileLabel: "Temp",
        nowIso: T1,
      }),
    ).toEqual({ ok: false, errorCode: "TEMPORARY_CARD_FORBIDDEN" });
  });

  it("enforces double-confirm delete/replace ONLY when active or carrying enabled biasFactor", () => {
    const active = setSessionBiasFactor(
      createDefaultHandCalibrationSession({
        calibrationId: "cal_active",
        profileLabel: "Active",
        nowIso: T0,
      }),
      1.0,
      false,
      T0,
    );
    const inactiveWithBias = setSessionBiasFactor(
      createDefaultHandCalibrationSession({
        calibrationId: "cal_other_bias",
        profileLabel: "Other Bias",
        nowIso: T0,
      }),
      1.1,
      true,
      T0,
    );
    const inactiveClean = createDefaultHandCalibrationSession({
      calibrationId: "cal_other_clean",
      profileLabel: "Other Clean",
      nowIso: T0,
    });

    expect(requiresDoubleConfirmForDeleteOrReplace(active, "cal_active")).toBe(
      true,
    );
    expect(
      requiresDoubleConfirmForDeleteOrReplace(inactiveWithBias, "cal_active"),
    ).toBe(true);
    expect(
      requiresDoubleConfirmForDeleteOrReplace(inactiveClean, "cal_active"),
    ).toBe(false);
  });

  it("evaluates anthropometric bounds, Soft Expiry, manual_override and stale_unit warnings", () => {
    expect(isMetricOutOfAnthropometricRange("palm", 82, 102)).toBe(false);
    expect(isMetricOutOfAnthropometricRange("palm", 130, 102)).toBe(true);
    expect(isMetricOutOfAnthropometricRange("thumb", 22, 95)).toBe(true);

    const base = createDefaultHandCalibrationSession({
      calibrationId: "cal_soft_01",
      profileLabel: "Soft",
      nowIso: T0,
    });
    const freshExpiry = evaluateSoftExpiry(base, T1);
    expect(freshExpiry.softExpired).toBe(false);

    const staleExpiry = evaluateSoftExpiry(base, STALE);
    expect(staleExpiry.softExpired).toBe(true);
    expect(staleExpiry.needsRecalibrationPrompt).toBe(true);

    const lockedPalm = updateSessionPalmMetric(
      base,
      { manualLockOnMetric: true },
      T1,
    );
    expect(evaluateExtendedConsistencyWarning(lockedPalm, T1)?.code).toBe(
      "manual_override",
    );
    expect(
      evaluateExtendedConsistencyWarning(base, T1, { unitScaleChanged: true })
        ?.code,
    ).toBe("stale_unit");
  });

  it("runs ServingMappingInput in Shadow Mode with Bucket Shift Gate <= 10%", () => {
    expect(BUCKET_SHIFT_GATE_MAX_RATIO).toBe(0.1);
    expect(
      evaluateBucketShiftGate(["M", "M", "L", "S", "M"], ["M", "M", "L", "S", "M"])
        .passed,
    ).toBe(true);

    const failed = evaluateBucketShiftGate(
      ["M", "M", "L", "S", "M"],
      ["L", "M", "L", "S", "M"],
    );
    expect(failed.passed).toBe(false);
    expect(failed.shiftRatio).toBe(0.2);

    const baseline = createDefaultHandCalibrationSession({
      calibrationId: "cal_shadow_base",
      profileLabel: "Base",
      nowIso: T0,
    });
    const report = buildShadowModeReport(baseline, baseline, T1);
    expect(report.shadowMode).toBe(true);
    expect(report.bucketShiftGate.passed).toBe(true);
    expect(report.mappingInput.mappingVersion).toBe("1.0.0");
    expect("cuppedHand" in report.mappingInput.dimensionsMm).toBe(false);
  });

  it("maintains full EN and AR key parity across Batch 3 namespaces", () => {
    const collect = (obj: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        typeof v === "string"
          ? [prefix ? `${prefix}.${k}` : k]
          : v && typeof v === "object"
            ? collect(v as Record<string, unknown>, prefix ? `${prefix}.${k}` : k)
            : [],
      );
    expect(collect(en.handCalibration).sort()).toEqual(
      collect(ar.handCalibration).sort(),
    );
  });
});
