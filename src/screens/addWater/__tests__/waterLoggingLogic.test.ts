import {
  DEFAULT_VESSEL_ID,
  EXTREME_OVERFLOW_THRESHOLD_ML,
  OVERFLOW_COOLDOWN_MS,
  buildInitialCarouselOrder,
  clampVesselCapacity,
  computeSaveCooldownState,
  createDefaultVesselList,
  formatVolumeLabel,
  formatVolumeNumber,
  getDemoteMarginMl,
  getHysteresisBoundaryState,
  getPromoteMarginMl,
  getScaleTicks,
  isExtremeOverflow,
  mlToDisplayOz,
  ozToMl,
  parseManualWaterInput,
  recordSessionLoggedVessel,
  resetSessionWaterMemory,
  resolveAutoSwapForVolume,
  resolveInitialHeroVesselId,
  resolveOrderedVesselLayout,
  shouldUpdateLastValidSnapshot,
  swapSideVesselWithHero,
} from "../waterLoggingLogic";

describe("waterLoggingLogic", () => {
  afterEach(() => {
    resetSessionWaterMemory();
  });

  it("defines all 7 everyday vessels with editable bounds and stable IDs", () => {
    const vessels = createDefaultVesselList();
    expect(vessels.map((v) => v.id)).toEqual([
      "small_glass",
      "standard_glass",
      "ceramic_mug",
      "tumbler",
      "sports_bottle",
      "liter_bottle",
      "pitcher",
    ]);

    expect(vessels.find((v) => v.id === "small_glass")?.minCapacityMl).toBe(100);
    expect(vessels.find((v) => v.id === "small_glass")?.maxCapacityMl).toBe(150);
    expect(vessels.find((v) => v.id === "standard_glass")?.minCapacityMl).toBe(200);
    expect(vessels.find((v) => v.id === "standard_glass")?.maxCapacityMl).toBe(250);
    expect(vessels.find((v) => v.id === "ceramic_mug")?.minCapacityMl).toBe(300);
    expect(vessels.find((v) => v.id === "ceramic_mug")?.maxCapacityMl).toBe(350);
    expect(vessels.find((v) => v.id === "tumbler")?.minCapacityMl).toBe(450);
    expect(vessels.find((v) => v.id === "tumbler")?.maxCapacityMl).toBe(500);
    expect(vessels.find((v) => v.id === "sports_bottle")?.minCapacityMl).toBe(600);
    expect(vessels.find((v) => v.id === "sports_bottle")?.maxCapacityMl).toBe(750);
    expect(vessels.find((v) => v.id === "liter_bottle")?.defaultCapacityMl).toBe(1000);
    expect(vessels.find((v) => v.id === "pitcher")?.minCapacityMl).toBe(1500);
    expect(vessels.find((v) => v.id === "pitcher")?.maxCapacityMl).toBe(2000);

    const small = vessels[0];
    expect(clampVesselCapacity(small, 50)).toBe(100);
    expect(clampVesselCapacity(small, 140)).toBe(140);
    expect(clampVesselCapacity(small, 999)).toBe(150);
  });

  it("keeps ml canonical and avoids overflow threshold jitter across ml/oz switches", () => {
    expect(EXTREME_OVERFLOW_THRESHOLD_ML).toBe(2500);
    expect(isExtremeOverflow(2500)).toBe(false);
    expect(isExtremeOverflow(2501)).toBe(true);

    // Converting 2500 ml to display oz (84.5) must NOT trigger or mutate canonical ml
    const displayOzAtLimit = mlToDisplayOz(2500);
    expect(displayOzAtLimit).toBe(84.5);
    expect(isExtremeOverflow(2500)).toBe(false);

    // 2501 ml stays overflow even though oz rounds closely
    expect(mlToDisplayOz(2501)).toBe(84.6);
    expect(isExtremeOverflow(2501)).toBe(true);

    // Standard oz -> ml conversion
    expect(ozToMl(8)).toBe(237);
    expect(formatVolumeNumber(250, "ml")).toBe("250");
    expect(formatVolumeNumber(250, "oz")).toBe("8.5");

    // RTL wraps digits+unit with LTR isolate for clean bidirectional display
    expect(formatVolumeLabel(250, "ml", "مل", true)).toContain("\u2066250 مل\u2069");
    expect(formatVolumeLabel(250, "ml", "ml", false)).toBe("250 ml");
  });

  it("validates manual input strictly and supports Arabic-Indic digits", () => {
    expect(parseManualWaterInput("", "ml")).toEqual({ ok: false, error: "empty" });
    expect(parseManualWaterInput("abc", "ml")).toEqual({ ok: false, error: "invalid" });
    expect(parseManualWaterInput("NaN", "ml")).toEqual({ ok: false, error: "invalid" });
    expect(parseManualWaterInput("0", "ml")).toEqual({ ok: false, error: "nonPositive" });
    expect(parseManualWaterInput("-120", "ml")).toEqual({ ok: false, error: "nonPositive" });
    expect(parseManualWaterInput("350", "ml")).toEqual({ ok: true, ml: 350 });
    expect(parseManualWaterInput("٣٥٠", "ml")).toEqual({ ok: true, ml: 350 });
    expect(parseManualWaterInput("10.5", "oz")).toEqual({ ok: true, ml: 311 });
    expect(parseManualWaterInput("١٠٫٥", "oz")).toEqual({ ok: true, ml: 311 });
  });

  it("prefers the most recent session-logged vessel without mutating presets", () => {
    const vessels = createDefaultVesselList();
    expect(resolveInitialHeroVesselId(vessels)).toBe(DEFAULT_VESSEL_ID);

    recordSessionLoggedVessel("sports_bottle");
    expect(resolveInitialHeroVesselId(vessels)).toBe("sports_bottle");

    resetSessionWaterMemory();
    expect(resolveInitialHeroVesselId(vessels)).toBe(DEFAULT_VESSEL_ID);
  });

  it("orders side presets descending-to-ascending from start edge, placing odd extra on start side, and mirrors on RTL", () => {
    const vessels = createDefaultVesselList();
    const order = buildInitialCarouselOrder(vessels, "standard_glass");

    // Side vessels sorted asc: small_glass(125), ceramic_mug(330), tumbler(480), sports_bottle(700), liter_bottle(1000), pitcher(1750)
    expect(order.startIds).toEqual(["tumbler", "ceramic_mug", "small_glass"]);
    expect(order.heroId).toBe("standard_glass");
    expect(order.endIds).toEqual(["sports_bottle", "liter_bottle", "pitcher"]);

    const ltr = resolveOrderedVesselLayout(vessels, order, false);
    const rtl = resolveOrderedVesselLayout(vessels, order, true);

    expect(ltr.visualOrder.map((v) => v.id)).toEqual([
      "tumbler",
      "ceramic_mug",
      "small_glass",
      "standard_glass",
      "sports_bottle",
      "liter_bottle",
      "pitcher",
    ]);
    // RTL mirrors visual left/right strictly without altering capacities or IDs
    expect(rtl.visualOrder.map((v) => v.id)).toEqual([
      "pitcher",
      "liter_bottle",
      "sports_bottle",
      "standard_glass",
      "small_glass",
      "ceramic_mug",
      "tumbler",
    ]);
    expect(rtl.visualOrder.map((v) => v.capacityMl)).toEqual(
      [...ltr.visualOrder].reverse().map((v) => v.capacityMl),
    );

    // Odd count of side vessels (6 total vessels -> 5 side vessels -> 3 start, 2 end)
    const oddVessels = vessels.slice(0, 6);
    const oddOrder = buildInitialCarouselOrder(oddVessels, "standard_glass");
    expect(oddOrder.startIds).toHaveLength(3);
    expect(oddOrder.endIds).toHaveLength(2);
  });

  it("swaps tapped side vessel into center hero while moving previous hero into tapped slot", () => {
    const vessels = createDefaultVesselList();
    const initial = buildInitialCarouselOrder(vessels, "standard_glass");
    const tappedId = "sports_bottle";
    const tappedIndex = initial.endIds.indexOf(tappedId);

    const swapped = swapSideVesselWithHero(initial, tappedId);
    expect(swapped.heroId).toBe("sports_bottle");
    expect(swapped.endIds[tappedIndex]).toBe("standard_glass");
    expect(swapped.startIds).toEqual(initial.startIds);
  });

  it("applies hysteresis dead-band for drag auto-promote and strong drag-down auto-demote", () => {
    const vessels = createDefaultVesselList();
    const glassCap = 250;
    const promoteMargin = getPromoteMarginMl(glassCap);
    expect(promoteMargin).toBeGreaterThanOrEqual(15);

    // Just above capacity but inside dead-band -> NO jittery swap
    const nearRim = resolveAutoSwapForVolume({
      volumeMl: glassCap + promoteMargin - 1,
      currentVesselId: "standard_glass",
      vessels,
      source: "drag",
    });
    expect(nearRim).toEqual({ nextVesselId: "standard_glass", reason: null });

    // Clearly beyond dead-band -> auto-promote upward
    const pastRim = resolveAutoSwapForVolume({
      volumeMl: glassCap + promoteMargin + 1,
      currentVesselId: "standard_glass",
      vessels,
      source: "drag",
    });
    expect(pastRim).toEqual({ nextVesselId: "ceramic_mug", reason: "drag_up" });

    // Soft downward adjustment stays on ceramic_mug
    const softDown = resolveAutoSwapForVolume({
      volumeMl: 180,
      currentVesselId: "ceramic_mug",
      vessels,
      source: "drag",
      isStrongDownDrag: false,
    });
    expect(softDown).toEqual({ nextVesselId: "ceramic_mug", reason: null });

    // Strong downward drag past smaller vessel's demote dead-band -> auto-demote
    const demoteMargin = getDemoteMarginMl(glassCap);
    const strongDown = resolveAutoSwapForVolume({
      volumeMl: glassCap - demoteMargin,
      currentVesselId: "ceramic_mug",
      vessels,
      source: "drag",
      isStrongDownDrag: true,
    });
    expect(strongDown).toEqual({
      nextVesselId: "standard_glass",
      reason: "drag_down",
    });

    // Manual entry auto-promotes immediately without waiting for drag dead-band
    const manualPromote = resolveAutoSwapForVolume({
      volumeMl: 500,
      currentVesselId: "standard_glass",
      vessels,
      source: "manual",
    });
    expect(manualPromote).toEqual({ nextVesselId: "sports_bottle", reason: "manual" });

    // Boundary states
    expect(getHysteresisBoundaryState(260, vessels[1], vessels)).toBe("near_promote");
    expect(getHysteresisBoundaryState(235, vessels[2], vessels)).toBe("near_demote");
    expect(getHysteresisBoundaryState(2501, vessels[1], vessels)).toBe("overflow");
  });

  it("updates scale ticks dynamically per vessel and unit", () => {
    const mlTicks = getScaleTicks(1000, "ml", "ml", false);
    expect(mlTicks.map((t) => t.displayValue)).toEqual([
      "0",
      "250",
      "500",
      "750",
      "1000",
    ]);

    const ozTicks = getScaleTicks(1000, "oz", "oz", false);
    expect(ozTicks[4].displayValue).toBe("33.8");
  });

  it("protects last valid snapshot from invalid, zero, negative, and >2500 ml entries", () => {
    expect(shouldUpdateLastValidSnapshot(NaN)).toBe(false);
    expect(shouldUpdateLastValidSnapshot(0)).toBe(false);
    expect(shouldUpdateLastValidSnapshot(-20)).toBe(false);
    expect(shouldUpdateLastValidSnapshot(2501)).toBe(false);
    expect(shouldUpdateLastValidSnapshot(250)).toBe(true);
    expect(shouldUpdateLastValidSnapshot(2500)).toBe(true);
  });

  it("computes deterministic overflow cooldown state", () => {
    const start = 1000;
    expect(computeSaveCooldownState(null, start)).toEqual({
      active: false,
      remainingMs: 0,
      totalMs: OVERFLOW_COOLDOWN_MS,
    });
    expect(computeSaveCooldownState(start, start + 1500)).toEqual({
      active: true,
      remainingMs: 3000,
      totalMs: OVERFLOW_COOLDOWN_MS,
    });
    expect(computeSaveCooldownState(start, start + OVERFLOW_COOLDOWN_MS)).toEqual({
      active: false,
      remainingMs: 0,
      totalMs: OVERFLOW_COOLDOWN_MS,
    });
  });
});
