import {
  WATER_CUP_GESTURE_CONFIG,
  classifyCupGestureZone,
  createIdleWaterCupGestureState,
  reduceWaterCupGesture,
  type WaterCupBounds,
  type WaterCupGestureState,
  type WaterCupGestureTransition,
} from "../waterCupGestureMachine";
import type { WaterVesselId } from "../waterLoggingLogic";

const ORDERED_IDS: WaterVesselId[] = [
  "small_glass",
  "standard_glass",
  "ceramic_mug",
];

const INITIAL_BOUNDS: WaterCupBounds = {
  left: -60,
  right: 60,
  top: 100,
  bottom: 300,
  width: 120,
  height: 200,
};

const startGesture = (
  initialCupIndex = 1,
  bounds: WaterCupBounds = INITIAL_BOUNDS,
): WaterCupGestureTransition =>
  reduceWaterCupGesture(createIdleWaterCupGestureState(), {
    type: "START",
    startX: 0,
    startY: 200,
    bounds,
    initialCupIndex,
    orderedVesselIds: ORDERED_IDS,
  });

const move = (
  state: WaterCupGestureState,
  pointerY: number,
): WaterCupGestureTransition =>
  reduceWaterCupGesture(state, { type: "MOVE", pointerY });

const dwell = (state: WaterCupGestureState): WaterCupGestureTransition =>
  reduceWaterCupGesture(state, { type: "DWELL_ELAPSED" });

const release = (
  state: WaterCupGestureState,
  pointerY?: number,
): WaterCupGestureTransition =>
  reduceWaterCupGesture(state, { type: "RELEASE", pointerY });

describe("waterCupGestureMachine", () => {
  it("exposes centralized configurable exit margins and dwell window", () => {
    expect(WATER_CUP_GESTURE_CONFIG).toEqual({
      upsizeExitMarginPx: 48,
      downsizeExitMarginPx: 48,
      dwellMs: 150,
    });
    expect(Object.isFrozen(WATER_CUP_GESTURE_CONFIG)).toBe(true);
  });

  it("captures a fixed anchor and ignores sub-threshold edge touches", () => {
    const started = startGesture(1);
    expect(started.state.status).toBe("ARMING");
    expect(started.state.anchor).toEqual({
      startX: 0,
      startY: 200,
      initialBounds: INITIAL_BOUNDS,
      initialCupIndex: 1,
      orderedVesselIds: ORDERED_IDS,
      lastPointerY: 200,
    });

    const inside = move(started.state, 53);
    expect(inside.state.status).toBe("ARMING");
    expect(inside.state.previewDirection).toBeNull();

    const exactEdge = move(started.state, 52);
    expect(exactEdge.state.status).toBe("ARMING");
    expect(exactEdge.state.previewDirection).toBeNull();

    const beyondEdge = move(started.state, 51);
    expect(beyondEdge.state.status).toBe("PREVIEW");
    expect(beyondEdge.state.previewDirection).toBe("up");
    expect(beyondEdge.state.anchor?.initialBounds).toEqual(INITIAL_BOUNDS);
    expect(beyondEdge.state.anchor?.startY).toBe(200);
    expect(beyondEdge.state.anchor?.initialCupIndex).toBe(1);
  });

  it("commits only once per gesture with no chained upgrades or ping-pong", () => {
    let transition = startGesture(1);
    transition = move(transition.state, 40);
    transition = dwell(transition.state);
    expect(transition.state.status).toBe("COMMITTED");
    expect(transition.effect).toEqual({
      type: "COMMIT_CUP_SWITCH",
      direction: "up",
      fromIndex: 1,
      toIndex: 2,
      fromVesselId: "standard_glass",
      toVesselId: "ceramic_mug",
    });

    const furtherUp = move(transition.state, -200);
    expect(furtherUp.state.status).toBe("LOCKED_FOR_GESTURE");
    expect(furtherUp.effect).toBeNull();
    expect(furtherUp.state.anchor?.initialCupIndex).toBe(1);

    const afterFurtherDwell = dwell(furtherUp.state);
    expect(afterFurtherDwell.effect).toBeNull();
    expect(afterFurtherDwell.state.status).toBe("LOCKED_FOR_GESTURE");

    const reverseDrag = move(afterFurtherDwell.state, 500);
    expect(reverseDrag.effect).toBeNull();
    expect(reverseDrag.state.status).toBe("LOCKED_FOR_GESTURE");

    const released = release(reverseDrag.state, 500);
    expect(released.state.status).toBe("IDLE");
    expect(released.effect).toBeNull();
  });

  it("cancels preview on re-entry and never commits the stale preview", () => {
    let transition = startGesture(1);
    transition = move(transition.state, 40);
    expect(transition.state.status).toBe("PREVIEW");

    const reEntered = move(transition.state, 200);
    expect(reEntered.state.status).toBe("ARMING");
    expect(reEntered.state.previewDirection).toBeNull();

    const staleDwell = dwell(reEntered.state);
    expect(staleDwell.effect).toBeNull();
    expect(staleDwell.state.status).toBe("ARMING");

    const resumed = move(reEntered.state, 120);
    expect(resumed.state.status).toBe("ARMING");
    expect(resumed.effect).toBeNull();
  });

  it("requires downsize threshold and locks after one downgrade", () => {
    let transition = startGesture(1);
    transition = move(transition.state, 348);
    expect(transition.state.status).toBe("ARMING");
    expect(transition.state.previewDirection).toBeNull();

    transition = move(transition.state, 349);
    expect(transition.state.status).toBe("PREVIEW");
    expect(transition.state.previewDirection).toBe("down");

    transition = dwell(transition.state);
    expect(transition.state.status).toBe("COMMITTED");
    expect(transition.effect).toEqual({
      type: "COMMIT_CUP_SWITCH",
      direction: "down",
      fromIndex: 1,
      toIndex: 0,
      fromVesselId: "standard_glass",
      toVesselId: "small_glass",
    });

    const furtherDown = move(transition.state, 600);
    expect(furtherDown.state.status).toBe("LOCKED_FOR_GESTURE");
    expect(furtherDown.effect).toBeNull();

    const upwardPingPong = move(furtherDown.state, -100);
    expect(upwardPingPong.state.status).toBe("LOCKED_FOR_GESTURE");
    expect(upwardPingPong.effect).toBeNull();

    expect(release(upwardPingPong.state, -100).effect).toBeNull();
  });

  it("blocks preview and switching at max and min cup boundaries", () => {
    let maxCup = startGesture(2);
    maxCup = move(maxCup.state, -100);
    expect(maxCup.state.status).toBe("ARMING");
    expect(maxCup.state.previewDirection).toBeNull();
    expect(dwell(maxCup.state).effect).toBeNull();
    expect(release(maxCup.state, -100).effect).toBeNull();

    let minCup = startGesture(0);
    minCup = move(minCup.state, 500);
    expect(minCup.state.status).toBe("ARMING");
    expect(minCup.state.previewDirection).toBeNull();
    expect(dwell(minCup.state).effect).toBeNull();
    expect(release(minCup.state, 500).effect).toBeNull();

    const minCanStillUpsize = move(minCup.state, -100);
    expect(minCanStillUpsize.state.status).toBe("PREVIEW");
    expect(minCanStillUpsize.state.previewDirection).toBe("up");
  });

  it("commits on release inside a valid target zone and ignores safe releases", () => {
    const armed = startGesture(1);
    const safeRelease = release(armed.state, 200);
    expect(safeRelease.state.status).toBe("IDLE");
    expect(safeRelease.effect).toBeNull();

    const previewRelease = release(move(armed.state, 40).state, 40);
    expect(previewRelease.state.status).toBe("IDLE");
    expect(previewRelease.effect?.toVesselId).toBe("ceramic_mug");

    const downRelease = release(armed.state, 360);
    expect(downRelease.state.status).toBe("IDLE");
    expect(downRelease.effect?.toVesselId).toBe("small_glass");

    const committed = dwell(move(armed.state, 40).state);
    const releasedAfterCommit = release(committed.state, 360);
    expect(releasedAfterCommit.state.status).toBe("IDLE");
    expect(releasedAfterCommit.effect).toBeNull();
  });

  it("resets anchor, preview, and lock on cancel/end for a fresh gesture", () => {
    const previewing = move(startGesture(1).state, 40).state;
    const cancelled = reduceWaterCupGesture(previewing, { type: "CANCEL" });
    expect(cancelled.state.status).toBe("IDLE");
    expect(cancelled.state.anchor).toBeNull();
    expect(cancelled.state.previewDirection).toBeNull();
    expect(cancelled.effect).toBeNull();
    expect(dwell(cancelled.state).effect).toBeNull();

    const committed = dwell(previewing);
    const ended = reduceWaterCupGesture(committed.state, { type: "END" });
    expect(ended.state.status).toBe("IDLE");
    expect(ended.state.anchor).toBeNull();
    expect(ended.state.committedDirection).toBeNull();

    const fresh = move(startGesture(0).state, 40);
    expect(fresh.state.status).toBe("PREVIEW");
    expect(fresh.state.previewDirection).toBe("up");
  });

  it("ignores invalid pointers, invalid anchors, and custom threshold overrides", () => {
    const started = startGesture(1);
    expect(classifyCupGestureZone(NaN, started.state.anchor!)).toBeNull();
    expect(move(started.state, Number.POSITIVE_INFINITY).state.status).toBe(
      "ARMING",
    );

    const invalidAnchor = startGesture(-1);
    expect(move(invalidAnchor.state, -100).state.status).toBe("ARMING");
    expect(release(invalidAnchor.state, 500).effect).toBeNull();

    const customConfig = {
      upsizeExitMarginPx: 20,
      downsizeExitMarginPx: 20,
      dwellMs: 150,
    };
    const anchor = started.state.anchor!;
    expect(classifyCupGestureZone(81, anchor, customConfig)).toBeNull();
    expect(classifyCupGestureZone(79, anchor, customConfig)).toBe("up");
    expect(classifyCupGestureZone(321, anchor, customConfig)).toBe("down");
  });
});
