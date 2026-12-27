import type {
  HandCalibrationSession,
  ServingMappingInput,
} from "@/src/types/handCalibration";
import { BUCKET_SHIFT_GATE_MAX_RATIO } from "./constants";
import { buildServingMappingInput } from "./metrics";

export type AbstractSizeBucket = "S" | "M" | "L" | "XL";

export interface BucketShiftGateResult {
  passed: boolean;
  shiftRatio: number;
  maxShiftRatio: number;
  shiftedCount: number;
  totalCount: number;
}

/**
 * Classifies a physical dimension (mm) into an abstract size bucket (S/M/L/XL).
 * Strictly dimensional — NO food catalog, NO food densities, NO food states.
 */
const DEFAULT_DIMENSION_THRESHOLDS = {
  sMax: 74,
  mMax: 84,
  lMax: 94,
};

export const classifyDimensionBucket = (
  valueMm: number,
  thresholds: { sMax: number; mMax: number; lMax: number } = DEFAULT_DIMENSION_THRESHOLDS,
): AbstractSizeBucket => {
  if (valueMm <= thresholds.sMax) return "S";
  if (valueMm <= thresholds.mMax) return "M";
  if (valueMm <= thresholds.lMax) return "L";
  return "XL";
};

/**
 * Evaluates the Shadow Mode **Bucket Shift Gate** (default <= 10%).
 * Compares baseline vs shadow abstract bucket sequences element-wise.
 */
export const evaluateBucketShiftGate = (
  baselineBuckets: readonly AbstractSizeBucket[],
  shadowBuckets: readonly AbstractSizeBucket[],
  maxShiftRatio: number = BUCKET_SHIFT_GATE_MAX_RATIO,
): BucketShiftGateResult => {
  const totalCount = Math.min(baselineBuckets.length, shadowBuckets.length);
  if (totalCount === 0) {
    return {
      passed: true,
      shiftRatio: 0,
      maxShiftRatio,
      shiftedCount: 0,
      totalCount: 0,
    };
  }

  let shiftedCount = 0;
  for (let i = 0; i < totalCount; i += 1) {
    if (baselineBuckets[i] !== shadowBuckets[i]) {
      shiftedCount += 1;
    }
  }

  const shiftRatio = Math.round((shiftedCount / totalCount) * 10_000) / 10_000;
  return {
    passed: shiftRatio <= maxShiftRatio + 1e-9,
    shiftRatio,
    maxShiftRatio,
    shiftedCount,
    totalCount,
  };
};

export interface ShadowModeReport {
  shadowMode: true;
  mappingInput: ServingMappingInput;
  bucketShiftGate: BucketShiftGateResult;
  baselineBuckets: AbstractSizeBucket[];
  shadowBuckets: AbstractSizeBucket[];
}

/**
 * Runs `ServingMappingInput` strictly in **Shadow Mode** (read-only evaluation;
 * never modifies live meals or loads a 13,000-item catalog or food densities).
 */
export const buildShadowModeReport = (
  baselineSession: HandCalibrationSession,
  shadowSession: HandCalibrationSession,
  nowIso: string = shadowSession.updatedAt,
): ShadowModeReport => {
  const mappingInput = buildServingMappingInput(shadowSession, nowIso);
  const toBuckets = (s: HandCalibrationSession): AbstractSizeBucket[] => [
    classifyDimensionBucket(s.handMetrics.palm.widthMm, {
      sMax: 74,
      mMax: 84,
      lMax: 94,
    }),
    classifyDimensionBucket(s.handMetrics.palm.lengthMm, {
      sMax: 92,
      mMax: 104,
      lMax: 116,
    }),
    classifyDimensionBucket(s.handMetrics.fist.widthMm, {
      sMax: 76,
      mMax: 88,
      lMax: 100,
    }),
    classifyDimensionBucket(s.handMetrics.thumb.lengthMm, {
      sMax: 50,
      mMax: 58,
      lMax: 66,
    }),
    classifyDimensionBucket(s.handMetrics.cuppedHand.medianMm, {
      sMax: 68,
      mMax: 78,
      lMax: 88,
    }),
  ];

  const baselineBuckets = toBuckets(baselineSession);
  const shadowBuckets = toBuckets(shadowSession);
  const bucketShiftGate = evaluateBucketShiftGate(
    baselineBuckets,
    shadowBuckets,
    BUCKET_SHIFT_GATE_MAX_RATIO,
  );

  return {
    shadowMode: true,
    mappingInput,
    bucketShiftGate,
    baselineBuckets,
    shadowBuckets,
  };
};
