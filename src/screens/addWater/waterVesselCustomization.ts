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

export const isShapeCustomized = (
  shape: VesselShapeConfig | undefined,
  baseTemplateId: WaterVesselSilhouette,
): boolean => {
  if (!shape) return false;
  const base =
    DEFAULT_VESSEL_SHAPES[baseTemplateId] ??
    DEFAULT_VESSEL_SHAPES.standard_glass;
  return (
    shape.topWidthPct !== base.topWidthPct ||
    shape.waistWidthPct !== base.waistWidthPct ||
    shape.baseWidthPct !== base.baseWidthPct ||
    shape.heightPct !== base.heightPct ||
    shape.handleSide !== base.handleSide ||
    shape.hasLid !== base.hasLid ||
    shape.hasStraw !== base.hasStraw ||
    shape.hasSpout !== base.hasSpout
  );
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

  // Safe inner canvas leaving room for handles/spouts (x: 16..84) and lid/straw (y: 16..91)
  const centerX = 50;
  const maxInnerWidth = 62;
  const bottomY = 91;
  const maxInnerHeight = 72;

  const height = (shape.heightPct / 100) * maxInnerHeight;
  const topY = Math.round((bottomY - height) * 10) / 10;
  const waistY = Math.round((topY + height * 0.48) * 10) / 10;

  const topHalf = ((shape.topWidthPct / 100) * maxInnerWidth) / 2;
  const waistHalf = ((shape.waistWidthPct / 100) * maxInnerWidth) / 2;
  const baseHalf = ((shape.baseWidthPct / 100) * maxInnerWidth) / 2;

  const tlX = centerX - topHalf;
  const trX = centerX + topHalf;
  const wlX = centerX - waistHalf;
  const wrX = centerX + waistHalf;
  const blX = centerX - baseHalf;
  const brX = centerX + baseHalf;
  const radius = Math.min(7, baseHalf * 0.4);

  const fmt = (n: number) => Math.round(n * 10) / 10;

  const body = [
    `M ${fmt(tlX)} ${fmt(topY)}`,
    `L ${fmt(trX)} ${fmt(topY)}`,
    `Q ${fmt(wrX)} ${fmt(waistY)} ${fmt(brX)} ${fmt(bottomY - radius)}`,
    `Q ${fmt(brX)} ${fmt(bottomY)} ${fmt(brX - radius)} ${fmt(bottomY)}`,
    `L ${fmt(blX + radius)} ${fmt(bottomY)}`,
    `Q ${fmt(blX)} ${fmt(bottomY)} ${fmt(blX)} ${fmt(bottomY - radius)}`,
    `Q ${fmt(wlX)} ${fmt(waistY)} ${fmt(tlX)} ${fmt(topY)}`,
    "Z",
  ].join(" ");

  const details: string[] = [];

  // Resolve visual handle/spout side respecting RTL mirroring
  const resolveSide = (side: "start" | "end"): "left" | "right" => {
    if (isRTL) {
      return side === "start" ? "right" : "left";
    }
    return side === "start" ? "left" : "right";
  };

  if (shape.handleSide !== "none") {
    const visualSide = resolveSide(shape.handleSide);
    const hTopY = fmt(topY + height * 0.22);
    const hBotY = fmt(topY + height * 0.68);
    if (visualSide === "right") {
      const attachX = fmt(Math.max(trX, wrX) - 2);
      const outerX = fmt(Math.min(94, attachX + 12));
      details.push(
        `M ${attachX} ${hTopY} Q ${outerX} ${hTopY} ${outerX} ${fmt((hTopY + hBotY) / 2)} Q ${outerX} ${hBotY} ${attachX} ${hBotY}`,
      );
    } else {
      const attachX = fmt(Math.min(tlX, wlX) + 2);
      const outerX = fmt(Math.max(6, attachX - 12));
      details.push(
        `M ${attachX} ${hTopY} Q ${outerX} ${hTopY} ${outerX} ${fmt((hTopY + hBotY) / 2)} Q ${outerX} ${hBotY} ${attachX} ${hBotY}`,
      );
    }
  }

  if (shape.hasSpout) {
    const spoutSide: "left" | "right" =
      shape.handleSide === "end"
        ? resolveSide("start")
        : shape.handleSide === "start"
          ? resolveSide("end")
          : resolveSide("start");
    if (spoutSide === "left") {
      const tipX = fmt(Math.max(6, tlX - 9));
      details.push(`M ${fmt(tlX)} ${fmt(topY)} L ${tipX} ${fmt(topY + 4)} L ${fmt(tlX)} ${fmt(topY + 12)}`);
    } else {
      const tipX = fmt(Math.min(94, trX + 9));
      details.push(`M ${fmt(trX)} ${fmt(topY)} L ${tipX} ${fmt(topY + 4)} L ${fmt(trX)} ${fmt(topY + 12)}`);
    }
  }

  if (shape.hasLid) {
    const lidL = fmt(Math.max(12, tlX - 3));
    const lidR = fmt(Math.min(88, trX + 3));
    const lidTopY = fmt(Math.max(9, topY - 7));
    details.push(
      `M ${lidL} ${fmt(topY)} L ${fmt(lidL + 2)} ${lidTopY} L ${fmt(lidR - 2)} ${lidTopY} L ${lidR} ${fmt(topY)} Z`,
    );
  }

  if (shape.hasStraw) {
    const strawBaseY = fmt(Math.max(9, shape.hasLid ? topY - 7 : topY));
    const strawTipY = fmt(Math.max(3, strawBaseY - 10));
    const strawX = fmt(centerX + (isRTL ? -4 : 4));
    const strawTipX = fmt(strawX + (isRTL ? -6 : 6));
    details.push(`M ${strawX} ${strawBaseY} L ${strawTipX} ${strawTipY}`);
  }

  return {
    body,
    detail: details.join(" "),
    fillTopY: topY,
    fillBottomY: bottomY,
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

export const loadWaterVesselPreferences = (): WaterVesselPreferences => {
  const empty = createEmptyVesselPreferences();
  try {
    const raw = Storage.getItem("WATER_VESSEL_PREFERENCES");
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<WaterVesselPreferences>;
    if (!parsed || typeof parsed !== "object") return empty;

    const capacityOverrides: Partial<Record<WaterVesselId, number>> = {};
    if (parsed.capacityOverrides && typeof parsed.capacityOverrides === "object") {
      for (const [key, val] of Object.entries(parsed.capacityOverrides)) {
        if (
          isBaseVesselId(key) &&
          typeof val === "number" &&
          Number.isFinite(val) &&
          val > 0
        ) {
          capacityOverrides[key] = clampCustomVesselCapacity(val, val);
        }
      }
    }

    const shapeOverrides: Partial<Record<WaterVesselId, VesselShapeConfig>> = {};
    if (parsed.shapeOverrides && typeof parsed.shapeOverrides === "object") {
      for (const [key, val] of Object.entries(parsed.shapeOverrides)) {
        if (isBaseVesselId(key) && val && typeof val === "object") {
          shapeOverrides[key] = clampVesselShape(
            val as Partial<VesselShapeConfig>,
            key,
          );
        }
      }
    }

    const customVessels: CustomWaterVessel[] = [];
    if (Array.isArray(parsed.customVessels)) {
      const seenIds = new Set<string>();
      for (const entry of parsed.customVessels) {
        if (!entry || typeof entry !== "object") continue;
        const candidate = entry as Partial<CustomWaterVessel>;
        if (!isCustomVesselId(candidate.id) || seenIds.has(candidate.id)) {
          continue;
        }
        const baseTemplateId: WaterVesselSilhouette = isBaseVesselId(
          candidate.baseTemplateId,
        )
          ? candidate.baseTemplateId
          : "standard_glass";
        const basePreset =
          DEFAULT_WATER_VESSELS.find((v) => v.id === baseTemplateId) ??
          DEFAULT_WATER_VESSELS[1];
        const capacityMl = clampCustomVesselCapacity(
          typeof candidate.capacityMl === "number"
            ? candidate.capacityMl
            : basePreset.defaultCapacityMl,
          basePreset.defaultCapacityMl,
        );
        const shape = clampVesselShape(
          candidate.shape && typeof candidate.shape === "object"
            ? candidate.shape
            : {},
          baseTemplateId,
        );
        const name =
          typeof candidate.name === "string" && candidate.name.trim().length > 0
            ? candidate.name.trim().slice(0, 28)
            : undefined;
        seenIds.add(candidate.id);
        customVessels.push({
          id: candidate.id,
          baseTemplateId,
          name,
          capacityMl,
          shape,
        });
      }
    }

    const validCustomIdSet = new Set(customVessels.map((v) => v.id));
    const isKnownId = (id: unknown): id is WaterVesselId =>
      isBaseVesselId(id) || (typeof id === "string" && validCustomIdSet.has(id));

    const validLogCounts: Partial<Record<WaterVesselId, number>> = {};
    if (parsed.validLogCounts && typeof parsed.validLogCounts === "object") {
      for (const [key, val] of Object.entries(parsed.validLogCounts)) {
        if (
          isKnownId(key) &&
          typeof val === "number" &&
          Number.isFinite(val) &&
          val > 0
        ) {
          validLogCounts[key] = Math.floor(val);
        }
      }
    }

    const pinnedVesselId = isKnownId(parsed.pinnedVesselId)
      ? parsed.pinnedVesselId
      : null;

    return {
      capacityOverrides,
      shapeOverrides,
      customVessels,
      pinnedVesselId,
      validLogCounts,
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
export const recordValidCommittedVesselLog = (
  vesselId: WaterVesselId,
  canonicalMl: number,
): WaterVesselPreferences => {
  const prefs = loadWaterVesselPreferences();
  if (
    !Number.isFinite(canonicalMl) ||
    canonicalMl <= 0 ||
    canonicalMl > EXTREME_OVERFLOW_THRESHOLD_ML
  ) {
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
