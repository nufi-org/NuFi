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

interface PointInSurface {
  xPx: number;
  yPx: number;
  surfaceWidthPx: number;
  surfaceHeightPx: number;
}

const hasInvalidSurface = ({
  surfaceWidthPx,
  surfaceHeightPx,
}: Pick<PointInSurface, "surfaceWidthPx" | "surfaceHeightPx">): boolean => {
  if (surfaceWidthPx <= 0) return true;
  return surfaceHeightPx <= 0;
};

const isOutsideSurface = ({
  xPx,
  yPx,
  surfaceWidthPx,
  surfaceHeightPx,
}: PointInSurface): boolean => {
  if (xPx < 0) return true;
  if (yPx < 0) return true;
  if (xPx > surfaceWidthPx) return true;
  return yPx > surfaceHeightPx;
};

interface NormalizedPoint {
  nx: number;
  ny: number;
}

const CORNER_RULES: {
  classification: Exclude<TouchPointClassification, "edge_probe" | "unclassified">;
  matches: (point: NormalizedPoint) => boolean;
}[] = [
  {
    classification: "corner_tl",
    matches: ({ nx, ny }) => nx < 0.35 && ny < 0.35,
  },
  {
    classification: "corner_tr",
    matches: ({ nx, ny }) => nx > 0.65 && ny < 0.35,
  },
  {
    classification: "corner_br",
    matches: ({ nx, ny }) => nx > 0.65 && ny > 0.65,
  },
  {
    classification: "corner_bl",
    matches: ({ nx, ny }) => nx < 0.35 && ny > 0.65,
  },
];

const getCornerClassification = (
  point: NormalizedPoint,
): TouchPointClassification | null => {
  const rule = CORNER_RULES.find(({ matches }) => matches(point));
  return rule ? rule.classification : null;
};

const isNearEdge = ({ nx, ny }: { nx: number; ny: number }): boolean => {
  if (nx < 0.14) return true;
  if (nx > 0.86) return true;
  if (ny < 0.14) return true;
  return ny > 0.86;
};

export const classifyCardPoint = (
  xPx: number,
  yPx: number,
  surfaceWidthPx: number,
  surfaceHeightPx: number,
): TouchPointClassification => {
  if (hasInvalidSurface({ surfaceWidthPx, surfaceHeightPx })) {
    return "unclassified";
  }
  if (isOutsideSurface({ xPx, yPx, surfaceWidthPx, surfaceHeightPx })) {
    return "unclassified";
  }

  const nx = xPx / surfaceWidthPx;
  const ny = yPx / surfaceHeightPx;
  const corner = getCornerClassification({ nx, ny });
  if (corner !== null) return corner;
  if (isNearEdge({ nx, ny })) return "edge_probe";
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

const resolveEdgeDeviation = ({
  first,
  second,
  axis,
  probe,
  refDim,
}: {
  first: ClassifiedCardPoint | undefined;
  second: ClassifiedCardPoint | undefined;
  axis: "x" | "y";
  probe: number;
  refDim: number;
}): number => {
  if (!first) return 0;
  if (!second) return 0;
  const firstCoord = axis === "y" ? first.yPx : first.xPx;
  const secondCoord = axis === "y" ? second.yPx : second.xPx;
  const midCoord = (firstCoord + secondCoord) / 2;
  const deviation = Math.abs(probe - midCoord);
  if (deviation >= refDim * 0.25) return 0;
  return deviation;
};

/**
 * Computes edge-bow ratio from an edge probe relative to the line between
 * opposing classified corners (without retaining raw touch paths).
 */
export const computeEdgeBowDeviation = ({
  points,
  probeX,
  probeY,
  surfaceWidthPx,
  surfaceHeightPx,
}: {
  points: CardTouchSessionState["classifiedPoints"];
  probeX: number;
  probeY: number;
  surfaceWidthPx: number;
  surfaceHeightPx: number;
}): { deviationRatio: number; edgeBowFlag: boolean } => {
  const { corner_tl: tl, corner_tr: tr, corner_bl: bl, corner_br: br } = points;
  const refDim = Math.max(Math.min(surfaceWidthPx, surfaceHeightPx), 1);
  const maxDeviationPx = Math.max(
    resolveEdgeDeviation({ first: tl, second: tr, axis: "y", probe: probeY, refDim }),
    resolveEdgeDeviation({ first: bl, second: br, axis: "y", probe: probeY, refDim }),
    resolveEdgeDeviation({ first: tl, second: bl, axis: "x", probe: probeX, refDim }),
    resolveEdgeDeviation({ first: tr, second: br, axis: "x", probe: probeX, refDim }),
  );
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

interface CardPointerInput extends PointInSurface {
  pointerId: number;
  nowMs: number;
  coalescedCount?: number;
}

const resolveActivePointerDownAt = ({
  state,
  pointerId,
}: {
  state: CardTouchSessionState;
  pointerId: number;
}): number | null => {
  if (state.activePointerId !== pointerId) return null;
  return state.pointerDownAtMs;
};

interface ReleasePointerArgs {
  state: CardTouchSessionState;
  nowMs: number;
  dwellProgress: number;
  cancelReason: TouchCancelReason;
  extra?: Partial<CardTouchSessionState>;
}

const releasePointerSession = ({
  state,
  nowMs,
  dwellProgress,
  cancelReason,
  extra,
}: ReleasePointerArgs): CardTouchSessionState => ({
  ...state,
  activePointerId: null,
  pointerDownAtMs: null,
  pendingClassification: null,
  dwellProgress,
  cancelReason,
  cooldownUntilMs: nowMs + state.cooldownMs,
  ...extra,
});

export const handleCardPointerMove = (
  state: CardTouchSessionState,
  input: CardPointerInput,
): CardTouchSessionState => {
  const pointerDownAtMs = resolveActivePointerDownAt({
    state,
    pointerId: input.pointerId,
  });
  if (pointerDownAtMs === null) return state;

  const elapsed = Math.max(0, input.nowMs - pointerDownAtMs);
  const dwellProgress = Math.min(1, elapsed / Math.max(state.dwellMs, 1));

  if (isOutsideSurface(input)) {
    return releasePointerSession({
      state,
      nowMs: input.nowMs,
      dwellProgress: 0,
      cancelReason: "out_of_bounds",
    });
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

const finishEdgeProbe = ({
  state,
  input,
}: {
  state: CardTouchSessionState;
  input: CardPointerInput;
}): CardTouchSessionState => {
  const bow = computeEdgeBowDeviation({
    points: state.classifiedPoints,
    probeX: input.xPx,
    probeY: input.yPx,
    surfaceWidthPx: input.surfaceWidthPx,
    surfaceHeightPx: input.surfaceHeightPx,
  });
  return releasePointerSession({
    state,
    nowMs: input.nowMs,
    dwellProgress: 1,
    cancelReason: bow.edgeBowFlag ? "edge_bow" : "none",
    extra: {
      edgeBowFlag: bow.edgeBowFlag || state.edgeBowFlag,
      edgeProbeDeviationRatio: Math.max(
        state.edgeProbeDeviationRatio,
        bow.deviationRatio,
      ),
    },
  });
};

const finishClassifiedCorner = ({
  state,
  input,
  classification,
}: {
  state: CardTouchSessionState;
  input: CardPointerInput;
  classification: Exclude<TouchPointClassification, "unclassified" | "edge_probe">;
}): CardTouchSessionState =>
  releasePointerSession({
    state,
    nowMs: input.nowMs,
    dwellProgress: 1,
    cancelReason: "none",
    extra: {
      classifiedPoints: {
        ...state.classifiedPoints,
        [classification]: {
          classification,
          xPx: round2(input.xPx),
          yPx: round2(input.yPx),
          acceptedAtMs: input.nowMs,
        },
      },
    },
  });

export const handleCardPointerUp = (
  state: CardTouchSessionState,
  input: CardPointerInput,
): CardTouchSessionState => {
  const pointerDownAtMs = resolveActivePointerDownAt({
    state,
    pointerId: input.pointerId,
  });
  if (pointerDownAtMs === null) return state;

  const elapsed = Math.max(0, input.nowMs - pointerDownAtMs);
  if (elapsed < state.dwellMs) {
    return releasePointerSession({
      state,
      nowMs: input.nowMs,
      dwellProgress: 0,
      cancelReason: "dwell_incomplete",
    });
  }

  const classification = state.pendingClassification ?? "unclassified";
  if (classification === "edge_probe") {
    return finishEdgeProbe({ state, input });
  }
  if (classification === "unclassified") {
    return releasePointerSession({
      state,
      nowMs: input.nowMs,
      dwellProgress: 0,
      cancelReason: "out_of_bounds",
    });
  }
  return finishClassifiedCorner({ state, input, classification });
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
const resolveCardCorners = (
  points: CardTouchSessionState["classifiedPoints"],
) => {
  const { corner_tl: tl, corner_tr: tr, corner_bl: bl, corner_br: br } = points;
  if (!tl) return null;
  if (!tr) return null;
  if (!bl) return null;
  if (!br) return null;
  return { tl, tr, bl, br };
};

const areCardDimensionsUsable = ({
  avgWidthPx,
  avgHeightPx,
}: {
  avgWidthPx: number;
  avgHeightPx: number;
}): boolean => {
  if (avgWidthPx < 40) return false;
  return avgHeightPx >= 40;
};

const resolveOrientationTargets = ({
  orientationDeg,
}: {
  orientationDeg: CalibrationOrientationDeg;
}) => {
  if (orientationDeg === 0) {
    return {
      targetWidthMm: ISO_ID1_CARD.widthMm,
      targetHeightMm: ISO_ID1_CARD.heightMm,
    };
  }
  return {
    targetWidthMm: ISO_ID1_CARD.heightMm,
    targetHeightMm: ISO_ID1_CARD.widthMm,
  };
};

export const estimatePxPerMmFromCardPoints = (
  points: CardTouchSessionState["classifiedPoints"],
  orientationDeg: CalibrationOrientationDeg,
): { pxPerMmX: number; pxPerMmY: number } | null => {
  const corners = resolveCardCorners(points);
  if (!corners) return null;
  const { tl, tr, bl, br } = corners;
  const avgWidthPx =
    (Math.hypot(tr.xPx - tl.xPx, tr.yPx - tl.yPx) +
      Math.hypot(br.xPx - bl.xPx, br.yPx - bl.yPx)) /
    2;
  const avgHeightPx =
    (Math.hypot(bl.xPx - tl.xPx, bl.yPx - tl.yPx) +
      Math.hypot(br.xPx - tr.xPx, br.yPx - tr.yPx)) /
    2;
  if (!areCardDimensionsUsable({ avgWidthPx, avgHeightPx })) return null;
  const { targetWidthMm, targetHeightMm } = resolveOrientationTargets({
    orientationDeg,
  });
  return {
    pxPerMmX: round4(avgWidthPx / targetWidthMm),
    pxPerMmY: round4(avgHeightPx / targetHeightMm),
  };
};
