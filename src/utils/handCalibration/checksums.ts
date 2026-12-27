import type {
  BlockChecksums,
  CalibrationBlockKey,
  HandCalibrationSession,
  HandMetrics,
  OptionalCorrections,
  ScreenCalibration,
  StorageErrorCode,
} from "@/src/types/handCalibration";
import {
  HAND_CALIBRATION_VERSIONS,
  HISTORY_LIMITS,
  NUMERIC_AUDIT_CODES,
  NUMERIC_ERROR_CODES,
} from "./constants";
import {
  blockChecksumsSchema,
  handMetricsSchema,
  optionalCorrectionsSchema,
  profileLabelSchema,
  screenCalibrationSchema,
} from "./schemas";

/**
 * Deterministic canonical JSON serialization with lexicographically sorted keys.
 * Strips `undefined` object properties so semantically identical objects hash identically.
 */
export const canonicalStringify = (value: unknown): string => {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort((left, right) => left.localeCompare(right));
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(record[k])}`)
    .join(",")}}`;
};

const roundStable = (value: number, precision = 1e4): number =>
  Math.round(value * precision) / precision;

/**
 * Pure JS deterministic 64-bit hex digest (dual-lane 32-bit FNV-1a with avalanche mix).
 * Safe on iOS Hermes, Android Hermes, Web, and Node without native crypto dependencies.
 */
export const hashCanonical64 = (input: string): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  // Final avalanche mix
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;

  h2 ^= h2 >>> 15;
  h2 = Math.imul(h2, 0x2c1b3c6d);
  h2 ^= h2 >>> 12;
  h2 = Math.imul(h2, 0x297a2d39);
  h2 ^= h2 >>> 15;

  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${part1}${part2}`;
};

export const computeBlockChecksum = (payload: unknown): string =>
  hashCanonical64(canonicalStringify(payload));

/**
 * Computes a stable, non-PII fingerprint of the physical screen calibration basis.
 * - Normalizes `pxPerMmX`/`pxPerMmY` back to 0° canonical orientation when `pivotLock` is true,
 *   so rotating 0° <-> 90° with pivot lock preserves the same fingerprint.
 * - Explicitly EXCLUDES `browserZoom`, `dwellMs`, `contactPointsOverlay`, `verifiedAt`,
 *   `driftRatio`, `lockReason`, `viewportLocked`, and `safeAreaInsets` so display-only
 *   UI/zoom changes do not forge or invalidate physical calibration identity.
 */
export const computeCalibrationFingerprint = (
  screen: Pick<
    ScreenCalibration,
    | "method"
    | "orientationDeg"
    | "pivotLock"
    | "generationId"
    | "pxPerMmX"
    | "pxPerMmY"
    | "cardScale"
    | "offsetBiasMm"
  >,
): string => {
  const canonicalPxPerMmX =
    screen.pivotLock && screen.orientationDeg === 90
      ? screen.pxPerMmY
      : screen.pxPerMmX;
  const canonicalPxPerMmY =
    screen.pivotLock && screen.orientationDeg === 90
      ? screen.pxPerMmX
      : screen.pxPerMmY;
  const canonicalOffsetX =
    screen.pivotLock && screen.orientationDeg === 90
      ? screen.offsetBiasMm.y
      : screen.offsetBiasMm.x;
  const canonicalOffsetY =
    screen.pivotLock && screen.orientationDeg === 90
      ? screen.offsetBiasMm.x
      : screen.offsetBiasMm.y;

  return hashCanonical64(
    canonicalStringify({
      method: screen.method,
      generationId: screen.generationId,
      pxPerMmX: roundStable(canonicalPxPerMmX),
      pxPerMmY: roundStable(canonicalPxPerMmY),
      cardScale: roundStable(screen.cardScale),
      offsetX: roundStable(canonicalOffsetX),
      offsetY: roundStable(canonicalOffsetY),
    }),
  );
};

export const computeBlockChecksums = (blocks: {
  screenCalibration: ScreenCalibration;
  handMetrics: HandMetrics;
  optionalCorrections: OptionalCorrections;
}): BlockChecksums => ({
  screen: computeBlockChecksum(blocks.screenCalibration),
  metrics: computeBlockChecksum(blocks.handMetrics),
  corrections: computeBlockChecksum(blocks.optionalCorrections),
});

export interface BlockVerificationMap {
  screen: boolean;
  metrics: boolean;
  corrections: boolean;
}

export const verifyBlockChecksums = (
  session: Pick<
    HandCalibrationSession,
    | "screenCalibration"
    | "handMetrics"
    | "optionalCorrections"
    | "blockChecksums"
  >,
): BlockVerificationMap => {
  const expected = computeBlockChecksums(session);
  return {
    screen: session.blockChecksums.screen === expected.screen,
    metrics: session.blockChecksums.metrics === expected.metrics,
    corrections: session.blockChecksums.corrections === expected.corrections,
  };
};

export type BlockRecoveryStatus =
  | "ok"
  | "upgraded"
  | "partial_recovery"
  | "fallback";

export interface RecoverSessionBlocksResult {
  session: HandCalibrationSession;
  status: BlockRecoveryStatus;
  recoveredBlocks: CalibrationBlockKey[];
  checksumResults: BlockVerificationMap;
  storageErrorCode: StorageErrorCode;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const sortNewestFirst = (
  sessions: readonly HandCalibrationSession[],
): HandCalibrationSession[] =>
  [...sessions].sort((a, b) => {
    const tA = Date.parse(a.updatedAt);
    const tB = Date.parse(b.updatedAt);
    const nA = Number.isFinite(tA) ? tA : 0;
    const nB = Number.isFinite(tB) ? tB : 0;
    return nB - nA;
  });

const validateSingleBlock = <T>(
  block: CalibrationBlockKey,
  rawBlock: unknown,
  expectedChecksum: string | undefined,
  parser: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } },
): { valid: true; data: T } | { valid: false } => {
  if (!expectedChecksum || !/^[a-f0-9]{16}$/.test(expectedChecksum)) {
    return { valid: false };
  }
  const parsed = parser.safeParse(rawBlock);
  if (!parsed.success) {
    return { valid: false };
  }
  const actual = computeBlockChecksum(parsed.data);
  if (actual !== expectedChecksum) {
    return { valid: false };
  }
  // Ensure block key is referenced in exhaustive checks
  if (block !== "screen" && block !== "metrics" && block !== "corrections") {
    return { valid: false };
  }
  return { valid: true, data: parsed.data };
};

const findLatestValidBlock = <T>(
  block: CalibrationBlockKey,
  candidatesNewestFirst: readonly HandCalibrationSession[],
  parser: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } },
): T | null => {
  for (const session of candidatesNewestFirst) {
    const rawBlock =
      block === "screen"
        ? session.screenCalibration
        : block === "metrics"
          ? session.handMetrics
          : session.optionalCorrections;
    const check = validateSingleBlock(
      block,
      rawBlock,
      session.blockChecksums?.[block],
      parser,
    );
    if (check.valid) {
      return check.data;
    }
  }
  return null;
};

const appendNumericError = (
  ring: readonly { seq: number; code: number; tsMs: number }[],
  code: StorageErrorCode,
  tsMs: number,
) => {
  const nextSeq = ring.length > 0 ? ring[ring.length - 1].seq + 1 : 1;
  return [...ring, { seq: nextSeq, code: NUMERIC_ERROR_CODES[code], tsMs }].slice(
    -HISTORY_LIMITS.maxErrorRingEntries,
  );
};

const appendNumericAudit = (
  trail: readonly { seq: number; code: number; value: number; tsMs: number }[],
  code: number,
  value: number,
  tsMs: number,
) => {
  const nextSeq = trail.length > 0 ? trail[trail.length - 1].seq + 1 : 1;
  return [...trail, { seq: nextSeq, code, value, tsMs }].slice(
    -HISTORY_LIMITS.maxAuditTrailEntries,
  );
};

/**
 * Validates and recovers a persisted session using per-block checksums and
 * "latest valid after upgrade" recovery across prior snapshots.
 */
export const recoverSessionBlocks = (
  candidate: unknown,
  fallbackBaseline: HandCalibrationSession,
  options: {
    currentSchemaVersion?: number;
    previousValidSessions?: readonly HandCalibrationSession[];
    nowIso?: string;
  } = {},
): RecoverSessionBlocksResult => {
  const currentSchemaVersion =
    options.currentSchemaVersion ?? HAND_CALIBRATION_VERSIONS.schemaVersion;
  const nowIso = options.nowIso ?? fallbackBaseline.updatedAt;
  const tsMs = Number.isFinite(Date.parse(nowIso)) ? Date.parse(nowIso) : 0;
  const historyNewestFirst = sortNewestFirst([
    ...(options.previousValidSessions ?? []),
    fallbackBaseline,
  ]);

  if (!isRecord(candidate)) {
    const recoveredFrom = historyNewestFirst[0] ?? fallbackBaseline;
    const checksums = computeBlockChecksums(recoveredFrom);
    return {
      session: {
        ...recoveredFrom,
        schemaVersion: currentSchemaVersion,
        state: "partial_recovery",
        blockChecksums: checksums,
        storageErrorCode: "CORRUPT_JSON",
        errorRing: appendNumericError(
          recoveredFrom.errorRing,
          "CORRUPT_JSON",
          tsMs,
        ),
        auditTrail: appendNumericAudit(
          recoveredFrom.auditTrail,
          NUMERIC_AUDIT_CODES.CHECKSUM_RECOVERY,
          3,
          tsMs,
        ),
        recoveredBlocks: ["screen", "metrics", "corrections"],
        updatedAt: nowIso,
      },
      status: "fallback",
      recoveredBlocks: ["screen", "metrics", "corrections"],
      checksumResults: { screen: false, metrics: false, corrections: false },
      storageErrorCode: "CORRUPT_JSON",
    };
  }

  const parsedChecksums = blockChecksumsSchema.safeParse(
    candidate.blockChecksums,
  );
  const checksumsInput = parsedChecksums.success
    ? parsedChecksums.data
    : undefined;

  const screenCheck = validateSingleBlock<ScreenCalibration>(
    "screen",
    candidate.screenCalibration,
    checksumsInput?.screen,
    screenCalibrationSchema,
  );
  const metricsCheck = validateSingleBlock<HandMetrics>(
    "metrics",
    candidate.handMetrics,
    checksumsInput?.metrics,
    handMetricsSchema,
  );
  const correctionsCheck = validateSingleBlock<OptionalCorrections>(
    "corrections",
    candidate.optionalCorrections,
    checksumsInput?.corrections,
    optionalCorrectionsSchema,
  );

  const checksumResults: BlockVerificationMap = {
    screen: screenCheck.valid,
    metrics: metricsCheck.valid,
    corrections: correctionsCheck.valid,
  };

  const recoveredBlocks: CalibrationBlockKey[] = [];

  const screenCalibration = screenCheck.valid
    ? screenCheck.data
    : (() => {
        recoveredBlocks.push("screen");
        return (
          findLatestValidBlock(
            "screen",
            historyNewestFirst,
            screenCalibrationSchema,
          ) ?? fallbackBaseline.screenCalibration
        );
      })();

  const handMetrics = metricsCheck.valid
    ? metricsCheck.data
    : (() => {
        recoveredBlocks.push("metrics");
        return (
          findLatestValidBlock(
            "metrics",
            historyNewestFirst,
            handMetricsSchema,
          ) ?? fallbackBaseline.handMetrics
        );
      })();

  const optionalCorrections = correctionsCheck.valid
    ? correctionsCheck.data
    : (() => {
        recoveredBlocks.push("corrections");
        return (
          findLatestValidBlock(
            "corrections",
            historyNewestFirst,
            optionalCorrectionsSchema,
          ) ?? fallbackBaseline.optionalCorrections
        );
      })();

  const candidateSchemaVersion =
    typeof candidate.schemaVersion === "number" &&
    Number.isInteger(candidate.schemaVersion) &&
    candidate.schemaVersion > 0
      ? candidate.schemaVersion
      : currentSchemaVersion;

  const schemaChanged = candidateSchemaVersion !== currentSchemaVersion;
  const blockChecksums = computeBlockChecksums({
    screenCalibration,
    handMetrics,
    optionalCorrections,
  });

  const existingErrorRing = Array.isArray(candidate.errorRing)
    ? candidate.errorRing
        .filter(
          (e): e is { seq: number; code: number; tsMs: number } =>
            isRecord(e) &&
            typeof e.seq === "number" &&
            typeof e.code === "number" &&
            typeof e.tsMs === "number",
        )
        .slice(-HISTORY_LIMITS.maxErrorRingEntries)
    : [];

  const existingAuditTrail = Array.isArray(candidate.auditTrail)
    ? candidate.auditTrail
        .filter(
          (e): e is { seq: number; code: number; value: number; tsMs: number } =>
            isRecord(e) &&
            typeof e.seq === "number" &&
            typeof e.code === "number" &&
            typeof e.value === "number" &&
            typeof e.tsMs === "number",
        )
        .slice(-HISTORY_LIMITS.maxAuditTrailEntries)
    : [];

  const calibrationId =
    typeof candidate.calibrationId === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/.test(candidate.calibrationId)
      ? candidate.calibrationId
      : fallbackBaseline.calibrationId;

  const importedFromId =
    typeof candidate.importedFromId === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/.test(candidate.importedFromId)
      ? candidate.importedFromId
      : undefined;

  const parsedProfileLabel = profileLabelSchema.safeParse(candidate.profileLabel);
  const profileLabel = parsedProfileLabel.success
    ? parsedProfileLabel.data
    : fallbackBaseline.profileLabel;

  const definitionVersion =
    typeof candidate.definitionVersion === "string" &&
    /^\d+\.\d+\.\d+$/.test(candidate.definitionVersion)
      ? candidate.definitionVersion
      : HAND_CALIBRATION_VERSIONS.definitionVersion;

  if (recoveredBlocks.length > 0) {
    const errorCode: StorageErrorCode = schemaChanged
      ? "SCHEMA_MISMATCH"
      : "PARTIAL_BLOCK_RECOVERY";
    return {
      session: {
        schemaVersion: currentSchemaVersion,
        definitionVersion,
        calibrationId,
        ...(importedFromId ? { importedFromId } : {}),
        profileLabel,
        state: "partial_recovery",
        screenCalibration,
        handMetrics,
        optionalCorrections,
        blockChecksums,
        storageErrorCode: errorCode,
        errorRing: appendNumericError(existingErrorRing, errorCode, tsMs),
        auditTrail: appendNumericAudit(
          existingAuditTrail,
          NUMERIC_AUDIT_CODES.CHECKSUM_RECOVERY,
          recoveredBlocks.length,
          tsMs,
        ),
        recoveredBlocks,
        updatedAt: nowIso,
      },
      status: "partial_recovery",
      recoveredBlocks,
      checksumResults,
      storageErrorCode: errorCode,
    };
  }

  const state =
    typeof candidate.state === "string" &&
    (candidate.state === "idle" ||
      candidate.state === "calibrating" ||
      candidate.state === "measuring" ||
      candidate.state === "review" ||
      candidate.state === "saved" ||
      candidate.state === "needs_recheck" ||
      candidate.state === "partial_recovery")
      ? candidate.state
      : fallbackBaseline.state;

  const baseSession: HandCalibrationSession = {
    schemaVersion: currentSchemaVersion,
    definitionVersion,
    calibrationId,
    ...(importedFromId ? { importedFromId } : {}),
    profileLabel,
    state,
    screenCalibration,
    handMetrics,
    optionalCorrections,
    blockChecksums,
    storageErrorCode: "NONE",
    errorRing: existingErrorRing,
    auditTrail: existingAuditTrail,
    updatedAt:
      typeof candidate.updatedAt === "string" ? candidate.updatedAt : nowIso,
  };

  return {
    session: baseSession,
    status: schemaChanged ? "upgraded" : "ok",
    recoveredBlocks: [],
    checksumResults,
    storageErrorCode: "NONE",
  };
};
