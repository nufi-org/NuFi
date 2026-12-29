import {
  createDefaultHandCalibrationSession,
  getHandMetricsForSide,
  hasSecondaryHandMetrics,
  resolveActiveMetricsForHand,
  updateSessionSecondaryHandMetrics,
} from "../index";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-05T10:00:00.000Z";

const createSession = () =>
  createDefaultHandCalibrationSession({
    calibrationId: "cal_active_metrics",
    profileLabel: "Active",
    nowIso: T0,
  });

describe("resolveActiveMetricsForHand", () => {
  it("returns dominant metrics by default", () => {
    const session = createSession();
    const resolved = resolveActiveMetricsForHand(session);
    expect(resolved.activeHand).toBe("dominant");
    expect(resolved.useSecondary).toBe(false);
    expect(resolved.secondaryAvailable).toBe(false);
    expect(resolved.palm).toBe(session.handMetrics.palm);
    expect(resolved.fist).toBe(session.handMetrics.fist);
  });

  it("falls back to dominant when secondary is requested but absent", () => {
    const session = createSession();
    const resolved = resolveActiveMetricsForHand(session, "secondary", {
      secondaryConfirmed: true,
    });
    expect(resolved.activeHand).toBe("dominant");
    expect(resolved.useSecondary).toBe(false);
    expect(resolved.secondaryAvailable).toBe(false);
    expect(resolved.palm).toBe(session.handMetrics.palm);
  });

  it("treats an empty secondary object as unavailable", () => {
    const session = updateSessionSecondaryHandMetrics(createSession(), {}, T1);
    expect(hasSecondaryHandMetrics(session.handMetrics.secondaryHandMetrics)).toBe(false);
    const resolved = resolveActiveMetricsForHand(session, "secondary");
    expect(resolved.secondaryAvailable).toBe(false);
    expect(resolved.useSecondary).toBe(false);
    expect(resolved.activeHand).toBe("dominant");
  });

  it("requires confirmation before switching to secondary metrics", () => {
    const base = createSession();
    const secondaryPalm = {
      ...base.handMetrics.palm,
      widthMm: 96,
      lengthMm: 116,
      areaMm2: 96 * 116,
    };
    const session = updateSessionSecondaryHandMetrics(
      base,
      { palm: secondaryPalm },
      T1,
    );

    const unconfirmed = resolveActiveMetricsForHand(session, "secondary", {
      secondaryConfirmed: false,
    });
    expect(unconfirmed.activeHand).toBe("dominant");
    expect(unconfirmed.useSecondary).toBe(false);
    expect(unconfirmed.secondaryAvailable).toBe(true);
    expect(unconfirmed.palm).toBe(base.handMetrics.palm);

    const confirmed = resolveActiveMetricsForHand(session, "secondary", {
      secondaryConfirmed: true,
    });
    expect(confirmed.activeHand).toBe("secondary");
    expect(confirmed.useSecondary).toBe(true);
    expect(confirmed.palm).toBe(secondaryPalm);
    // Missing secondary metrics still fall back per metric to dominant.
    expect(confirmed.fist).toBe(session.handMetrics.fist);
    expect(confirmed.thumb).toBe(session.handMetrics.thumb);
    expect(confirmed.cuppedHand).toBe(session.handMetrics.cuppedHand);
  });

  it("keeps getHandMetricsForSide resolving secondary metrics without explicit confirmation", () => {
    const base = createSession();
    const secondaryFist = {
      ...base.handMetrics.fist,
      widthMm: 64,
      lengthMm: 74,
      areaMm2: 64 * 74,
    };
    const session = updateSessionSecondaryHandMetrics(base, { fist: secondaryFist }, T1);

    const metrics = getHandMetricsForSide(session, "secondary");
    expect(metrics.fist).toBe(secondaryFist);
    expect(metrics.palm).toBe(session.handMetrics.palm);

    const dominant = getHandMetricsForSide(session, "dominant");
    expect(dominant.fist).toBe(session.handMetrics.fist);
  });
});
