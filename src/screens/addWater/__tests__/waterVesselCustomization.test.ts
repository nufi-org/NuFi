import { createDefaultVesselList } from "../waterLoggingLogic";
import {
  CUSTOM_CAPACITY_MAX_ML,
  CUSTOM_CAPACITY_MIN_ML,
  SHAPE_BOUNDS,
  applyHandleDragToShape,
  buildVesselSvgGeometry,
  clampCustomVesselCapacity,
  clampVesselShape,
  clearWaterVesselPreferences,
  createCustomVesselId,
  createEmptyVesselPreferences,
  getDefaultVesselShape,
  getVesselHandlePositions,
  isShapeCustomized,
  loadWaterVesselPreferences,
  recordValidCommittedVesselLog,
  resolveFrequentValidVesselId,
  resolveStartingHeroVessel,
  saveWaterVesselPreferences,
  toCustomVesselPreset,
} from "../waterVesselCustomization";

describe("waterVesselCustomization", () => {
  beforeEach(() => {
    clearWaterVesselPreferences();
  });

  afterEach(() => {
    clearWaterVesselPreferences();
  });

  it("clamps vessel contour shapes safely within clipping bounds", () => {
    const clampedLow = clampVesselShape(
      {
        topWidthPct: 5,
        waistWidthPct: 1,
        baseWidthPct: -10,
        heightPct: 10,
        handleSide: "start",
        hasLid: true,
        hasStraw: true,
        hasSpout: true,
      },
      "standard_glass",
    );
    expect(clampedLow.baseTemplateId).toBe("standard_glass");
    expect(clampedLow.topWidthPct).toBe(SHAPE_BOUNDS.topWidthPct.min);
    expect(clampedLow.waistWidthPct).toBe(SHAPE_BOUNDS.waistWidthPct.min);
    expect(clampedLow.baseWidthPct).toBe(SHAPE_BOUNDS.baseWidthPct.min);
    expect(clampedLow.heightPct).toBe(SHAPE_BOUNDS.heightPct.min);

    const clampedHigh = clampVesselShape(
      {
        topWidthPct: 220,
        waistWidthPct: 180,
        baseWidthPct: 190,
        heightPct: 150,
      },
      "pitcher",
    );
    expect(clampedHigh.topWidthPct).toBe(SHAPE_BOUNDS.topWidthPct.max);
    expect(clampedHigh.waistWidthPct).toBe(SHAPE_BOUNDS.waistWidthPct.max);
    expect(clampedHigh.baseWidthPct).toBe(SHAPE_BOUNDS.baseWidthPct.max);
    expect(clampedHigh.heightPct).toBe(SHAPE_BOUNDS.heightPct.max);

    expect(
      isShapeCustomized(getDefaultVesselShape("standard_glass"), "standard_glass"),
    ).toBe(false);
    expect(isShapeCustomized(clampedLow, "standard_glass")).toBe(true);
  });

  it("builds valid SVG geometry and mirrors handles/spouts cleanly for RTL", () => {
    const mugShape = getDefaultVesselShape("ceramic_mug");
    const ltrGeo = buildVesselSvgGeometry(mugShape, false);
    const rtlGeo = buildVesselSvgGeometry(mugShape, true);

    expect(ltrGeo.body).toContain("M ");
    expect(ltrGeo.body).toContain("Z");
    expect(ltrGeo.fillTopY).toBeLessThan(ltrGeo.fillBottomY);
    expect(ltrGeo.detail.length).toBeGreaterThan(0);
    expect(rtlGeo.detail.length).toBeGreaterThan(0);
    // Handle side mirrors horizontally between LTR and RTL
    expect(ltrGeo.detail).not.toBe(rtlGeo.detail);

    const fullAccents = clampVesselShape(
      {
        topWidthPct: 80,
        waistWidthPct: 60,
        baseWidthPct: 70,
        heightPct: 90,
        handleSide: "end",
        hasLid: true,
        hasStraw: true,
        hasSpout: true,
      },
      "tumbler",
    );
    const geo = buildVesselSvgGeometry(fullAccents, false);
    expect(geo.detail.length).toBeGreaterThan(20);
    expect(geo.fillTopY).toBeGreaterThanOrEqual(0);
    expect(geo.fillBottomY).toBeLessThanOrEqual(100);
  });

  it("clamps custom capacities within safe bounds", () => {
    expect(clampCustomVesselCapacity(10, 250)).toBe(CUSTOM_CAPACITY_MIN_ML);
    expect(clampCustomVesselCapacity(5000, 250)).toBe(CUSTOM_CAPACITY_MAX_ML);
    expect(clampCustomVesselCapacity(420, 250)).toBe(420);
    expect(clampCustomVesselCapacity(NaN, 250)).toBe(250);
    expect(clampCustomVesselCapacity(-100, 250)).toBe(250);
  });

  it("persists and reloads capacities, shapes, custom cups, pins, and log counts locally", () => {
    const customShape = clampVesselShape(
      { topWidthPct: 82, hasStraw: true, hasLid: true },
      "standard_glass",
    );
    const customId = createCustomVesselId();
    const customCup = {
      id: customId,
      baseTemplateId: "standard_glass" as const,
      name: "Desk glass",
      capacityMl: 420,
      shape: customShape,
    };
    saveWaterVesselPreferences({
      capacityOverrides: { standard_glass: 400 },
      shapeOverrides: { standard_glass: customShape },
      customVessels: [customCup],
      pinnedVesselId: customId,
      validLogCounts: { [customId]: 3, ceramic_mug: 5 },
    });

    const loaded = loadWaterVesselPreferences();
    expect(loaded.capacityOverrides.standard_glass).toBe(400);
    expect(loaded.shapeOverrides.standard_glass).toEqual(customShape);
    expect(loaded.customVessels).toHaveLength(1);
    expect(loaded.customVessels[0]).toEqual(customCup);
    expect(loaded.pinnedVesselId).toBe(customId);
    expect(loaded.validLogCounts).toEqual({ [customId]: 3, ceramic_mug: 5 });

    const preset = toCustomVesselPreset(loaded.customVessels[0]);
    expect(preset.isCustom).toBe(true);
    expect(preset.customName).toBe("Desk glass");
    expect(preset.capacityMl).toBe(420);
    expect(preset.silhouette).toBe("standard_glass");
  });

  it("ignores NaN, zero, negative, and >2500 ml entries when tracking valid frequent logs", () => {
    recordValidCommittedVesselLog("pitcher", NaN);
    recordValidCommittedVesselLog("pitcher", 0);
    recordValidCommittedVesselLog("pitcher", -200);
    recordValidCommittedVesselLog("pitcher", 2501);
    expect(loadWaterVesselPreferences().validLogCounts).toEqual({});

    recordValidCommittedVesselLog("ceramic_mug", 330);
    recordValidCommittedVesselLog("ceramic_mug", 330);
    recordValidCommittedVesselLog("tumbler", 480);

    const prefs = loadWaterVesselPreferences();
    expect(prefs.validLogCounts).toEqual({ ceramic_mug: 2, tumbler: 1 });
    expect(
      resolveFrequentValidVesselId(prefs.validLogCounts, createDefaultVesselList()),
    ).toBe("ceramic_mug");
  });

  it("resolves starting hero priority: pinned > frequent valid log > session > default", () => {
    const vessels = createDefaultVesselList();

    // 1. Pinned beats frequent and session
    expect(
      resolveStartingHeroVessel({
        vessels,
        preferences: {
          ...createEmptyVesselPreferences(),
          pinnedVesselId: "tumbler",
          validLogCounts: { pitcher: 10 },
        },
        sessionVesselId: "sports_bottle",
      }),
    ).toEqual({ vesselId: "tumbler", source: "pinned" });

    // 2. Frequent beats session when nothing pinned
    expect(
      resolveStartingHeroVessel({
        vessels,
        preferences: {
          ...createEmptyVesselPreferences(),
          validLogCounts: { liter_bottle: 4, small_glass: 1 },
        },
        sessionVesselId: "sports_bottle",
      }),
    ).toEqual({ vesselId: "liter_bottle", source: "frequent" });

    // 3. Session beats default when no pin and no frequent logs
    expect(
      resolveStartingHeroVessel({
        vessels,
        preferences: createEmptyVesselPreferences(),
        sessionVesselId: "sports_bottle",
      }),
    ).toEqual({ vesselId: "sports_bottle", source: "session" });

    // 4. Default fallback
    expect(
      resolveStartingHeroVessel({
        vessels,
        preferences: createEmptyVesselPreferences(),
        sessionVesselId: null,
      }),
    ).toEqual({ vesselId: "standard_glass", source: "default" });
  });

  it("computes normalized drag handles and maps outward/inward/vertical drags cleanly with clamping", () => {
    const base = getDefaultVesselShape("standard_glass");
    const handles = getVesselHandlePositions(base);
    expect(handles.map((h) => h.id)).toEqual([
      "top_center",
      "top_left",
      "top_right",
      "waist_left",
      "waist_right",
      "base_left",
      "base_right",
    ]);

    const topLeft = handles.find((h) => h.id === "top_left")!;
    const topRight = handles.find((h) => h.id === "top_right")!;
    expect(topLeft.x).toBeLessThan(topRight.x);

    // Dragging right rim handle outward widens top symmetrically
    const widenTop = applyHandleDragToShape(base, "top_right", 6, 0);
    expect(widenTop.topWidthPct).toBeGreaterThan(base.topWidthPct);

    // Dragging left waist handle outward (negative X) widens waist symmetrically
    const widenWaist = applyHandleDragToShape(base, "waist_left", -6, 0);
    expect(widenWaist.waistWidthPct).toBeGreaterThan(base.waistWidthPct);

    // Dragging right base handle inward (negative X) narrows base symmetrically
    const narrowBase = applyHandleDragToShape(base, "base_right", -6, 0);
    expect(narrowBase.baseWidthPct).toBeLessThan(base.baseWidthPct);

    // Dragging top_center up (negative Y) increases height; clamps at max/min
    const taller = applyHandleDragToShape(base, "top_center", 0, -10);
    expect(taller.heightPct).toBeGreaterThan(base.heightPct);
    const maxClamped = applyHandleDragToShape(base, "top_center", 0, -200);
    expect(maxClamped.heightPct).toBe(SHAPE_BOUNDS.heightPct.max);
    const minClamped = applyHandleDragToShape(base, "top_center", 0, 200);
    expect(minClamped.heightPct).toBe(SHAPE_BOUNDS.heightPct.min);
  });
});
