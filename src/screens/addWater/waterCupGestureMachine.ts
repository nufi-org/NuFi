import type { WaterVesselId } from "./waterLoggingLogic";

export interface WaterCupGestureConfig {
  upsizeExitMarginPx: number;
  downsizeExitMarginPx: number;
  dwellMs: number;
}

/** Centralized gesture thresholds: exit margins in px and cancellable dwell in ms. */
export const WATER_CUP_GESTURE_CONFIG: WaterCupGestureConfig = Object.freeze({
  upsizeExitMarginPx: 48,
  downsizeExitMarginPx: 48,
  dwellMs: 150,
});

export type WaterCupGestureStatus =
  | "IDLE"
  | "ARMING"
  | "PREVIEW"
  | "COMMITTED"
  | "LOCKED_FOR_GESTURE";

export type WaterCupSwitchDirection = "up" | "down";

export interface WaterCupBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface WaterCupGestureAnchor {
  startX: number;
  startY: number;
  initialBounds: WaterCupBounds;
  initialCupIndex: number;
  orderedVesselIds: readonly WaterVesselId[];
  lastPointerY: number;
}

export interface WaterCupGestureState {
  status: WaterCupGestureStatus;
  anchor: WaterCupGestureAnchor | null;
  previewDirection: WaterCupSwitchDirection | null;
  committedDirection: WaterCupSwitchDirection | null;
}

export type WaterCupGestureEvent =
  | {
      type: "START";
      startX: number;
      startY: number;
      bounds: WaterCupBounds;
      initialCupIndex: number;
      orderedVesselIds: readonly WaterVesselId[];
    }
  | { type: "MOVE"; pointerY: number }
  | { type: "DWELL_ELAPSED" }
  | { type: "RELEASE"; pointerY?: number }
  | { type: "CANCEL" }
  | { type: "END" };

export interface WaterCupCommitEffect {
  type: "COMMIT_CUP_SWITCH";
  direction: WaterCupSwitchDirection;
  fromIndex: number;
  toIndex: number;
  fromVesselId: WaterVesselId;
  toVesselId: WaterVesselId;
}

export interface WaterCupGestureTransition {
  state: WaterCupGestureState;
  effect: WaterCupCommitEffect | null;
}

export interface WaterCupSwitchTarget {
  direction: WaterCupSwitchDirection;
  fromIndex: number;
  toIndex: number;
  fromVesselId: WaterVesselId;
  toVesselId: WaterVesselId;
}

export const createIdleWaterCupGestureState = (): WaterCupGestureState => ({
  status: "IDLE",
  anchor: null,
  previewDirection: null,
  committedDirection: null,
});

export function classifyCupGestureZone(
  pointerY: number,
  anchor: WaterCupGestureAnchor,
  config: WaterCupGestureConfig = WATER_CUP_GESTURE_CONFIG,
): WaterCupSwitchDirection | null {
  if (!Number.isFinite(pointerY)) return null;
  const upExitY = anchor.initialBounds.top - config.upsizeExitMarginPx;
  if (pointerY < upExitY) return "up";
  const downExitY = anchor.initialBounds.bottom + config.downsizeExitMarginPx;
  if (pointerY > downExitY) return "down";
  return null;
}

export function canSwitchCupInDirection(
  anchor: WaterCupGestureAnchor,
  direction: WaterCupSwitchDirection,
): boolean {
  const count = anchor.orderedVesselIds.length;
  const index = anchor.initialCupIndex;
  if (index < 0) return false;
  if (index >= count) return false;
  if (direction === "up") return index < count - 1;
  return index > 0;
}

export function resolveCupSwitchTarget(
  direction: WaterCupSwitchDirection,
  anchor: WaterCupGestureAnchor,
): WaterCupSwitchTarget | null {
  if (!canSwitchCupInDirection(anchor, direction)) return null;
  const delta = direction === "up" ? 1 : -1;
  const fromIndex = anchor.initialCupIndex;
  const toIndex = fromIndex + delta;
  return {
    direction,
    fromIndex,
    toIndex,
    fromVesselId: anchor.orderedVesselIds[fromIndex]!,
    toVesselId: anchor.orderedVesselIds[toIndex]!,
  };
}

const resolveTargetZone = (
  pointerY: number,
  anchor: WaterCupGestureAnchor,
  config: WaterCupGestureConfig,
): WaterCupSwitchDirection | null => {
  const zone = classifyCupGestureZone(pointerY, anchor, config);
  if (zone === null) return null;
  if (!canSwitchCupInDirection(anchor, zone)) return null;
  return zone;
};

const buildCommitEffect = (
  target: WaterCupSwitchTarget | null,
): WaterCupCommitEffect | null => {
  if (!target) return null;
  return {
    type: "COMMIT_CUP_SWITCH",
    direction: target.direction,
    fromIndex: target.fromIndex,
    toIndex: target.toIndex,
    fromVesselId: target.fromVesselId,
    toVesselId: target.toVesselId,
  };
};

const startGesture = (
  event: Extract<WaterCupGestureEvent, { type: "START" }>,
): WaterCupGestureTransition => {
  const anchor: WaterCupGestureAnchor = {
    startX: event.startX,
    startY: event.startY,
    initialBounds: { ...event.bounds },
    initialCupIndex: event.initialCupIndex,
    orderedVesselIds: [...event.orderedVesselIds],
    lastPointerY: event.startY,
  };
  return {
    state: {
      status: "ARMING",
      anchor,
      previewDirection: null,
      committedDirection: null,
    },
    effect: null,
  };
};

const toArmingState = (
  state: WaterCupGestureState,
  anchor: WaterCupGestureAnchor,
): WaterCupGestureState => ({
  ...state,
  status: "ARMING",
  anchor,
  previewDirection: null,
});

const moveActiveGesture = (
  state: WaterCupGestureState,
  pointerY: number,
  config: WaterCupGestureConfig,
): WaterCupGestureTransition => {
  const anchor = state.anchor!;
  const nextAnchor = { ...anchor, lastPointerY: pointerY };
  const direction = resolveTargetZone(pointerY, nextAnchor, config);
  if (direction === null) {
    return { state: toArmingState(state, nextAnchor), effect: null };
  }
  return {
    state: {
      ...state,
      status: "PREVIEW",
      anchor: nextAnchor,
      previewDirection: direction,
    },
    effect: null,
  };
};

const moveLockedGesture = (
  state: WaterCupGestureState,
  pointerY: number,
): WaterCupGestureTransition => {
  const anchor = state.anchor
    ? { ...state.anchor, lastPointerY: pointerY }
    : null;
  return {
    state: { ...state, status: "LOCKED_FOR_GESTURE", anchor },
    effect: null,
  };
};

const resolveDwellTransition = (
  state: WaterCupGestureState,
  config: WaterCupGestureConfig,
): WaterCupGestureTransition => {
  if (state.status !== "PREVIEW") return { state, effect: null };
  const anchor = state.anchor;
  if (!anchor) {
    return { state: createIdleWaterCupGestureState(), effect: null };
  }
  const direction = state.previewDirection;
  if (!direction) {
    return { state: toArmingState(state, anchor), effect: null };
  }
  const currentZone = resolveTargetZone(anchor.lastPointerY, anchor, config);
  if (currentZone !== direction) {
    return { state: toArmingState(state, anchor), effect: null };
  }
  const target = resolveCupSwitchTarget(direction, anchor);
  if (!target) {
    return { state: toArmingState(state, anchor), effect: null };
  }
  return {
    state: {
      status: "COMMITTED",
      anchor,
      previewDirection: null,
      committedDirection: direction,
    },
    effect: buildCommitEffect(target),
  };
};

const resolveReleaseEffect = (
  state: WaterCupGestureState,
  event: Extract<WaterCupGestureEvent, { type: "RELEASE" }>,
  config: WaterCupGestureConfig,
): WaterCupCommitEffect | null => {
  if (state.status === "COMMITTED") return null;
  if (state.status === "LOCKED_FOR_GESTURE") return null;
  if (state.status === "IDLE") return null;
  const anchor = state.anchor;
  if (!anchor) return null;
  const pointerY = event.pointerY ?? anchor.lastPointerY;
  const direction = resolveTargetZone(pointerY, anchor, config);
  if (!direction) return null;
  const target = resolveCupSwitchTarget(direction, anchor);
  return buildCommitEffect(target);
};

const releaseGesture = (
  state: WaterCupGestureState,
  event: Extract<WaterCupGestureEvent, { type: "RELEASE" }>,
  config: WaterCupGestureConfig,
): WaterCupGestureTransition => ({
  state: createIdleWaterCupGestureState(),
  effect: resolveReleaseEffect(state, event, config),
});

const moveGesture = (
  state: WaterCupGestureState,
  pointerY: number,
  config: WaterCupGestureConfig,
): WaterCupGestureTransition => {
  if (state.status === "IDLE") return { state, effect: null };
  if (state.status === "COMMITTED") return moveLockedGesture(state, pointerY);
  if (state.status === "LOCKED_FOR_GESTURE") {
    return moveLockedGesture(state, pointerY);
  }
  if (!state.anchor) return { state, effect: null };
  return moveActiveGesture(state, pointerY, config);
};

export function reduceWaterCupGesture(
  state: WaterCupGestureState,
  event: WaterCupGestureEvent,
  config: WaterCupGestureConfig = WATER_CUP_GESTURE_CONFIG,
): WaterCupGestureTransition {
  if (event.type === "START") return startGesture(event);
  if (event.type === "CANCEL") {
    return { state: createIdleWaterCupGestureState(), effect: null };
  }
  if (event.type === "END") {
    return { state: createIdleWaterCupGestureState(), effect: null };
  }
  if (event.type === "MOVE") return moveGesture(state, event.pointerY, config);
  if (event.type === "DWELL_ELAPSED") {
    return resolveDwellTransition(state, config);
  }
  return releaseGesture(state, event, config);
}
