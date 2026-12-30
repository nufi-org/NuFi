import type { TFunction } from "i18next";
import {
  formatFiniteNumber,
  normalizeNumericInput,
  parseClampedNumber,
} from "../components/formControls/inputLifecycle";
import {
  isDayOfWeek,
  normalizeBodyCompositionView,
  normalizeDayEnergy,
  normalizeDayMacros,
  normalizeDayScheduleEntry,
  normalizePendingConflicts,
  normalizeRecommendedSummaryView,
  safeFiniteNumber,
} from "../shared/adapters";
import {
  buildMedicalNoticeViewModel,
  buildStatusOptions,
  formatPendingConflictsBody,
  resolveMedicalNoticeKey,
} from "../shared/medicalNotice";
import { createRevisionGuard } from "../shared/revisionGuard";
import { resolveSummaryMetrics } from "../shared/useNutritionSystemController";
import {
  buildFocusRouteKey,
  resolveLatchedFocusTier,
} from "../shared/nutritionSystemControllerModel";
import { resolveNutritionFocusDestination } from "@/src/utils/navigation/focusTarget";
import {
  SWITCH_THUMB_SIZE,
  SWITCH_TRACK_WIDTH,
  resolveSwitchThumbLeft,
} from "../components/formControls/directionalSwitchModel";
import {
  buildBedtimeBadgeText,
  getPreviousDay,
  isTrainingTier,
} from "../components/schedule/scheduleViewModel";
import {
  buildInsightRows,
  buildRecommendedOutputRows,
} from "../components/recommendedTier/recommendedTierViewModel";
import {
  buildFoodSourcesSummary,
  buildPhysiologySummary,
} from "../components/physiology/physiologyViewModel";

const fakeT = ((key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}:${JSON.stringify(opts)}` : key) as unknown as TFunction;

describe("inputLifecycle pure numeric helpers", () => {
  it("normalizes Arabic-Indic digits, extended Persian digits, and decimal separators", () => {
    expect(normalizeNumericInput("٧٢٫٥")).toBe("72.5");
    expect(normalizeNumericInput("۱۸۰,۲")).toBe("180.2");
    expect(normalizeNumericInput("65,4")).toBe("65.4");
    expect(normalizeNumericInput("  80  ")).toBe("  80  ");
  });

  it("parses empty, negative, clamped, rounded, and invalid inputs safely", () => {
    expect(parseClampedNumber("", { decimal: true, min: 10, max: 100 })).toEqual(
      { kind: "empty", value: null },
    );
    expect(
      parseClampedNumber("   ", { decimal: false, min: 0, max: 10 }),
    ).toEqual({ kind: "empty", value: null });
    expect(
      parseClampedNumber("-5", { decimal: false, min: 0, max: 10 }),
    ).toEqual({ kind: "valid", value: 0 });
    expect(
      parseClampedNumber("150.7", { decimal: false, min: 10, max: 110 }),
    ).toEqual({ kind: "valid", value: 110 });
    expect(
      parseClampedNumber("72.6", { decimal: false, min: 10, max: 110 }),
    ).toEqual({ kind: "valid", value: 73 });
    expect(
      parseClampedNumber("72.6", { decimal: true, min: 10, max: 110 }),
    ).toEqual({ kind: "valid", value: 72.6 });
    expect(parseClampedNumber("abc", { decimal: true })).toEqual({
      kind: "invalid",
    });
    expect(parseClampedNumber("Infinity", { decimal: true })).toEqual({
      kind: "invalid",
    });
  });

  it("formats only finite numbers", () => {
    expect(formatFiniteNumber(42)).toBe("42");
    expect(formatFiniteNumber(NaN)).toBe("");
    expect(formatFiniteNumber(null)).toBe("");
    expect(formatFiniteNumber(undefined)).toBe("");
  });
});

describe("revisionGuard stale-write protection", () => {
  it("accepts only the latest monotonically issued token", () => {
    const guard = createRevisionGuard();
    const t1 = guard.next();
    const t2 = guard.next();
    expect(guard.isLatest(t1)).toBe(false);
    expect(guard.isLatest(t2)).toBe(true);
    guard.invalidate();
    expect(guard.isLatest(t2)).toBe(false);
  });
});

describe("boundary adapters & schema safety", () => {
  it("guards finite numbers and valid days", () => {
    expect(safeFiniteNumber(NaN, 12)).toBe(12);
    expect(safeFiniteNumber(Infinity, 7)).toBe(7);
    expect(safeFiniteNumber(25, 7)).toBe(25);
    expect(isDayOfWeek("saturday")).toBe(true);
    expect(isDayOfWeek("invalid")).toBe(false);
  });

  it("normalizes malformed upstream schedule, energy, macros, and summary payloads", () => {
    const entry = normalizeDayScheduleEntry(
      { exertionTier: undefined, executionLog: { stateTags: undefined } as any },
      "monday",
    );
    expect(entry.day).toBe("monday");
    expect(entry.exertionTier).toBe("rest");
    expect(entry.executionLog.stateTags).toEqual([]);
    expect(entry.executionLog.adherenceStatus).toBe("as_planned");

    expect(normalizeDayEnergy({ totalDayTdeeKcal: NaN })).toEqual({
      relativeWeight: 1,
      adherenceMultiplier: 1,
      totalDayTdeeKcal: 0,
    });
    expect(normalizeDayMacros(null)).toEqual({ targetKcal: 0, carbsGrams: 0 });
    expect(
      normalizeBodyCompositionView({
        lbmKg: NaN,
        medicalConsultationReasons: undefined,
      }),
    ).toEqual({
      lbmKg: 0,
      fmKg: 0,
      waistToHeightRatio: null,
      medicalConsultationRequired: false,
      medicalConsultationReasons: [],
    });

    const summary = normalizeRecommendedSummaryView({
      mifflinBmrKcal: NaN,
      fiberRange: undefined,
      coreMicronutrients: undefined,
    });
    expect(summary.mifflinBmrKcal).toBe(0);
    expect(summary.fiberRange).toEqual({ min: 0, max: 0 });
    expect(summary.coreMicronutrients).toEqual([]);

    expect(
      normalizePendingConflicts([
        null as any,
        { status: "auto_resolved", messageKey: "k1" } as any,
        { status: "needs_confirmation", messageKey: "k2", precedence: 1 } as any,
      ]),
    ).toHaveLength(1);
  });
});

describe("shared medicalNotice & section view models", () => {
  it("builds sex-aware status options and medical notice keys", () => {
    expect(buildStatusOptions("male", fakeT).map((o) => o.value)).toEqual([
      "standard",
      "medical_condition",
    ]);
    expect(buildStatusOptions("female", fakeT).map((o) => o.value)).toContain(
      "pregnant",
    );
    expect(resolveMedicalNoticeKey(true, true)).toBe(
      "nutritionSystem.body.medicalNoticeWithReasons",
    );
    expect(resolveMedicalNoticeKey(true, false)).toBe(
      "nutritionSystem.body.medicalNoticeDeficitOnly",
    );
    expect(resolveMedicalNoticeKey(false, true)).toBe(
      "nutritionSystem.body.medicalNoticeSupplementsOnly",
    );
    expect(resolveMedicalNoticeKey(false, false)).toBe(
      "nutritionSystem.body.medicalNoticeMedicalConditionOnly",
    );

    const vm = buildMedicalNoticeViewModel({
      physiologicalStatus: "pregnant",
      reasons: ["pregnancy"],
      medications: "iron",
      goal: "cut",
      t: fakeT,
    });
    expect(vm.hasReasons).toBe(true);
    expect(vm.body).toContain("nutritionSystem.body.medicalNoticeWithReasons");
    expect(
      formatPendingConflictsBody(
        [{ status: "needs_confirmation", messageKey: "m1", precedence: 1 } as any],
        fakeT,
      ),
    ).toContain("m1");
  });

  it("derives summary metrics, schedule helpers, and section row descriptors", () => {
    expect(
      resolveSummaryMetrics({
        tier: "standard",
        standardBmr: 1600,
        standardTdee: 2200,
        standardTarget: 1900,
        recommendedBmr: 1650,
        recommendedTdee: 2300,
        recommendedTarget: 2000,
        combinedBmr: 1700,
        weeklyTdee: 2400,
        weeklyTarget: 2100,
      }),
    ).toEqual({ bmr: 1600, tdee: 2200, target: 1900 });

    expect(getPreviousDay("saturday")).toBe("friday");
    expect(getPreviousDay("sunday")).toBe("saturday");
    expect(isTrainingTier("moderate")).toBe(true);
    expect(isTrainingTier("light")).toBe(false);

    const badges = buildBedtimeBadgeText({
      customBedtime: null,
      profileBedtime: "23:30",
      cityDefaultBedtime: "23:00",
      t: fakeT,
    });
    expect(badges.sourceBadgeText).toContain("inheritedFromProfile");

    const normalized = normalizeRecommendedSummaryView({
      estimatedWeeklyWeightChangeKg: 0.3,
      lbmEquationUsed: "cunningham",
      waistRiskKey: "healthy",
    });
    const outputs = buildRecommendedOutputRows(normalized, fakeT);
    expect(outputs.energyRows).toHaveLength(8);
    expect(outputs.macroRows).toHaveLength(5);
    expect(outputs.energyRows[7].value.startsWith("+0.3")).toBe(true);

    const insights = buildInsightRows(
      normalized,
      { lbmKg: 58, fmKg: 14, waistToHeightRatio: 0.45 },
      fakeT,
    );
    expect(insights).toHaveLength(5);
    expect(insights[4].isLast).toBe(true);

    expect(
      buildPhysiologySummary({
        hasReasons: false,
        reasonsText: "",
        statusLabel: "Standard",
        t: fakeT,
      }),
    ).toContain("physiologySummaryToggle");
    expect(
      buildFoodSourcesSummary({
        dietaryPattern: "omnivore",
        loggedMl: 1200,
        targetMl: 2500,
        t: fakeT,
      }),
    ).toContain("foodSourcesSummaryToggle");
  });
});

describe("navigation focus latch", () => {
  it("freezes the resolved focus tier once content is ready and re-resolves on new focus params", () => {
    const routeKey = buildFocusRouteKey({
      focusIntent: "daily_targets",
      focusTs: "focus-1",
    });
    const beforeReady = resolveLatchedFocusTier({
      routeKey,
      contentReady: false,
      systemTier: "standard",
      latch: null,
    });
    expect(beforeReady).toEqual({ tier: "standard", nextLatch: null });

    const ready = resolveLatchedFocusTier({
      routeKey,
      contentReady: true,
      systemTier: "recommended",
      latch: null,
    });
    expect(ready.tier).toBe("recommended");
    expect(ready.nextLatch).toEqual({ routeKey, tier: "recommended" });

    const afterTierSwitch = resolveLatchedFocusTier({
      routeKey,
      contentReady: true,
      systemTier: "advanced",
      latch: ready.nextLatch,
    });
    expect(afterTierSwitch.tier).toBe("recommended");
    expect(afterTierSwitch.nextLatch).toBe(ready.nextLatch);
    expect(
      resolveNutritionFocusDestination(
        { focusIntent: "daily_targets", focusTs: "focus-1" },
        afterTierSwitch.tier,
      ).section,
    ).toBe("recommended-outputs");

    const nextRouteKey = buildFocusRouteKey({
      focusIntent: "daily_targets",
      focusTs: "focus-2",
    });
    expect(nextRouteKey).not.toBe(routeKey);
    const nextRoute = resolveLatchedFocusTier({
      routeKey: nextRouteKey,
      contentReady: true,
      systemTier: "advanced",
      latch: afterTierSwitch.nextLatch,
    });
    expect(nextRoute.tier).toBe("advanced");
    expect(
      resolveNutritionFocusDestination(
        { focusIntent: "daily_targets", focusTs: "focus-2" },
        nextRoute.tier,
      ),
    ).toEqual({
      tab: "schedule",
      section: "schedule-day",
      day: undefined,
      expand: undefined,
      nonce: "focus-2",
    });
  });

  it("builds distinct route keys for every focus parameter", () => {
    const base = buildFocusRouteKey({ focusIntent: "daily_targets" });
    expect(buildFocusRouteKey({ focusIntent: ["daily_targets"] })).toBe(base);
    expect(buildFocusRouteKey({ focusIntent: "day_schedule" })).not.toBe(base);
    expect(buildFocusRouteKey({ focusDay: "monday" })).not.toBe(
      buildFocusRouteKey({ focusDay: "tuesday" }),
    );
    expect(buildFocusRouteKey({ focusTs: "n1" })).not.toBe(
      buildFocusRouteKey({ focusTs: "n2" }),
    );
  });
});

describe("directional switch model", () => {
  it("keeps the thumb inside the track and mirrors travel between LTR and RTL", () => {
    const maxLeft = SWITCH_TRACK_WIDTH - SWITCH_THUMB_SIZE;
    expect(maxLeft).toBeGreaterThan(0);
    expect(resolveSwitchThumbLeft({ value: false, isRTL: false })).toBe(0);
    expect(resolveSwitchThumbLeft({ value: true, isRTL: false })).toBe(maxLeft);
    expect(resolveSwitchThumbLeft({ value: false, isRTL: true })).toBe(maxLeft);
    expect(resolveSwitchThumbLeft({ value: true, isRTL: true })).toBe(0);
    for (const isRTL of [false, true]) {
      for (const value of [false, true]) {
        const left = resolveSwitchThumbLeft({ value, isRTL });
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left + SWITCH_THUMB_SIZE).toBeLessThanOrEqual(SWITCH_TRACK_WIDTH);
      }
    }
  });
});
