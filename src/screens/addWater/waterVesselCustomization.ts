import Storage from "@/src/storage";
import {
  DEFAULT_VESSEL_ID,
  DEFAULT_WATER_VESSELS,
  EXTREME_OVERFLOW_THRESHOLD_ML,
  type WaterVesselId,
  type WaterVesselPreset,
  type WaterVesselSilhouette,
} from "./waterLoggingLogic";

export type VesselHandleSide = "none" | "start" | "end";

export interface VesselShapeConfig {
  baseTemplateId: WaterVesselSilhouette;
  /** Percentage of safe inner SVG width (35–100). */
  topWidthPct: number;
  /** Percentage of safe inner SVG width at mid-height (30–100). */
  waistWidthPct: number;
  /** Percentage of safe inner SVG width at base (30–100). */
  baseWidthPct: number;
  /** Percentage of safe inner SVG height (52–96). */
  heightPct: number;
  handleSide: VesselHandleSide;
  hasLid: boolean;
  hasStraw: boolean;
  hasSpout: boolean;
}

export interface CustomWaterVessel {
  id: WaterVesselId;
  baseTemplateId: WaterVesselSilhouette;
  name?: string;
  capacityMl: number;
  shape: VesselShapeConfig;
}

export interface VesselSvgGeometry {
  body: string;
  detail: string;
  fillTopY: number;
  fillBottomY: number;
}

export interface WaterVesselPreferences {
  capacityOverrides: Partial<Record<WaterVesselId, number>>;
  shapeOverrides: Partial<Record<WaterVesselId, VesselShapeConfig>>;
  customVessels: CustomWaterVessel[];
  pinnedVesselId: WaterVesselId | null;
  validLogCounts: Partial<Record<WaterVesselId, number>>;
}

export type HeroSelectionSource = "pinned" | "frequent" | "session" | "default";

export const CUSTOM_CAPACITY_MIN_ML = 50;
export const CUSTOM_CAPACITY_MAX_ML = 2500;

export const SHAPE_BOUNDS = {
  topWidthPct: { min: 35, max: 100 },
  waistWidthPct: { min: 30, max: 100 },
  baseWidthPct: { min: 30, max: 100 },
  heightPct: { min: 52, max: 96 },
} as const;

export const DEFAULT_VESSEL_SHAPES: Record<
  WaterVesselSilhouette,
  VesselShapeConfig
> = {
  small_glass: {
    baseTemplateId: "small_glass",
    topWidthPct: 60,
    waistWidthPct: 54,
    baseWidthPct: 46,
    heightPct: 58,
    handleSide: "none",
    hasLid: false,
    hasStraw: false,
    hasSpout: false,
  },
  standard_glass: {
    baseTemplateId: "standard_glass",
    topWidthPct: 72,
    waistWidthPct: 64,
    baseWidthPct: 54,
    heightPct: 84,
    handleSide: "none",
    hasLid: false,
    hasStraw: false,
    hasSpout: false,
  },
  ceramic_mug: {
    baseTemplateId: "ceramic_mug",
    topWidthPct: 68,
    waistWidthPct: 68,
    baseWidthPct: 64,
    heightPct: 76,
    handleSide: "end",
    hasLid: false,
    hasStraw: false,
    hasSpout: false,
  },
  tumbler: {
    baseTemplateId: "tumbler",
    topWidthPct: 70,
    waistWidthPct: 60,
    baseWidthPct: 52,
    heightPct: 84,
    handleSide: "none",
    hasLid: true,
    hasStraw: true,
    hasSpout: false,
  },
  sports_bottle: {
    baseTemplateId: "sports_bottle",
    topWidthPct: 46,
    waistWidthPct: 66,
    baseWidthPct: 60,
    heightPct: 86,
    handleSide: "none",
    hasLid: true,
    hasStraw: false,
    hasSpout: false,
  },
  liter_bottle: {
    baseTemplateId: "liter_bottle",
    topWidthPct: 40,
    waistWidthPct: 64,
    baseWidthPct: 62,
    heightPct: 90,
    handleSide: "none",
    hasLid: true,
    hasStraw: false,
    hasSpout: false,
  },
  pitcher: {
    baseTemplateId: "pitcher",
    topWidthPct: 74,
    waistWidthPct: 72,
    baseWidthPct: 68,
    heightPct: 84,
    handleSide: "end",
    hasLid: false,
    hasStraw: false,
    hasSpout: true,
  },
};

const clampRange = (value: number, min: number, max: number, fallback: number): number => {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
};

export const clampCustomVesselCapacity = (
  nextCapacityMl: number,
  fallbackMl: number,
): number => {
  if (!Number.isFinite(nextCapacityMl) || nextCapacityMl <= 0) {
    return fallbackMl;
  }
  return Math.min(
    CUSTOM_CAPACITY_MAX_ML,
    Math.max(CUSTOM_CAPACITY_MIN_ML, Math.round(nextCapacityMl)),
  );
};

export const getDefaultVesselShape = (
  vesselId: WaterVesselSilhouette,
): VesselShapeConfig => ({
  ...(DEFAULT_VESSEL_SHAPES[vesselId] ?? DEFAULT_VESSEL_SHAPES.standard_glass),
});

export const clampVesselShape = (
  patch: Partial<VesselShapeConfig>,
  baseTemplateId: WaterVesselSilhouette,
): VesselShapeConfig => {
  const base =
    DEFAULT_VESSEL_SHAPES[baseTemplateId] ??
    DEFAULT_VESSEL_SHAPES.standard_glass;
  const handleSide: VesselHandleSide =
    patch.handleSide === "none" ||
    patch.handleSide === "start" ||
    patch.handleSide === "end"
      ? patch.handleSide
      : base.handleSide;

  return {
    baseTemplateId,
    topWidthPct: clampRange(
      patch.topWidthPct ?? base.topWidthPct,
      SHAPE_BOUNDS.topWidthPct.min,
      SHAPE_BOUNDS.topWidthPct.max,
      base.topWidthPct,
    ),
    waistWidthPct: clampRange(
      patch.waistWidthPct ?? base.waistWidthPct,
      SHAPE_BOUNDS.waistWidthPct.min,
      SHAPE_BOUNDS.waistWidthPct.max,
      base.waistWidthPct,
    ),
    baseWidthPct: clampRange(
      patch.baseWidthPct ?? base.baseWidthPct,
      SHAPE_BOUNDS.baseWidthPct.min,
      SHAPE_BOUNDS.baseWidthPct.max,
      base.baseWidthPct,
    ),
    heightPct: clampRange(
      patch.heightPct ?? base.heightPct,
      SHAPE_BOUNDS.heightPct.min,
      SHAPE_BOUNDS.heightPct.max,
      base.heightPct,
    ),
    handleSide,
    hasLid: typeof patch.hasLid === "boolean" ? patch.hasLid : base.hasLid,
    hasStraw: typeof patch.hasStraw === "boolean" ? patch.hasStraw : base.hasStraw,
    hasSpout: typeof patch.hasSpout === "boolean" ? patch.hasSpout : base.hasSpout,
  };
};

const SHAPE_NUMERIC_KEYS = [
  "topWidthPct",
  "waistWidthPct",
  "baseWidthPct",
  "heightPct",
] as const;

const SHAPE_FLAG_KEYS = ["hasLid", "hasStraw", "hasSpout"] as const;

export const isShapeCustomized = (
  shape: VesselShapeConfig | undefined,
  baseTemplateId: WaterVesselSilhouette,
): boolean => {
  if (!shape) return false;
  const base =
    DEFAULT_VESSEL_SHAPES[baseTemplateId] ??
    DEFAULT_VESSEL_SHAPES.standard_glass;
  const numericChanged = SHAPE_NUMERIC_KEYS.some(
    (key) => shape[key] !== base[key],
  );
  if (numericChanged) return true;
  if (shape.handleSide !== base.handleSide) return true;
  return SHAPE_FLAG_KEYS.some((key) => shape[key] !== base[key]);
};

const roundSvg = (value: number): number => Math.round(value * 10) / 10;

interface VesselGeometryMetrics {
  height: number;
  topY: number;
  waistY: number;
  tlX: number;
  trX: number;
  wlX: number;
  wrX: number;
  blX: number;
  brX: number;
  radius: number;
}

const computeVesselGeometryMetrics = (
  shape: VesselShapeConfig,
): VesselGeometryMetrics => {
  const height = (shape.heightPct / 100) * VESSEL_SVG_MAX_HEIGHT;
  const topY = roundSvg(VESSEL_SVG_BOTTOM_Y - height);
  const waistY = roundSvg(topY + height * 0.48);
  const topHalf = ((shape.topWidthPct / 100) * VESSEL_SVG_MAX_WIDTH) / 2;
  const waistHalf = ((shape.waistWidthPct / 100) * VESSEL_SVG_MAX_WIDTH) / 2;
  const baseHalf = ((shape.baseWidthPct / 100) * VESSEL_SVG_MAX_WIDTH) / 2;
  return {
    height,
    topY,
    waistY,
    tlX: VESSEL_SVG_CENTER_X - topHalf,
    trX: VESSEL_SVG_CENTER_X + topHalf,
    wlX: VESSEL_SVG_CENTER_X - waistHalf,
    wrX: VESSEL_SVG_CENTER_X + waistHalf,
    blX: VESSEL_SVG_CENTER_X - baseHalf,
    brX: VESSEL_SVG_CENTER_X + baseHalf,
    radius: Math.min(7, baseHalf * 0.4),
  };
};

const buildVesselBodyPath = (metrics: VesselGeometryMetrics): string => {
  const { topY, waistY, tlX, trX, wlX, wrX, blX, brX, radius } = metrics;
  const bottomY = VESSEL_SVG_BOTTOM_Y;
  return [
    `M ${roundSvg(tlX)} ${roundSvg(topY)}`,
    `L ${roundSvg(trX)} ${roundSvg(topY)}`,
    `Q ${roundSvg(wrX)} ${roundSvg(waistY)} ${roundSvg(brX)} ${roundSvg(bottomY - radius)}`,
    `Q ${roundSvg(brX)} ${roundSvg(bottomY)} ${roundSvg(brX - radius)} ${roundSvg(bottomY)}`,
    `L ${roundSvg(blX + radius)} ${roundSvg(bottomY)}`,
    `Q ${roundSvg(blX)} ${roundSvg(bottomY)} ${roundSvg(blX)} ${roundSvg(bottomY - radius)}`,
    `Q ${roundSvg(wlX)} ${roundSvg(waistY)} ${roundSvg(tlX)} ${roundSvg(topY)}`,
    "Z",
  ].join(" ");
};

const resolveVisualSide = ({
  side,
  isRTL,
}: {
  side: "start" | "end";
  isRTL: boolean;
}): "left" | "right" => {
  if (isRTL) {
    return side === "start" ? "right" : "left";
  }
  return side === "start" ? "left" : "right";
};

const buildVesselHandlePath = ({
  metrics,
  visualSide,
}: {
  metrics: VesselGeometryMetrics;
  visualSide: "left" | "right";
}): string => {
  const { topY, height, tlX, trX, wlX, wrX } = metrics;
  const hTopY = roundSvg(topY + height * 0.22);
  const hBotY = roundSvg(topY + height * 0.68);
  const midY = roundSvg((hTopY + hBotY) / 2);
  if (visualSide === "right") {
    const attachX = roundSvg(Math.max(trX, wrX) - 2);
    const outerX = roundSvg(Math.min(94, attachX + 12));
    return `M ${attachX} ${hTopY} Q ${outerX} ${hTopY} ${outerX} ${midY} Q ${outerX} ${hBotY} ${attachX} ${hBotY}`;
  }
  const attachX = roundSvg(Math.min(tlX, wlX) + 2);
  const outerX = roundSvg(Math.max(6, attachX - 12));
  return `M ${attachX} ${hTopY} Q ${outerX} ${hTopY} ${outerX} ${midY} Q ${outerX} ${hBotY} ${attachX} ${hBotY}`;
};

const resolveSpoutVisualSide = ({
  handleSide,
  isRTL,
}: {
  handleSide: VesselHandleSide;
  isRTL: boolean;
}): "left" | "right" => {
  const side: "start" | "end" = handleSide === "start" ? "end" : "start";
  return resolveVisualSide({ side, isRTL });
};

const buildVesselSpoutPath = ({
  metrics,
  side,
}: {
  metrics: VesselGeometryMetrics;
  side: "left" | "right";
}): string => {
  const { tlX, trX, topY } = metrics;
  if (side === "left") {
    const tipX = roundSvg(Math.max(6, tlX - 9));
    return `M ${roundSvg(tlX)} ${roundSvg(topY)} L ${tipX} ${roundSvg(topY + 4)} L ${roundSvg(tlX)} ${roundSvg(topY + 12)}`;
  }
  const tipX = roundSvg(Math.min(94, trX + 9));
  return `M ${roundSvg(trX)} ${roundSvg(topY)} L ${tipX} ${roundSvg(topY + 4)} L ${roundSvg(trX)} ${roundSvg(topY + 12)}`;
};

const buildVesselLidPath = (metrics: VesselGeometryMetrics): string => {
  const { tlX, trX, topY } = metrics;
  const lidL = roundSvg(Math.max(12, tlX - 3));
  const lidR = roundSvg(Math.min(88, trX + 3));
  const lidTopY = roundSvg(Math.max(9, topY - 7));
  return `M ${lidL} ${roundSvg(topY)} L ${roundSvg(lidL + 2)} ${lidTopY} L ${roundSvg(lidR - 2)} ${lidTopY} L ${lidR} ${roundSvg(topY)} Z`;
};

const buildVesselStrawPath = ({
  metrics,
  hasLid,
  isRTL,
}: {
  metrics: VesselGeometryMetrics;
  hasLid: boolean;
  isRTL: boolean;
}): string => {
  const strawBaseY = roundSvg(Math.max(9, hasLid ? metrics.topY - 7 : metrics.topY));
  const strawTipY = roundSvg(Math.max(3, strawBaseY - 10));
  const strawX = roundSvg(VESSEL_SVG_CENTER_X + (isRTL ? -4 : 4));
  const strawTipX = roundSvg(strawX + (isRTL ? -6 : 6));
  return `M ${strawX} ${strawBaseY} L ${strawTipX} ${strawTipY}`;
};

const buildVesselDetailPaths = ({
  shape,
  metrics,
  isRTL,
}: {
  shape: VesselShapeConfig;
  metrics: VesselGeometryMetrics;
  isRTL: boolean;
}): string[] => {
  const paths: string[] = [];
  if (shape.handleSide !== "none") {
    const visualSide = resolveVisualSide({ side: shape.handleSide, isRTL });
    paths.push(buildVesselHandlePath({ metrics, visualSide }));
  }
  if (shape.hasSpout) {
    const side = resolveSpoutVisualSide({ handleSide: shape.handleSide, isRTL });
    paths.push(buildVesselSpoutPath({ metrics, side }));
  }
  if (shape.hasLid) {
    paths.push(buildVesselLidPath(metrics));
  }
  if (shape.hasStraw) {
    paths.push(buildVesselStrawPath({ metrics, hasLid: shape.hasLid, isRTL }));
  }
  return paths;
};

/**
 * Generates smooth SVG vessel geometry inside safe viewBox margins (0..100)
 * so handles, lids, straws, spouts, and liquid fill clipping never overflow.
 */
export const buildVesselSvgGeometry = (
  rawShape: VesselShapeConfig,
  isRTL = false,
): VesselSvgGeometry => {
  const shape = clampVesselShape(rawShape, rawShape.baseTemplateId);
  const metrics = computeVesselGeometryMetrics(shape);
  return {
    body: buildVesselBodyPath(metrics),
    detail: buildVesselDetailPaths({ shape, metrics, isRTL }).join(" "),
    fillTopY: metrics.topY,
    fillBottomY: VESSEL_SVG_BOTTOM_Y,
  };
};

export type VesselDragHandleId =
  | "top_center"
  | "top_left"
  | "top_right"
  | "waist_left"
  | "waist_right"
  | "base_left"
  | "base_right";

export interface VesselHandlePoint {
  id: VesselDragHandleId;
  /** X coordinate in normalized 0..100 SVG space. */
  x: number;
  /** Y coordinate in normalized 0..100 SVG space. */
  y: number;
  axis: "horizontal" | "vertical";
  dimension: "topWidthPct" | "waistWidthPct" | "baseWidthPct" | "heightPct";
}

const VESSEL_SVG_CENTER_X = 50;
const VESSEL_SVG_MAX_WIDTH = 62;
const VESSEL_SVG_BOTTOM_Y = 91;
const VESSEL_SVG_MAX_HEIGHT = 72;

/**
 * Computes normalized (0..100) SVG positions for direct-manipulation contour handles
 * so users can drag rim, waist, base, and height directly around the active vessel.
 */
export const getVesselHandlePositions = (
  rawShape: VesselShapeConfig,
): VesselHandlePoint[] => {
  const shape = clampVesselShape(rawShape, rawShape.baseTemplateId);
  const height = (shape.heightPct / 100) * VESSEL_SVG_MAX_HEIGHT;
  const topY = VESSEL_SVG_BOTTOM_Y - height;
  const waistY = topY + height * 0.48;

  const topHalf = ((shape.topWidthPct / 100) * VESSEL_SVG_MAX_WIDTH) / 2;
  const waistHalf = ((shape.waistWidthPct / 100) * VESSEL_SVG_MAX_WIDTH) / 2;
  const baseHalf = ((shape.baseWidthPct / 100) * VESSEL_SVG_MAX_WIDTH) / 2;

  return [
    {
      id: "top_center",
      x: VESSEL_SVG_CENTER_X,
      y: topY,
      axis: "vertical",
      dimension: "heightPct",
    },
    {
      id: "top_left",
      x: VESSEL_SVG_CENTER_X - topHalf,
      y: topY,
      axis: "horizontal",
      dimension: "topWidthPct",
    },
    {
      id: "top_right",
      x: VESSEL_SVG_CENTER_X + topHalf,
      y: topY,
      axis: "horizontal",
      dimension: "topWidthPct",
    },
    {
      id: "waist_left",
      x: VESSEL_SVG_CENTER_X - waistHalf,
      y: waistY,
      axis: "horizontal",
      dimension: "waistWidthPct",
    },
    {
      id: "waist_right",
      x: VESSEL_SVG_CENTER_X + waistHalf,
      y: waistY,
      axis: "horizontal",
      dimension: "waistWidthPct",
    },
    {
      id: "base_left",
      x: VESSEL_SVG_CENTER_X - baseHalf,
      y: VESSEL_SVG_BOTTOM_Y - 3,
      axis: "horizontal",
      dimension: "baseWidthPct",
    },
    {
      id: "base_right",
      x: VESSEL_SVG_CENTER_X + baseHalf,
      y: VESSEL_SVG_BOTTOM_Y - 3,
      axis: "horizontal",
      dimension: "baseWidthPct",
    },
  ];
};

/**
 * Pure mapping from a handle drag delta (in 0..100 SVG space) to clamped shape updates.
 * Dragging left/right edge handles outward widens the vessel symmetrically; dragging
 * inward narrows it. Dragging the top-center handle up increases height.
 */
export const applyHandleDragToShape = (
  startShape: VesselShapeConfig,
  handleId: VesselDragHandleId,
  deltaXSvg: number,
  deltaYSvg: number,
): Partial<VesselShapeConfig> => {
  if (handleId === "top_center") {
    const heightDeltaPct = (-deltaYSvg / VESSEL_SVG_MAX_HEIGHT) * 100;
    const nextHeight = clampRange(
      startShape.heightPct + heightDeltaPct,
      SHAPE_BOUNDS.heightPct.min,
      SHAPE_BOUNDS.heightPct.max,
      startShape.heightPct,
    );
    return { heightPct: nextHeight };
  }

  const isRightSide = handleId.endsWith("_right");
  const symmetricDeltaWidth = (isRightSide ? deltaXSvg : -deltaXSvg) * 2;
  const widthDeltaPct = (symmetricDeltaWidth / VESSEL_SVG_MAX_WIDTH) * 100;

  if (handleId === "top_left" || handleId === "top_right") {
    return {
      topWidthPct: clampRange(
        startShape.topWidthPct + widthDeltaPct,
        SHAPE_BOUNDS.topWidthPct.min,
        SHAPE_BOUNDS.topWidthPct.max,
        startShape.topWidthPct,
      ),
    };
  }

  if (handleId === "waist_left" || handleId === "waist_right") {
    return {
      waistWidthPct: clampRange(
        startShape.waistWidthPct + widthDeltaPct,
        SHAPE_BOUNDS.waistWidthPct.min,
        SHAPE_BOUNDS.waistWidthPct.max,
        startShape.waistWidthPct,
      ),
    };
  }

  return {
    baseWidthPct: clampRange(
      startShape.baseWidthPct + widthDeltaPct,
      SHAPE_BOUNDS.baseWidthPct.min,
      SHAPE_BOUNDS.baseWidthPct.max,
      startShape.baseWidthPct,
    ),
  };
};

/* ---------------- Custom vessel helpers & local-only persistence ---------------- */

let customSeq = 0;

export const createCustomVesselId = (): WaterVesselId => {
  customSeq += 1;
  return `custom_${Date.now().toString(36)}_${customSeq.toString(36)}`;
};

export const createEmptyVesselPreferences = (): WaterVesselPreferences => ({
  capacityOverrides: {},
  shapeOverrides: {},
  customVessels: [],
  pinnedVesselId: null,
  validLogCounts: {},
});

const VALID_BASE_VESSEL_IDS = new Set<WaterVesselSilhouette>([
  "small_glass",
  "standard_glass",
  "ceramic_mug",
  "tumbler",
  "sports_bottle",
  "liter_bottle",
  "pitcher",
]);

export const isBaseVesselId = (value: unknown): value is WaterVesselSilhouette =>
  typeof value === "string" &&
  VALID_BASE_VESSEL_IDS.has(value as WaterVesselSilhouette);

export const isCustomVesselId = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("custom_") && value.length > 7;

export const toCustomVesselPreset = (
  custom: CustomWaterVessel,
): WaterVesselPreset => {
  const base =
    DEFAULT_WATER_VESSELS.find((v) => v.id === custom.baseTemplateId) ??
    DEFAULT_WATER_VESSELS[1];
  const capacityMl = clampCustomVesselCapacity(
    custom.capacityMl,
    base.defaultCapacityMl,
  );
  return {
    id: custom.id,
    silhouette: custom.baseTemplateId,
    baseTemplateId: custom.baseTemplateId,
    capacityMl,
    defaultCapacityMl: base.defaultCapacityMl,
    minCapacityMl: CUSTOM_CAPACITY_MIN_ML,
    maxCapacityMl: CUSTOM_CAPACITY_MAX_ML,
    labelKey: base.labelKey,
    isCustom: true,
    customName: custom.name?.trim() || undefined,
  };
};

const isObjectRecord = (value: unknown): value is Record<string, unknown> => {
  if (!value) return false;
  return typeof value === "object";
};

const isFiniteNumberValue = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  return Number.isFinite(value);
};

const isPositiveFiniteNumber = (value: unknown): value is number => {
  if (!isFiniteNumberValue(value)) return false;
  return value > 0;
};

const sanitizeCapacityOverrides = (
  raw: unknown,
): Partial<Record<WaterVesselId, number>> => {
  const result: Partial<Record<WaterVesselId, number>> = {};
  if (!isObjectRecord(raw)) return result;
  for (const [key, val] of Object.entries(raw)) {
    if (!isBaseVesselId(key)) continue;
    if (!isPositiveFiniteNumber(val)) continue;
    result[key] = clampCustomVesselCapacity(val, val);
  }
  return result;
};

const sanitizeShapeOverrides = (
  raw: unknown,
): Partial<Record<WaterVesselId, VesselShapeConfig>> => {
  const result: Partial<Record<WaterVesselId, VesselShapeConfig>> = {};
  if (!isObjectRecord(raw)) return result;
  for (const [key, val] of Object.entries(raw)) {
    if (!isBaseVesselId(key)) continue;
    if (!isObjectRecord(val)) continue;
    result[key] = clampVesselShape(
      val as Partial<VesselShapeConfig>,
      key,
    );
  }
  return result;
};

const sanitizeCustomVesselName = (name: unknown): string | undefined => {
  if (typeof name !== "string") return undefined;
  const trimmed = name.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.slice(0, 28);
};

const resolveCustomBaseTemplateId = (
  value: unknown,
): WaterVesselSilhouette =>
  isBaseVesselId(value) ? value : "standard_glass";

const findBaseVesselPreset = (vesselId: WaterVesselId): WaterVesselPreset =>
  DEFAULT_WATER_VESSELS.find((v) => v.id === vesselId) ??
  DEFAULT_WATER_VESSELS[1];

const sanitizeCustomVesselEntry = (entry: unknown): CustomWaterVessel | null => {
  if (!isObjectRecord(entry)) return null;
  const candidate = entry as Partial<CustomWaterVessel>;
  if (!isCustomVesselId(candidate.id)) return null;
  const baseTemplateId = resolveCustomBaseTemplateId(candidate.baseTemplateId);
  const basePreset = findBaseVesselPreset(baseTemplateId);
  const capacitySource =
    typeof candidate.capacityMl === "number"
      ? candidate.capacityMl
      : basePreset.defaultCapacityMl;
  const shapeSource = isObjectRecord(candidate.shape) ? candidate.shape : {};
  return {
    id: candidate.id,
    baseTemplateId,
    name: sanitizeCustomVesselName(candidate.name),
    capacityMl: clampCustomVesselCapacity(
      capacitySource,
      basePreset.defaultCapacityMl,
    ),
    shape: clampVesselShape(
      shapeSource as Partial<VesselShapeConfig>,
      baseTemplateId,
    ),
  };
};

const sanitizeCustomVessels = (raw: unknown): CustomWaterVessel[] => {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const vessels: CustomWaterVessel[] = [];
  for (const entry of raw) {
    const vessel = sanitizeCustomVesselEntry(entry);
    if (!vessel) continue;
    if (seenIds.has(vessel.id)) continue;
    seenIds.add(vessel.id);
    vessels.push(vessel);
  }
  return vessels;
};

const isKnownVesselId = (
  id: unknown,
  customIds: ReadonlySet<string>,
): id is WaterVesselId => {
  if (isBaseVesselId(id)) return true;
  if (typeof id !== "string") return false;
  return customIds.has(id);
};

const sanitizeValidLogCounts = (
  raw: unknown,
  customIds: ReadonlySet<string>,
): Partial<Record<WaterVesselId, number>> => {
  const result: Partial<Record<WaterVesselId, number>> = {};
  if (!isObjectRecord(raw)) return result;
  for (const [key, val] of Object.entries(raw)) {
    if (!isKnownVesselId(key, customIds)) continue;
    if (!isPositiveFiniteNumber(val)) continue;
    result[key] = Math.floor(val);
  }
  return result;
};

const resolvePinnedVesselId = (
  value: unknown,
  customIds: ReadonlySet<string>,
): WaterVesselId | null =>
  isKnownVesselId(value, customIds) ? value : null;

export const loadWaterVesselPreferences = (): WaterVesselPreferences => {
  const empty = createEmptyVesselPreferences();
  try {
    const raw = Storage.getItem("WATER_VESSEL_PREFERENCES");
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<WaterVesselPreferences>;
    if (!isObjectRecord(parsed)) return empty;

    const customVessels = sanitizeCustomVessels(parsed.customVessels);
    const customIds = new Set<string>(customVessels.map((v) => v.id));
    return {
      capacityOverrides: sanitizeCapacityOverrides(parsed.capacityOverrides),
      shapeOverrides: sanitizeShapeOverrides(parsed.shapeOverrides),
      customVessels,
      pinnedVesselId: resolvePinnedVesselId(parsed.pinnedVesselId, customIds),
      validLogCounts: sanitizeValidLogCounts(
        parsed.validLogCounts,
        customIds,
      ),
    };
  } catch {
    return empty;
  }
};

export const saveWaterVesselPreferences = (
  prefs: WaterVesselPreferences,
): void => {
  try {
    Storage.setItem("WATER_VESSEL_PREFERENCES", JSON.stringify(prefs));
  } catch {
    // Ignore storage write failures in restricted environments
  }
};

export const clearWaterVesselPreferences = (): void => {
  try {
    Storage.removeItem("WATER_VESSEL_PREFERENCES");
  } catch {
    // Ignore storage errors
  }
};

/**
 * Tracks valid committed logs only. Strictly ignores NaN, zero, negative,
 * and extreme overflow (> 2500 ml) entries so auto-selection never skews.
 */
const isValidCommittedVesselLog = ({
  canonicalMl,
}: {
  canonicalMl: number;
}): boolean => {
  if (!Number.isFinite(canonicalMl)) return false;
  if (canonicalMl <= 0) return false;
  return canonicalMl <= EXTREME_OVERFLOW_THRESHOLD_ML;
};

export const recordValidCommittedVesselLog = (
  vesselId: WaterVesselId,
  canonicalMl: number,
): WaterVesselPreferences => {
  const prefs = loadWaterVesselPreferences();
  if (!isValidCommittedVesselLog({ canonicalMl })) {
    return prefs;
  }

  const nextPrefs: WaterVesselPreferences = {
    ...prefs,
    validLogCounts: {
      ...prefs.validLogCounts,
      [vesselId]: (prefs.validLogCounts[vesselId] ?? 0) + 1,
    },
  };
  saveWaterVesselPreferences(nextPrefs);
  return nextPrefs;
};

export const resolveFrequentValidVesselId = (
  validLogCounts: Partial<Record<WaterVesselId, number>>,
  vessels: readonly WaterVesselPreset[],
): WaterVesselId | null => {
  let bestId: WaterVesselId | null = null;
  let bestCount = 0;

  for (const vessel of vessels) {
    const count = validLogCounts[vessel.id] ?? 0;
    if (Number.isFinite(count) && count > bestCount) {
      bestCount = count;
      bestId = vessel.id;
    }
  }

  return bestId;
};

/**
 * Smart starting hero priority:
 * 1) Pinned preferred vessel
 * 2) Auto-selected vessel from frequent valid committed logs
 * 3) In-session hero vessel
 * 4) Default preset (standard_glass)
 */
export const resolveStartingHeroVessel = ({
  vessels,
  preferences,
  sessionVesselId,
}: {
  vessels: readonly WaterVesselPreset[];
  preferences: WaterVesselPreferences;
  sessionVesselId: WaterVesselId | null;
}): {
  vesselId: WaterVesselId;
  source: HeroSelectionSource;
} => {
  if (
    preferences.pinnedVesselId &&
    vessels.some((vessel) => vessel.id === preferences.pinnedVesselId)
  ) {
    return { vesselId: preferences.pinnedVesselId, source: "pinned" };
  }

  const frequentId = resolveFrequentValidVesselId(
    preferences.validLogCounts,
    vessels,
  );
  if (frequentId) {
    return { vesselId: frequentId, source: "frequent" };
  }

  if (
    sessionVesselId &&
    vessels.some((vessel) => vessel.id === sessionVesselId)
  ) {
    return { vesselId: sessionVesselId, source: "session" };
  }

  const fallbackId = vessels.some((vessel) => vessel.id === DEFAULT_VESSEL_ID)
    ? DEFAULT_VESSEL_ID
    : vessels[0]?.id ?? DEFAULT_VESSEL_ID;

  return { vesselId: fallbackId, source: "default" };
};
