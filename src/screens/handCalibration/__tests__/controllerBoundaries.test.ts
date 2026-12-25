import DefaultCardStage, {
  buildCardStageHint,
  CardCalibrationStage,
  useCardCalibrationController,
} from "../CardCalibrationStage";
import DefaultSilhouette, {
  ResizableHandSilhouette,
  useSilhouetteController,
} from "../ResizableHandSilhouette";
import { clampCardTargetWidthMm } from "../calibrationFrame";
import { createCardTouchSession } from "@/src/utils/handCalibration";
import type { NormalizedGestureEvent } from "../cardCalibrationGestures";
import { applyCardTouchDispatch } from "../touchDispatch";

describe("hand calibration controller boundaries", () => {
  it("preserves the stage component and controller public exports", () => {
    expect(DefaultCardStage).toBe(CardCalibrationStage);
    expect(DefaultSilhouette).toBe(ResizableHandSilhouette);
    expect(useCardCalibrationController).toEqual(expect.any(Function));
    expect(useSilhouetteController).toEqual(expect.any(Function));
  });

  it("resolves touch and template hints through the stage export", () => {
    expect(buildCardStageHint("card_touch", 620)).toEqual({
      key: "handCalibration.calibration.touchHint",
      params: { ms: 620 },
    });
    expect(buildCardStageHint("card_template", 620)).toEqual({
      key: "handCalibration.flow.screenStepHint",
    });
  });

  it("clamps card widths at both physical scale limits and falls back for invalid values", () => {
    expect(clampCardTargetWidthMm(-100, 85.6)).toBeCloseTo(38.52);
    expect(clampCardTargetWidthMm(500, 85.6)).toBeCloseTo(188.32);
    expect(clampCardTargetWidthMm(Number.NaN, 85.6)).toBe(85.6);
  });

  it("dispatches bounded touch input into a classified card anchor", () => {
    const dimensions = { surfaceWidthPx: 300, surfaceHeightPx: 400 };
    const initial = createCardTouchSession();
    const start: NormalizedGestureEvent = {
      type: "start",
      channel: "pointer",
      pointerId: 7,
      xPx: 30,
      yPx: 30,
      pageY: 30,
      touchCount: 1,
      pinchDistancePx: null,
      coalescedCount: 2,
      nowMs: 1000,
    };
    const active = applyCardTouchDispatch(initial, start, dimensions);
    expect(active.pendingClassification).toBe("corner_tl");
    expect(active.activePointerId).toBe(7);
    expect(active.coalescedSampleCount).toBe(2);

    const end: NormalizedGestureEvent = {
      type: "end",
      channel: "pointer",
      pointerId: 7,
      xPx: 30,
      yPx: 30,
      pageY: 30,
      nowMs: 1000 + initial.dwellMs,
    };
    const completed = applyCardTouchDispatch(active, end, dimensions);
    expect(completed.classifiedPoints.corner_tl).toMatchObject({
      classification: "corner_tl",
      xPx: 30,
      yPx: 30,
    });

    const outOfBounds = applyCardTouchDispatch(initial, { ...start, xPx: 301 }, dimensions);
    expect(outOfBounds.cancelReason).toBe("out_of_bounds");
  });
});
