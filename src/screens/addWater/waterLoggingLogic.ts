import { normalizeDigits } from "@/src/utils/consumedAt";

export type WaterDisplayUnit = "ml" | "oz";

export type WaterVesselBaseId =
  | "small_glass"
  | "standard_glass"
  | "ceramic_mug"
  | "tumbler"
  | "sports_bottle"
  | "liter_bottle"
  | "pitcher";

export type WaterVesselSilhouette = WaterVesselBaseId;

export type WaterVesselId = WaterVesselBaseId | (string & {});

export interface WaterVesselPreset {
  id: WaterVesselId;
  silhouette: WaterVesselSilhouette;
  capacityMl: number;
  defaultCapacityMl: number;
  minCapacityMl: number;
  maxCapacityMl: number;
  labelKey: string;
  isCustom?: boolean;
  customName?: string;
  baseTemplateId?: WaterVesselSilhouette;
}

export interface VesselCarouselOrder {
  startIds: WaterVesselId[];
  heroId: WaterVesselId;
  endIds: WaterVesselId[];
}

export interface OrderedVesselLayout {
  startSide: WaterVesselPreset[];
  hero: WaterVesselPreset;
  endSide: WaterVesselPreset[];
  /** Visual left-to-right array after RTL/LTR side mirroring. */
  visualOrder: WaterVesselPreset[];
  /** Logical start-to-end array (start side -> hero -> end side). */
  logicalOrder: WaterVesselPreset[];
}

export type AutoSwapReason = "manual" | "drag_up" | "drag_down";

export interface AutoSwapInfo {
  fromVesselId: WaterVesselId;
  toVesselId: WaterVesselId;
  reason: AutoSwapReason;
  previousOrder: VesselCarouselOrder;
}

export interface WaterDraftSnapshot {
  volumeMl: number;
  heroVesselId: WaterVesselId;
  carouselOrder: VesselCarouselOrder;
  autoSwap: AutoSwapInfo | null;
}

export type ManualParseResult =
  | { ok: true; ml: number }
  | { ok: false; error: "empty" | "invalid" | "nonPositive" };

export type HysteresisBoundaryState =
  | "normal"
  | "near_promote"
  | "near_demote"
  | "overflow";

export interface ScaleTick {
  ratio: number;
  ml: number;
  displayValue: string;
  label: string;
}

export interface SaveCooldownState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
}

/** Exact US fluid ounce conversion constant in milliliters. */
export const ML_PER_FL_OZ = 29.5735295625;

/** Single-entry overflow threshold in canonical milliliters. */
export const EXTREME_OVERFLOW_THRESHOLD_ML = 2500;

/** Deterministic cooldown duration for >2500 ml manual entries (4-5 s range). */
export const OVERFLOW_COOLDOWN_MS = 4500;

/** Auto-dismiss duration for draft-restored micro-feedback toast. */
export const RESTORE_FEEDBACK_MS = 3200;

/** Default vessel when no session preference exists. */
export const DEFAULT_VESSEL_ID: WaterVesselId = "standard_glass";

/** Hysteresis dead-band ratios to prevent rapid cup-swap jitter at rims. */
export const HYSTERESIS_UP_RATIO = 0.06;
export const HYSTERESIS_DOWN_RATIO = 0.1;
export const HYSTERESIS_MIN_MARGIN_ML = 15;

export const DEFAULT_WATER_VESSELS: readonly WaterVesselPreset[] = [
  {
    id: "small_glass",
    silhouette: "small_glass",
    capacityMl: 125,
    defaultCapacityMl: 125,
    minCapacityMl: 100,
    maxCapacityMl: 150,
    labelKey: "home.addWater.vessels.small_glass",
  },
  {
    id: "standard_glass",
    silhouette: "standard_glass",
    capacityMl: 250,
    defaultCapacityMl: 250,
    minCapacityMl: 200,
    maxCapacityMl: 250,
    labelKey: "home.addWater.vessels.standard_glass",
  },
  {
    id: "ceramic_mug",
    silhouette: "ceramic_mug",
    capacityMl: 330,
    defaultCapacityMl: 330,
    minCapacityMl: 300,
    maxCapacityMl: 350,
    labelKey: "home.addWater.vessels.ceramic_mug",
  },
  {
    id: "tumbler",
    silhouette: "tumbler",
    capacityMl: 480,
    defaultCapacityMl: 480,
    minCapacityMl: 450,
    maxCapacityMl: 500,
    labelKey: "home.addWater.vessels.tumbler",
  },
  {
    id: "sports_bottle",
    silhouette: "sports_bottle",
    capacityMl: 700,
    defaultCapacityMl: 700,
    minCapacityMl: 600,
    maxCapacityMl: 750,
    labelKey: "home.addWater.vessels.sports_bottle",
  },
  {
    id: "liter_bottle",
    silhouette: "liter_bottle",
    capacityMl: 1000,
    defaultCapacityMl: 1000,
    minCapacityMl: 1000,
    maxCapacityMl: 1000,
    labelKey: "home.addWater.vessels.liter_bottle",
  },
  {
    id: "pitcher",
    silhouette: "pitcher",
    capacityMl: 1750,
    defaultCapacityMl: 1750,
    minCapacityMl: 1500,
    maxCapacityMl: 2000,
    labelKey: "home.addWater.vessels.pitcher",
  },
] as const;

/* ---------------- Session-only hero preference (never persisted) ---------------- */

let sessionLastLoggedVesselId: WaterVesselId | null = null;

export const recordSessionLoggedVessel = (vesselId: WaterVesselId): void => {
  sessionLastLoggedVesselId = vesselId;
};

export const getSessionLastLoggedVessel = (): WaterVesselId | null =>
  sessionLastLoggedVesselId;

export const resetSessionWaterMemory = (): void => {
  sessionLastLoggedVesselId = null;
};

export const resolveInitialHeroVesselId = (
  vessels: readonly WaterVesselPreset[],
  sessionVesselId: WaterVesselId | null = sessionLastLoggedVesselId,
): WaterVesselId => {
  if (
    sessionVesselId &&
    vessels.some((vessel) => vessel.id === sessionVesselId)
  ) {
    return sessionVesselId;
  }
  if (vessels.some((vessel) => vessel.id === DEFAULT_VESSEL_ID)) {
    return DEFAULT_VESSEL_ID;
  }
  return vessels[0]?.id ?? DEFAULT_VESSEL_ID;
};

/* ---------------- Canonical ml / oz conversions ---------------- */

export const mlToOz = (ml: number): number => {
  if (!Number.isFinite(ml)) return 0;
  return ml / ML_PER_FL_OZ;
};

export const mlToDisplayOz = (ml: number): number => {
  if (!Number.isFinite(ml)) return 0;
  return Math.round(mlToOz(ml) * 10) / 10;
};

export const ozToMl = (oz: number): number => {
  if (!Number.isFinite(oz)) return 0;
  return Math.round(oz * ML_PER_FL_OZ);
};

export const convertInputToCanonicalMl = (
  value: number,
  unit: WaterDisplayUnit,
): number => {
  if (!Number.isFinite(value)) return Number.NaN;
  return unit === "oz" ? ozToMl(value) : Math.round(value);
};

export const formatVolumeNumber = (
  ml: number,
  unit: WaterDisplayUnit,
): string => {
  const safeMl = Number.isFinite(ml) ? Math.max(0, ml) : 0;
  if (unit === "oz") {
    const oz = mlToDisplayOz(safeMl);
    return Number.isInteger(oz) ? String(oz) : oz.toFixed(1);
  }
  return String(Math.round(safeMl));
};

/**
 * Formats volume with unit label and directional isolation so RTL layouts
 * keep numeric value + unit visually unambiguous (e.g. `250 ml` / `8.5 oz`).
 */
export const formatVolumeLabel = (
  ml: number,
  unit: WaterDisplayUnit,
  unitLabel: string,
  isRTL = false,
): string => {
  const numText = formatVolumeNumber(ml, unit);
  const core = `${numText} ${unitLabel}`;
  // Wrap in LTR isolate in RTL strings so digits stay anchored to their unit
  return isRTL ? `\u2066${core}\u2069` : core;
};

/** Always evaluate overflow strictly on canonical ml to prevent oz rounding jitter. */
export const isExtremeOverflow = (canonicalMl: number): boolean =>
  Number.isFinite(canonicalMl) && canonicalMl > EXTREME_OVERFLOW_THRESHOLD_ML;

export const parseManualWaterInput = (
  raw: string,
  unit: WaterDisplayUnit,
): ManualParseResult => {
  const normalized = normalizeDigits(raw)
    .replace(/٫/g, ".")
    .replace(/,/g, ".")
    .trim();

  if (!normalized) {
    return { ok: false, error: "empty" };
  }

  // Strictly reject anything that is not a plain finite decimal/integer number
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false, error: "invalid" };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: "invalid" };
  }

  if (parsed <= 0) {
    return { ok: false, error: "nonPositive" };
  }

  const canonicalMl = convertInputToCanonicalMl(parsed, unit);
  if (!Number.isFinite(canonicalMl) || canonicalMl <= 0) {
    return { ok: false, error: "nonPositive" };
  }

  return { ok: true, ml: canonicalMl };
};

/* ---------------- Vessel presets & directional carousel ordering ---------------- */

export const clampVesselCapacity = (
  vessel: Pick<WaterVesselPreset, "minCapacityMl" | "maxCapacityMl">,
  nextCapacityMl: number,
): number => {
  if (!Number.isFinite(nextCapacityMl)) return vessel.minCapacityMl;
  return Math.min(
    vessel.maxCapacityMl,
    Math.max(vessel.minCapacityMl, Math.round(nextCapacityMl)),
  );
};

export const createDefaultVesselList = (
  capacityOverrides?: Partial<Record<WaterVesselId, number>>,
): WaterVesselPreset[] =>
  DEFAULT_WATER_VESSELS.map((vessel) => {
    const override = capacityOverrides?.[vessel.id];
    const capacityMl =
      typeof override === "number" && Number.isFinite(override)
        ? clampVesselCapacity(vessel, override)
        : vessel.defaultCapacityMl;
    return {
      ...vessel,
      capacityMl,
    };
  });

export const getVesselById = (
  vessels: readonly WaterVesselPreset[],
  id: WaterVesselId,
): WaterVesselPreset =>
  vessels.find((vessel) => vessel.id === id) ??
  vessels[0] ??
  DEFAULT_WATER_VESSELS[1];

export const sortVesselsByCapacity = (
  vessels: readonly WaterVesselPreset[],
): WaterVesselPreset[] =>
  [...vessels].sort((a, b) => a.capacityMl - b.capacityMl);

export const getMaxPresetCapacityMl = (
  vessels: readonly WaterVesselPreset[],
): number =>
  vessels.reduce((max, vessel) => Math.max(max, vessel.capacityMl), 250);

/**
 * Orders side presets around the active center hero vessel in a
 * descending-to-ascending magnitude progression starting from the layout start edge.
 * For odd counts of side vessels, the extra vessel is placed on the starting side.
 */
export const buildInitialCarouselOrder = (
  vessels: readonly WaterVesselPreset[],
  heroId: WaterVesselId,
): VesselCarouselOrder => {
  const hero = getVesselById(vessels, heroId);
  const sideSortedAsc = sortVesselsByCapacity(
    vessels.filter((vessel) => vessel.id !== hero.id),
  );

  // Odd counts place the extra vessel on the starting side
  const startCount = Math.ceil(sideSortedAsc.length / 2);
  const startGroupDesc = sideSortedAsc.slice(0, startCount).reverse();
  const endGroupAsc = sideSortedAsc.slice(startCount);

  return {
    startIds: startGroupDesc.map((v) => v.id),
    heroId: hero.id,
    endIds: endGroupAsc.map((v) => v.id),
  };
};

export const resolveOrderedVesselLayout = (
  vessels: readonly WaterVesselPreset[],
  order: VesselCarouselOrder,
  isRTL = false,
): OrderedVesselLayout => {
  const map = new Map(vessels.map((vessel) => [vessel.id, vessel]));
  const hero = map.get(order.heroId) ?? getVesselById(vessels, order.heroId);
  const startSide = order.startIds
    .map((id) => map.get(id))
    .filter((vessel): vessel is WaterVesselPreset => Boolean(vessel));
  const endSide = order.endIds
    .map((id) => map.get(id))
    .filter((vessel): vessel is WaterVesselPreset => Boolean(vessel));

  const logicalOrder = [...startSide, hero, ...endSide];
  // Mirror ONLY left/right side ordering on RTL vs LTR without altering capacities or IDs
  const visualOrder = isRTL
    ? [...endSide.slice().reverse(), hero, ...startSide.slice().reverse()]
    : logicalOrder;

  return {
    startSide,
    hero,
    endSide,
    visualOrder,
    logicalOrder,
  };
};

/**
 * Swaps a tapped side vessel into the center hero slot while moving the
 * previous center hero vessel into the exact tapped slot, preserving stable IDs.
 */
export const swapSideVesselWithHero = (
  order: VesselCarouselOrder,
  tappedId: WaterVesselId,
): VesselCarouselOrder => {
  if (tappedId === order.heroId) return order;

  const startIdx = order.startIds.indexOf(tappedId);
  if (startIdx !== -1) {
    const nextStart = [...order.startIds];
    nextStart[startIdx] = order.heroId;
    return {
      startIds: nextStart,
      heroId: tappedId,
      endIds: [...order.endIds],
    };
  }

  const endIdx = order.endIds.indexOf(tappedId);
  if (endIdx !== -1) {
    const nextEnd = [...order.endIds];
    nextEnd[endIdx] = order.heroId;
    return {
      startIds: [...order.startIds],
      heroId: tappedId,
      endIds: nextEnd,
    };
  }

  return order;
};

/* ---------------- Hysteresis auto-swap logic ---------------- */

export const getPromoteMarginMl = (capacityMl: number): number =>
  Math.max(HYSTERESIS_MIN_MARGIN_ML, Math.round(capacityMl * HYSTERESIS_UP_RATIO));

export const getDemoteMarginMl = (smallerCapacityMl: number): number =>
  Math.max(
    HYSTERESIS_MIN_MARGIN_ML,
    Math.round(smallerCapacityMl * HYSTERESIS_DOWN_RATIO),
  );

export const resolveAutoSwapForVolume = ({
  volumeMl,
  currentVesselId,
  vessels,
  source,
  isStrongDownDrag = false,
}: {
  volumeMl: number;
  currentVesselId: WaterVesselId;
  vessels: readonly WaterVesselPreset[];
  source: "manual" | "drag";
  isStrongDownDrag?: boolean;
}): {
  nextVesselId: WaterVesselId;
  reason: AutoSwapReason | null;
} => {
  if (!Number.isFinite(volumeMl) || volumeMl <= 0) {
    return { nextVesselId: currentVesselId, reason: null };
  }

  const sorted = sortVesselsByCapacity(vessels);
  const currentIdx = sorted.findIndex((v) => v.id === currentVesselId);
  if (currentIdx === -1) {
    return { nextVesselId: currentVesselId, reason: null };
  }

  const current = sorted[currentIdx];

  if (source === "manual") {
    // Manual entry auto-promotes immediately once value exceeds active vessel capacity
    if (volumeMl > current.capacityMl && currentIdx < sorted.length - 1) {
      const target =
        sorted.find((v) => v.capacityMl >= volumeMl) ??
        sorted[sorted.length - 1];
      if (target && target.id !== current.id) {
        return { nextVesselId: target.id, reason: "manual" };
      }
    }
    return { nextVesselId: currentVesselId, reason: null };
  }

  // Gesture-driven drag applies hysteresis dead-band to prevent rim jitter
  const promoteThreshold =
    current.capacityMl + getPromoteMarginMl(current.capacityMl);
  if (volumeMl > promoteThreshold && currentIdx < sorted.length - 1) {
    const nextVessel = sorted[currentIdx + 1];
    return { nextVesselId: nextVessel.id, reason: "drag_up" };
  }

  if (isStrongDownDrag && currentIdx > 0) {
    const smallerVessel = sorted[currentIdx - 1];
    const demoteThreshold =
      smallerVessel.capacityMl - getDemoteMarginMl(smallerVessel.capacityMl);
    if (volumeMl <= demoteThreshold) {
      return { nextVesselId: smallerVessel.id, reason: "drag_down" };
    }
  }

  return { nextVesselId: currentVesselId, reason: null };
};

export const getHysteresisBoundaryState = (
  volumeMl: number,
  currentVessel: WaterVesselPreset,
  vessels: readonly WaterVesselPreset[],
): HysteresisBoundaryState => {
  if (isExtremeOverflow(volumeMl)) {
    return "overflow";
  }
  const sorted = sortVesselsByCapacity(vessels);
  const currentIdx = sorted.findIndex((v) => v.id === currentVessel.id);
  if (currentIdx === -1) return "normal";

  if (
    currentIdx < sorted.length - 1 &&
    volumeMl > currentVessel.capacityMl &&
    volumeMl <=
      currentVessel.capacityMl + getPromoteMarginMl(currentVessel.capacityMl)
  ) {
    return "near_promote";
  }

  if (currentIdx > 0) {
    const smaller = sorted[currentIdx - 1];
    const demoteThreshold =
      smaller.capacityMl - getDemoteMarginMl(smaller.capacityMl);
    if (volumeMl > demoteThreshold && volumeMl <= smaller.capacityMl) {
      return "near_demote";
    }
  }

  return "normal";
};

/* ---------------- Scale ticks, snapshots & cooldown helpers ---------------- */

export const getScaleTicks = (
  capacityMl: number,
  unit: WaterDisplayUnit,
  unitLabel: string,
  isRTL = false,
): ScaleTick[] => {
  const safeCapacity = Math.max(50, Math.round(capacityMl));
  const ratios = [0, 0.25, 0.5, 0.75, 1];
  return ratios.map((ratio) => {
    const ml = Math.round(safeCapacity * ratio);
    const displayValue = formatVolumeNumber(ml, unit);
    return {
      ratio,
      ml,
      displayValue,
      label: formatVolumeLabel(ml, unit, unitLabel, isRTL),
    };
  });
};

export const shouldUpdateLastValidSnapshot = (volumeMl: number): boolean =>
  Number.isFinite(volumeMl) &&
  volumeMl > 0 &&
  volumeMl <= EXTREME_OVERFLOW_THRESHOLD_ML;

export const cloneSnapshot = (
  snapshot: WaterDraftSnapshot,
): WaterDraftSnapshot => ({
  volumeMl: snapshot.volumeMl,
  heroVesselId: snapshot.heroVesselId,
  carouselOrder: {
    startIds: [...snapshot.carouselOrder.startIds],
    heroId: snapshot.carouselOrder.heroId,
    endIds: [...snapshot.carouselOrder.endIds],
  },
  autoSwap: snapshot.autoSwap
    ? {
        ...snapshot.autoSwap,
        previousOrder: {
          startIds: [...snapshot.autoSwap.previousOrder.startIds],
          heroId: snapshot.autoSwap.previousOrder.heroId,
          endIds: [...snapshot.autoSwap.previousOrder.endIds],
        },
      }
    : null,
});

export const computeSaveCooldownState = (
  startedAtMs: number | null,
  nowMs: number,
  totalMs = OVERFLOW_COOLDOWN_MS,
): SaveCooldownState => {
  if (startedAtMs === null) {
    return { active: false, remainingMs: 0, totalMs };
  }
  const elapsed = Math.max(0, nowMs - startedAtMs);
  const remainingMs = Math.max(0, totalMs - elapsed);
  return {
    active: remainingMs > 0,
    remainingMs,
    totalMs,
  };
};

export const getVesselFillRatio = (
  volumeMl: number,
  capacityMl: number,
): number => {
  if (!Number.isFinite(volumeMl) || volumeMl <= 0) return 0;
  if (!Number.isFinite(capacityMl) || capacityMl <= 0) return 0;
  return Math.min(1, Math.max(0, volumeMl / capacityMl));
};

export const computeDragVolumeMl = ({
  dragRatio,
  activeCapacityMl,
  maxAllowedMl,
}: {
  dragRatio: number;
  activeCapacityMl: number;
  maxAllowedMl: number;
}): number => {
  const clampedRatio = Math.min(1.18, Math.max(0, dragRatio));
  const rawMl = Math.round(clampedRatio * activeCapacityMl);
  return Math.min(maxAllowedMl, Math.max(0, rawMl));
};
