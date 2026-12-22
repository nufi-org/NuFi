import type { CalibrationOrientationDeg } from "@/src/types/handCalibration";
import { INTERACTION_DEFAULTS, ISO_ID1_CARD } from "./constants";

export type TouchPointClassification =
  | "corner_tl"
  | "corner_tr"
  | "corner_br"
  | "corner_bl"
  | "edge_probe"
  | "unclassified";

export type TouchCancelReason =
  | "none"
  | "multi_pointer"
  | "pointer_cancel"
  | "pointer_leave"
  | "dwell_incomplete"
  | "edge_bow"
  | "cooldown_active"
  | "out_of_bounds";

export interface ClassifiedCardPoint {
  classification: TouchPointClassification;
  xPx: number;
  yPx: number;
  acceptedAtMs: number;
}

/**
 * Transient, in-memory-only card touch gesture state.
 * NEVER persisted to storage — holds at most 4 classified card anchors and
 * aggregate counters (no raw touch stream logs).
 */
export interface CardTouchSessionState {
  activePointerId: number | null;
  pointerDownAtMs: number | null;
  pendingClassification: TouchPointClassification | null;
  pendingX: number;
  pendingY: number;
  dwellProgress: number;
  dwellMs: number;
  cooldownMs: number;
  cooldownUntilMs: number;
  cancelReason: TouchCancelReason;
  edgeBowFlag: boolean;
  coalescedSampleCount: number;
  classifiedPoints: Partial<Record<Exclude<TouchPointClassification, "unclassified" | "edge_probe">, ClassifiedCardPoint>>;
  edgeProbeDeviationRatio: number;
}

const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;
const round2 = (n: number): number => Math.round(n * 100) / 100;

export const createCardTouchSession = (
  overrides: Partial<Pick<CardTouchSessionState, "dwellMs" | "cooldownMs">> = {},
): CardTouchSessionState => ({
  activePointerId: null,
  pointerDownAtMs: null,
  pendingClassification: null,
  pendingX: 0,
  pendingY: 0,
  dwellProgress: 0,
  dwellMs: overrides.dwellMs ?? INTERACTION_DEFAULTS.dwellMs,
  cooldownMs: overrides.cooldownMs ?? INTERACTION_DEFAULTS.cooldownMs,
  cooldownUntilMs: 0,
  cancelReason: "none",
  edgeBowFlag: false,
  coalescedSampleCount: 0,
  classifiedPoints: {},
  edgeProbeDeviationRatio: 0,
});

export const classifyCardPoint = (
  xPx: number,
  yPx: number,
  surfaceWidthPx: number,
  surfaceHeightPx: number,
): TouchPointClassification => {
  if (
    surfaceWidthPx <= 0 ||
    surfaceHeightPx <= 0 ||
    xPx < 0 ||
    yPx < 0 ||
    xPx > surfaceWidthPx ||
    yPx > surfaceHeightPx
  ) {
    return "unclassified";
  }

  const nx = xPx / surfaceWidthPx;
  const ny = yPx / surfaceHeightPx;

  const isLeft = nx < 0.35;
  const isRight = nx > 0.65;
  const isTop = ny < 0.35;
  const isBottom = ny > 0.65;

  if (isLeft && isTop) return "corner_tl";
  if (isRight && isTop) return "corner_tr";
  if (isRight && isBottom) return "corner_br";
  if (isLeft && isBottom) return "corner_bl";

  const nearEdge = nx < 0.14 || nx > 0.86 || ny < 0.14 || ny > 0.86;
  if (nearEdge) return "edge_probe";

  return "unclassified";
};

/**
 * Progressive getCoalescedEvents() reader for high-precision Web pointer input.
 * Safely falls back to the single primary event on native or older browsers.
 */
export const extractCoalescedSampleCount = (event: unknown): number => {
  if (!event || typeof event !== "object") return 1;
  const maybeFn = (event as { getCoalescedEvents?: () => unknown[] })
    .getCoalescedEvents;
  if (typeof maybeFn === "function") {
    try {
      const list = maybeFn.call(event);
      if (Array.isArray(list) && list.length > 0) {
        return list.length;
      }
    } catch {
      return 1;
    }
  }
  return 1;
};

/**
 * Computes edge-bow ratio from an edge probe relative to the line between
 * opposing classified corners (without retaining raw touch paths).
 */
export const computeEdgeBowDeviation = (
  points: CardTouchSessionState["classifiedPoints"],
  probeX: number,
  probeY: number,
  surfaceWidthPx: number,
  surfaceHeightPx: number,
): { deviationRatio: number; edgeBowFlag: boolean } => {
  const tl = points.corner_tl;
  const tr = points.corner_tr;
  const bl = points.corner_bl;
  const br = points.corner_br;

  const refDim = Math.max(Math.min(surfaceWidthPx, surfaceHeightPx), 1);
  let maxDeviationPx = 0;

  if (tl && tr && Math.abs(probeY - (tl.yPx + tr.yPx) / 2) < refDim * 0.25) {
    const midY = (tl.yPx + tr.yPx) / 2;
    maxDeviationPx = Math.max(maxDeviationPx, Math.abs(probeY - midY));
  }
  if (bl && br && Math.abs(probeY - (bl.yPx + br.yPx) / 2) < refDim * 0.25) {
    const midY = (bl.yPx + br.yPx) / 2;
    maxDeviationPx = Math.max(maxDeviationPx, Math.abs(probeY - midY));
  }
  if (tl && bl && Math.abs(probeX - (tl.xPx + bl.xPx) / 2) < refDim * 0.25) {
    const midX = (tl.xPx + bl.xPx) / 2;
    maxDeviationPx = Math.max(maxDeviationPx, Math.abs(probeX - midX));
  }
  if (tr && br && Math.abs(probeX - (tr.xPx + br.xPx) / 2) < refDim * 0.25) {
    const midX = (tr.xPx + br.xPx) / 2;
    maxDeviationPx = Math.max(maxDeviationPx, Math.abs(probeX - midX));
  }

  const deviationRatio = round4(maxDeviationPx / refDim);
  return {
    deviationRatio,
    edgeBowFlag: deviationRatio >= INTERACTION_DEFAULTS.edgeBowThresholdRatio,
  };
};

export const handleCardPointerDown = (
  state: CardTouchSessionState,
  input: {
    pointerId: number;
    xPx: number;
    yPx: number;
    surfaceWidthPx: number;
    surfaceHeightPx: number;
    nowMs: number;
    coalescedCount?: number;
  },
): CardTouchSessionState => {
  if (input.nowMs < state.cooldownUntilMs) {
    return {
      ...state,
      cancelReason: "cooldown_active",
    };
  }

  // Enforce single active pointerId
  if (
    state.activePointerId !== null &&
    state.activePointerId !== input.pointerId
  ) {
    return {
      ...state,
      activePointerId: null,
      pointerDownAtMs: null,
      pendingClassification: null,
      dwellProgress: 0,
      cancelReason: "multi_pointer",
      cooldownUntilMs: input.nowMs + state.cooldownMs,
    };
  }

  const classification = classifyCardPoint(
    input.xPx,
    input.yPx,
    input.surfaceWidthPx,
    input.surfaceHeightPx,
  );

  if (classification === "unclassified") {
    return {
      ...state,
      cancelReason: "out_of_bounds",
      cooldownUntilMs: input.nowMs + Math.round(state.cooldownMs * 0.5),
    };
  }

  return {
    ...state,
    activePointerId: input.pointerId,
    pointerDownAtMs: input.nowMs,
    pendingClassification: classification,
    pendingX: input.xPx,
    pendingY: input.yPx,
    dwellProgress: 0,
    cancelReason: "none",
    coalescedSampleCount:
      state.coalescedSampleCount + (input.coalescedCount ?? 1),
  };
};

export const handleCardPointerMove = (
  state: CardTouchSessionState,
  input: {
    pointerId: number;
    xPx: number;
    yPx: number;
    surfaceWidthPx: number;
    surfaceHeightPx: number;
    nowMs: number;
    coalescedCount?: number;
  },
): CardTouchSessionState => {
  if (state.activePointerId !== input.pointerId || state.pointerDownAtMs === null) {
    return state;
  }
  const elapsed = Math.max(0, input.nowMs - state.pointerDownAtMs);
  const dwellProgress = Math.min(1, elapsed / Math.max(state.dwellMs, 1));

  if (
    input.xPx < 0 ||
    input.yPx < 0 ||
    input.xPx > input.surfaceWidthPx ||
    input.yPx > input.surfaceHeightPx
  ) {
    return {
      ...state,
      activePointerId: null,
      pointerDownAtMs: null,
      pendingClassification: null,
      dwellProgress: 0,
      cancelReason: "out_of_bounds",
      cooldownUntilMs: input.nowMs + state.cooldownMs,
    };
  }

  return {
    ...state,
    pendingX: input.xPx,
    pendingY: input.yPx,
    dwellProgress: round4(dwellProgress),
    coalescedSampleCount:
      state.coalescedSampleCount + (input.coalescedCount ?? 1),
  };
};

export const handleCardPointerUp = (
  state: CardTouchSessionState,
  input: {
    pointerId: number;
    xPx: number;
    yPx: number;
    surfaceWidthPx: number;
    surfaceHeightPx: number;
    nowMs: number;
  },
): CardTouchSessionState => {
  if (state.activePointerId !== input.pointerId || state.pointerDownAtMs === null) {
    return state;
  }
  const elapsed = Math.max(0, input.nowMs - state.pointerDownAtMs);
  if (elapsed < state.dwellMs) {
    return {
      ...state,
      activePointerId: null,
      pointerDownAtMs: null,
      pendingClassification: null,
      dwellProgress: 0,
      cancelReason: "dwell_incomplete",
      cooldownUntilMs: input.nowMs + state.cooldownMs,
    };
  }

  const classification = state.pendingClassification ?? "unclassified";
  if (classification === "edge_probe") {
    const bow = computeEdgeBowDeviation(
      state.classifiedPoints,
      input.xPx,
      input.yPx,
      input.surfaceWidthPx,
      input.surfaceHeightPx,
    );
    return {
      ...state,
      activePointerId: null,
      pointerDownAtMs: null,
      pendingClassification: null,
      dwellProgress: 1,
      edgeBowFlag: bow.edgeBowFlag || state.edgeBowFlag,
      edgeProbeDeviationRatio: Math.max(
        state.edgeProbeDeviationRatio,
        bow.deviationRatio,
      ),
      cancelReason: bow.edgeBowFlag ? "edge_bow" : "none",
      cooldownUntilMs: input.nowMs + state.cooldownMs,
    };
  }

  if (classification === "unclassified") {
    return {
      ...state,
      activePointerId: null,
      pointerDownAtMs: null,
      pendingClassification: null,
      dwellProgress: 0,
      cancelReason: "out_of_bounds",
      cooldownUntilMs: input.nowMs + state.cooldownMs,
    };
  }

  return {
    ...state,
    activePointerId: null,
    pointerDownAtMs: null,
    pendingClassification: null,
    dwellProgress: 1,
    cancelReason: "none",
    cooldownUntilMs: input.nowMs + state.cooldownMs,
    classifiedPoints: {
      ...state.classifiedPoints,
      [classification]: {
        classification,
        xPx: round2(input.xPx),
        yPx: round2(input.yPx),
        acceptedAtMs: input.nowMs,
      },
    },
  };
};

export const handleCardPointerCancel = (
  state: CardTouchSessionState,
  reason: Extract<TouchCancelReason, "pointer_cancel" | "pointer_leave">,
  nowMs: number,
): CardTouchSessionState => ({
  ...state,
  activePointerId: null,
  pointerDownAtMs: null,
  pendingClassification: null,
  dwellProgress: 0,
  cancelReason: reason,
  cooldownUntilMs: nowMs + state.cooldownMs,
});

/**
 * Recalculates ISO/IEC 7810 ID-1 card fit tolerance (mm) from pxPerMm,
 * orientation, pivotLock, and edgeBowFlag.
 */
export const computeCardFitToleranceMm = (input: {
  pxPerMmX: number;
  pxPerMmY: number;
  orientationDeg: CalibrationOrientationDeg;
  pivotLock: boolean;
  edgeBowFlag: boolean;
}): number => {
  const effectiveDensity = Math.max(
    Math.min(input.pxPerMmX, input.pxPerMmY),
    1,
  );
  const baseTouchSlopMm = Math.max(0.8, 6 / effectiveDensity);
  const pivotBonusMm = input.pivotLock ? 0 : 0.6;
  const orientationPenaltyMm = input.orientationDeg === 90 && !input.pivotLock ? 0.35 : 0;
  const bowPenaltyMm = input.edgeBowFlag ? 0.75 : 0;
  return round2(
    Math.min(6, baseTouchSlopMm + pivotBonusMm + orientationPenaltyMm + bowPenaltyMm),
  );
};

/**
 * Estimates pxPerMmX / pxPerMmY from all 4 classified card corners relative to
 * ISO/IEC 7810 ID-1 dimensions (85.60 x 53.98 mm).
 */
export const estimatePxPerMmFromCardPoints = (
  points: CardTouchSessionState["classifiedPoints"],
  orientationDeg: CalibrationOrientationDeg,
): { pxPerMmX: number; pxPerMmY: number } | null => {
  const { corner_tl: tl, corner_tr: tr, corner_bl: bl, corner_br: br } = points;
  if (!tl || !tr || !bl || !br) return null;

  const avgWidthPx =
    (Math.hypot(tr.xPx - tl.xPx, tr.yPx - tl.yPx) +
      Math.hypot(br.xPx - bl.xPx, br.yPx - bl.yPx)) /
    2;
  const avgHeightPx =
    (Math.hypot(bl.xPx - tl.xPx, bl.yPx - tl.yPx) +
      Math.hypot(br.xPx - tr.xPx, br.yPx - tr.yPx)) /
    2;

  if (avgWidthPx < 40 || avgHeightPx < 40) return null;

  const targetWidthMm =
    orientationDeg === 0 ? ISO_ID1_CARD.widthMm : ISO_ID1_CARD.heightMm;
  const targetHeightMm =
    orientationDeg === 0 ? ISO_ID1_CARD.heightMm : ISO_ID1_CARD.widthMm;

  return {
    pxPerMmX: round4(avgWidthPx / targetWidthMm),
    pxPerMmY: round4(avgHeightPx / targetHeightMm),
  };
};
