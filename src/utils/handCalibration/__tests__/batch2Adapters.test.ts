import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import {
  INTERACTION_DEFAULTS,
  ISO_ID1_CARD,
  applyScreenCalibrationUpdate,
  canExportAsMultiProfileReference,
  clearHandCalibrationStorage,
  computeCardFitToleranceMm,
  computeCardTemplateRenderSize,
  computePalmBoundsFromPoints,
  computeThumbTipNudge,
  createCardTouchSession,
  createDefaultHandCalibrationSession,
  estimatePxPerMmFromCardPoints,
  extractCoalescedSampleCount,
  handleCardPointerCancel,
  handleCardPointerDown,
  handleCardPointerMove,
  handleCardPointerUp,
  loadHandCalibrationSession,
  runCalibrationSelfDiagnostics,
  saveHandCalibrationSession,
  shouldUseSplitMode,
  switchToTemplatePreservingDraft,
  tuneCardWidthByMm,
  updateSessionPalmMetric,
  type HandCalibrationStorageDriver,
} from "../index";

const T0 = "2026-12-20T10:00:00.000Z";
const T1 = "2026-12-21T10:00:00.000Z";

const createMemoryDriver = (): HandCalibrationStorageDriver & {
  raw: string | null;
} => {
  const box: { raw: string | null } = { raw: null };
  return {
    get raw() {
      return box.raw;
    },
    set raw(val: string | null) {
      box.raw = val;
    },
    getItem: () => box.raw,
    setItem: (value: string) => {
      box.raw = value;
    },
    removeItem: () => {
      box.raw = null;
    },
  };
};

describe("Hand Calibration Batch 2 — Adapters, Touch, Measurements & Diagnostics", () => {
  describe("Storage adapter & non_standard_card temporary guard", () => {
    it("round-trips valid session, isolates corrupt JSON, and recovers partial block", () => {
      const driver = createMemoryDriver();
      const base = createDefaultHandCalibrationSession({
        calibrationId: "cal_b2_001",
        profileLabel: "Batch 2 Profile",
        nowIso: T0,
      });

      const saveRes = saveHandCalibrationSession(driver, base, [], { nowIso: T0 });
      expect(saveRes.saved).toBe(true);
      expect(saveRes.storageErrorCode).toBe("NONE");
      expect(saveRes.history).toHaveLength(1);

      const loaded = loadHandCalibrationSession(driver, { nowIso: T1 });
      expect(loaded.status).toBe("ok");
      expect(loaded.session.calibrationId).toBe("cal_b2_001");

      // Corrupt JSON falls back safely without throwing
      driver.raw = "{broken-json";
      const corrupt = loadHandCalibrationSession(driver, { nowIso: T1 });
      expect(corrupt.storageErrorCode).toBe("CORRUPT_JSON");
      expect(corrupt.session.state).toBe("partial_recovery");

      // Clear works cleanly
      expect(clearHandCalibrationStorage(driver)).toEqual({
        cleared: true,
        storageErrorCode: "NONE",
      });
    });

    it("classifies quota and read errors without throwing", () => {
      const quotaDriver: HandCalibrationStorageDriver = {
        getItem: () => {
          throw new Error("read fail");
        },
        setItem: () => {
          throw new Error("QuotaExceededError: storage full");
        },
        removeItem: () => {
          throw new Error("remove fail");
        },
      };

      const base = createDefaultHandCalibrationSession({
        calibrationId: "cal_b2_err",
        profileLabel: "Err Test",
        nowIso: T0,
      });
      expect(loadHandCalibrationSession(quotaDriver, { nowIso: T0 }).storageErrorCode).toBe(
        "READ_FAILED",
      );
      expect(saveHandCalibrationSession(quotaDriver, base, []).storageErrorCode).toBe(
        "QUOTA_EXCEEDED",
      );
    });

    it("keeps non_standard_card temporary and excludes it from multi-profile history", () => {
      const driver = createMemoryDriver();
      const base = createDefaultHandCalibrationSession({
        calibrationId: "cal_temp_001",
        profileLabel: "Temp Test",
        nowIso: T0,
      });
      const tempSession = applyScreenCalibrationUpdate(
        base,
        { method: "non_standard_card" },
        T1,
      );

      expect(canExportAsMultiProfileReference(base)).toBe(true);
      expect(canExportAsMultiProfileReference(tempSession)).toBe(false);

      const saved = saveHandCalibrationSession(driver, tempSession, [], {
        nowIso: T1,
      });
      expect(saved.saved).toBe(true);
      expect(saved.history).toHaveLength(0);
    });
  });

  describe("Single-pointer card_touch session (dwellMs=450, cooldown=600, edgeBowFlag)", () => {
    it("enforces defaults, single pointerId, dwellMs, cooldown, and cancelReason", () => {
      expect(INTERACTION_DEFAULTS.dwellMs).toBe(450);
      expect(INTERACTION_DEFAULTS.cooldownMs).toBe(600);

      let state = createCardTouchSession();
      // Start TL corner with pointer 1
      state = handleCardPointerDown(state, {
        pointerId: 1,
        xPx: 20,
        yPx: 20,
        surfaceWidthPx: 320,
        surfaceHeightPx: 200,
        nowMs: 1000,
        coalescedCount: extractCoalescedSampleCount({
          getCoalescedEvents: () => [{}, {}, {}],
        }),
      });
      expect(state.activePointerId).toBe(1);
      expect(state.pendingClassification).toBe("corner_tl");
      expect(state.coalescedSampleCount).toBe(3);

      // Second concurrent pointer cancels with multi_pointer and starts cooldown
      state = handleCardPointerDown(state, {
        pointerId: 2,
        xPx: 300,
        yPx: 20,
        surfaceWidthPx: 320,
        surfaceHeightPx: 200,
        nowMs: 1100,
      });
      expect(state.cancelReason).toBe("multi_pointer");
      expect(state.activePointerId).toBeNull();
      expect(state.cooldownUntilMs).toBe(1100 + 600);

      // During cooldown, new pointer is rejected with cooldown_active
      state = handleCardPointerDown(state, {
        pointerId: 3,
        xPx: 20,
        yPx: 20,
        surfaceWidthPx: 320,
        surfaceHeightPx: 200,
        nowMs: 1400,
      });
      expect(state.cancelReason).toBe("cooldown_active");

      // After cooldown, early release triggers dwell_incomplete
      state = handleCardPointerDown(state, {
        pointerId: 4,
        xPx: 20,
        yPx: 20,
        surfaceWidthPx: 320,
        surfaceHeightPx: 200,
        nowMs: 2000,
      });
      state = handleCardPointerUp(state, {
        pointerId: 4,
        xPx: 20,
        yPx: 20,
        surfaceWidthPx: 320,
        surfaceHeightPx: 200,
        nowMs: 2200,
      });
      expect(state.cancelReason).toBe("dwell_incomplete");
      expect(state.classifiedPoints.corner_tl).toBeUndefined();

      // Proper hold >= 450 ms captures all 4 corners and detects pxPerMm
      const corners = [
        { xPx: 30, yPx: 30, t: 3000 },
        { xPx: 286.8, yPx: 30, t: 4500 },
        { xPx: 286.8, yPx: 191.94, t: 6000 },
        { xPx: 30, yPx: 191.94, t: 7500 },
      ];
      corners.forEach((c, idx) => {
        state = handleCardPointerDown(state, {
          pointerId: 10 + idx,
          xPx: c.xPx,
          yPx: c.yPx,
          surfaceWidthPx: 320,
          surfaceHeightPx: 220,
          nowMs: c.t,
        });
        state = handleCardPointerMove(state, {
          pointerId: 10 + idx,
          xPx: c.xPx,
          yPx: c.yPx,
          surfaceWidthPx: 320,
          surfaceHeightPx: 220,
          nowMs: c.t + 250,
        });
        expect(state.dwellProgress).toBeGreaterThan(0.5);
        state = handleCardPointerUp(state, {
          pointerId: 10 + idx,
          xPx: c.xPx,
          yPx: c.yPx,
          surfaceWidthPx: 320,
          surfaceHeightPx: 220,
          nowMs: c.t + 460,
        });
      });

      const estimated = estimatePxPerMmFromCardPoints(state.classifiedPoints, 0);
      expect(estimated).not.toBeNull();
      expect(estimated?.pxPerMmX).toBeCloseTo(3.0, 2);
      expect(estimated?.pxPerMmY).toBeCloseTo(3.0, 2);

      // Edge probe deviating sharply sets edgeBowFlag
      state = handleCardPointerDown(state, {
        pointerId: 20,
        xPx: 160,
        yPx: 18,
        surfaceWidthPx: 320,
        surfaceHeightPx: 220,
        nowMs: 9000,
      });
      state = handleCardPointerUp(state, {
        pointerId: 20,
        xPx: 160,
        yPx: 18,
        surfaceWidthPx: 320,
        surfaceHeightPx: 220,
        nowMs: 9500,
      });
      expect(state.edgeBowFlag).toBe(true);
      expect(state.cancelReason).toBe("edge_bow");

      // pointer_cancel resets active pointer
      state = handleCardPointerCancel(state, "pointer_leave", 10500);
      expect(state.cancelReason).toBe("pointer_leave");
      expect(state.activePointerId).toBeNull();

      // Dynamic tolerance increases with edgeBowFlag and unlocked pivot
      const tightTol = computeCardFitToleranceMm({
        pxPerMmX: 6,
        pxPerMmY: 6,
        orientationDeg: 0,
        pivotLock: true,
        edgeBowFlag: false,
      });
      const wideTol = computeCardFitToleranceMm({
        pxPerMmX: 6,
        pxPerMmY: 6,
        orientationDeg: 90,
        pivotLock: false,
        edgeBowFlag: true,
      });
      expect(wideTol).toBeGreaterThan(tightTol);
    });
  });

  describe("Card template, switch-to-template, measurement steps & split mode", () => {
    it("computes ISO ID-1 template dimensions, ±0.5 mm fine tune, and instant switch-to-template", () => {
      expect(ISO_ID1_CARD.widthMm).toBe(85.6);
      expect(ISO_ID1_CARD.heightMm).toBe(53.98);
      expect(ISO_ID1_CARD.cornerRadiusMinMm).toBe(2.88);
      expect(ISO_ID1_CARD.cornerRadiusMaxMm).toBe(3.48);

      const render = computeCardTemplateRenderSize({
        pxPerMmX: 6,
        pxPerMmY: 6,
        orientationDeg: 0,
        cardScale: 1,
        aspectLock: true,
        maxWidthPx: 400,
        maxHeightPx: 300,
      });
      expect(render.widthMm).toBe(85.6);
      expect(render.heightMm).toBe(53.98);
      expect(render.cornerRadiusPx).toBeGreaterThan(0);

      let session = createDefaultHandCalibrationSession({
        calibrationId: "cal_tpl_001",
        profileLabel: "Template Test",
        nowIso: T0,
      });
      session = applyScreenCalibrationUpdate(
        session,
        { method: "card_touch", browserZoom: 1.2 },
        T0,
      );
      session = updateSessionPalmMetric(session, { widthMm: 88 }, T0);

      // Switching to template preserves palm draft and browserZoom isolation
      const switched = switchToTemplatePreservingDraft(session, T1);
      expect(switched.screenCalibration.method).toBe("card_template");
      expect(switched.handMetrics.palm.widthMm).toBe(88);
      expect(switched.screenCalibration.browserZoom).toBe(1.2);

      // Fine-tuning card by +0.5 mm changes cardScale without touching browserZoom
      const tuned = tuneCardWidthByMm(switched, 0.5, true, T1);
      expect(tuned.screenCalibration.cardScale).toBeGreaterThan(
        switched.screenCalibration.cardScale,
      );
      expect(tuned.screenCalibration.browserZoom).toBe(1.2);
    });

    it("requires min 3 palm points, nudges thumb tips with Arrow/Shift, and detects split mode", () => {
      expect(
        computePalmBoundsFromPoints([
          { xMm: 0, yMm: 0 },
          { xMm: 80, yMm: 0 },
        ]),
      ).toBeNull();

      const bounds = computePalmBoundsFromPoints([
        { xMm: 10, yMm: 10 },
        { xMm: 92, yMm: 15 },
        { xMm: 50, yMm: 112 },
      ]);
      expect(bounds).toEqual({ widthMm: 82, lengthMm: 102, areaMm2: 8364 });

      expect(computeThumbTipNudge(58, "ArrowRight", false)).toBe(59);
      expect(computeThumbTipNudge(58, "ArrowLeft", false)).toBe(57);
      expect(computeThumbTipNudge(58, "ArrowUp", true)).toBe(58.25);
      expect(computeThumbTipNudge(58, "ArrowDown", true)).toBe(57.75);

      expect(shouldUseSplitMode(375, 667)).toBe(true);
      expect(shouldUseSplitMode(1280, 800)).toBe(false);
    });
  });

  describe("Self-diagnostics & EN/AR i18n parity", () => {
    it("runs all 8 self-diagnostics checks accurately", () => {
      const session = createDefaultHandCalibrationSession({
        calibrationId: "cal_diag_001",
        profileLabel: "Diag Profile",
        nowIso: T0,
      });
      const items = runCalibrationSelfDiagnostics(session, T1);
      expect(items).toHaveLength(8);
      expect(items.find((i) => i.code === "block_checksums")?.status).toBe("pass");
      expect(items.find((i) => i.code === "cupped_hand_cap")?.status).toBe("pass");
      expect(items.find((i) => i.code === "browser_zoom_isolation")?.status).toBe(
        "pass",
      );

      const drifted = applyScreenCalibrationUpdate(
        session,
        { driftRatio: 0.09 },
        T1,
      );
      const driftedDiag = runCalibrationSelfDiagnostics(drifted, T1);
      expect(driftedDiag.find((i) => i.code === "drift_ratio")?.status).toBe(
        "fail",
      );
    });

    it("provides matching non-empty handCalibration translation keys in en and ar", () => {
      const collectStrings = (obj: Record<string, unknown>, prefix = ""): Record<string, string> => {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(obj)) {
          const path = prefix ? `${prefix}.${k}` : k;
          if (typeof v === "string") {
            out[path] = v;
          } else if (v && typeof v === "object") {
            Object.assign(out, collectStrings(v as Record<string, unknown>, path));
          }
        }
        return out;
      };

      const enKeys = collectStrings(en.handCalibration);
      const arKeys = collectStrings(ar.handCalibration);
      expect(Object.keys(enKeys).sort()).toEqual(Object.keys(arKeys).sort());
      for (const [k, v] of Object.entries(enKeys)) {
        expect(v.trim().length).toBeGreaterThan(0);
        expect(arKeys[k].trim().length).toBeGreaterThan(0);
      }
    });
  });
});
