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
  const swapped = screen.pivotLock && screen.orientationDeg === 90;
  const canonicalPxPerMmX = swapped ? screen.pxPerMmY : screen.pxPerMmX;
  const canonicalPxPerMmY = swapped ? screen.pxPerMmX : screen.pxPerMmY;
  const canonicalOffsetX = swapped
    ? screen.offsetBiasMm.y
    : screen.offsetBiasMm.x;
  const canonicalOffsetY = swapped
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

type BlockParser<T> = {
  safeParse: (input: unknown) => { success: true; data: T } | { success: false };
};

const VALID_BLOCK_KEYS: readonly CalibrationBlockKey[] = [
  "screen",
  "metrics",
  "corrections",
];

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
  parser: BlockParser<T>,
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
  if (VALID_BLOCK_KEYS.indexOf(block) === -1) {
    return { valid: false };
  }
  return { valid: true, data: parsed.data };
};

const findLatestValidBlock = <T>(
  block: CalibrationBlockKey,
  candidatesNewestFirst: readonly HandCalibrationSession[],
  parser: BlockParser<T>,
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

type ValidatedBlock<T> = { valid: true; data: T } | { valid: false };

interface RecoveryContext {
  currentSchemaVersion: number;
  nowIso: string;
  tsMs: number;
  fallbackBaseline: HandCalibrationSession;
}

interface RecoveryFields {
  definitionVersion: string;
  calibrationId: string;
  importedFromId?: string;
  profileLabel: HandCalibrationSession["profileLabel"];
  screenCalibration: ScreenCalibration;
  handMetrics: HandMetrics;
  optionalCorrections: OptionalCorrections;
  blockChecksums: BlockChecksums;
}

interface RecoveryHistoryEntries {
  errorRing: { seq: number; code: number; tsMs: number }[];
  auditTrail: { seq: number; code: number; value: number; tsMs: number }[];
}

const CALIBRATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/;
const DEFINITION_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const VALID_HAND_STATES = new Set<string>([
  "idle",
  "calibrating",
  "measuring",
  "review",
  "saved",
  "needs_recheck",
  "partial_recovery",
]);

const isErrorRingEntry = (
  entry: unknown,
): entry is { seq: number; code: number; tsMs: number } => {
  if (!isRecord(entry)) return false;
  if (typeof entry.seq !== "number") return false;
  if (typeof entry.code !== "number") return false;
  return typeof entry.tsMs === "number";
};

const isAuditTrailEntry = (
  entry: unknown,
): entry is { seq: number; code: number; value: number; tsMs: number } => {
  if (!isRecord(entry)) return false;
  if (typeof entry.seq !== "number") return false;
  if (typeof entry.code !== "number") return false;
  if (typeof entry.value !== "number") return false;
  return typeof entry.tsMs === "number";
};

const parseHistoryEntries = (candidate: Record<string, unknown>): RecoveryHistoryEntries => {
  const errorRing = Array.isArray(candidate.errorRing)
    ? candidate.errorRing
        .filter(isErrorRingEntry)
        .slice(-HISTORY_LIMITS.maxErrorRingEntries)
    : [];
  const auditTrail = Array.isArray(candidate.auditTrail)
    ? candidate.auditTrail
        .filter(isAuditTrailEntry)
        .slice(-HISTORY_LIMITS.maxAuditTrailEntries)
    : [];
  return { errorRing, auditTrail };
};

const resolveCandidateSchemaVersion = ({
  candidate,
  currentSchemaVersion,
}: {
  candidate: Record<string, unknown>;
  currentSchemaVersion: number;
}): number => {
  if (typeof candidate.schemaVersion !== "number") return currentSchemaVersion;
  if (!Number.isInteger(candidate.schemaVersion)) return currentSchemaVersion;
  if (candidate.schemaVersion <= 0) return currentSchemaVersion;
  return candidate.schemaVersion;
};

const resolveCalibrationId = ({
  candidate,
  fallbackBaseline,
}: {
  candidate: Record<string, unknown>;
  fallbackBaseline: HandCalibrationSession;
}): string => {
  if (typeof candidate.calibrationId !== "string") {
    return fallbackBaseline.calibrationId;
  }
  if (!CALIBRATION_ID_PATTERN.test(candidate.calibrationId)) {
    return fallbackBaseline.calibrationId;
  }
  return candidate.calibrationId;
};

const resolveImportedFromId = (candidate: Record<string, unknown>): string | undefined => {
  if (typeof candidate.importedFromId !== "string") return undefined;
  if (!CALIBRATION_ID_PATTERN.test(candidate.importedFromId)) return undefined;
  return candidate.importedFromId;
};

const resolveDefinitionVersion = (
  candidate: Record<string, unknown>,
): string => {
  if (typeof candidate.definitionVersion !== "string") {
    return HAND_CALIBRATION_VERSIONS.definitionVersion;
  }
  if (!DEFINITION_VERSION_PATTERN.test(candidate.definitionVersion)) {
    return HAND_CALIBRATION_VERSIONS.definitionVersion;
  }
  return candidate.definitionVersion;
};

const resolveProfileLabel = ({
  candidate,
  fallbackBaseline,
}: {
  candidate: Record<string, unknown>;
  fallbackBaseline: HandCalibrationSession;
}): HandCalibrationSession["profileLabel"] => {
  const parsed = profileLabelSchema.safeParse(candidate.profileLabel);
  if (parsed.success) return parsed.data;
  return fallbackBaseline.profileLabel;
};

const resolveRecoveredBlock = <T>({
  check,
  historyNewestFirst,
  block,
  parser,
  fallback,
  recoveredBlocks,
}: {
  check: ValidatedBlock<T>;
  historyNewestFirst: readonly HandCalibrationSession[];
  block: CalibrationBlockKey;
  parser: BlockParser<T>;
  fallback: T;
  recoveredBlocks: CalibrationBlockKey[];
}): T => {
  if (check.valid) return check.data;
  recoveredBlocks.push(block);
  return findLatestValidBlock(block, historyNewestFirst, parser) ?? fallback;
};

const buildCorruptFallbackResult = ({
  ctx,
  historyNewestFirst,
}: {
  ctx: RecoveryContext;
  historyNewestFirst: readonly HandCalibrationSession[];
}): RecoverSessionBlocksResult => {
  const recoveredFrom = historyNewestFirst[0] ?? ctx.fallbackBaseline;
  const checksums = computeBlockChecksums(recoveredFrom);
  const recoveredBlocks: CalibrationBlockKey[] = [
    "screen",
    "metrics",
    "corrections",
  ];
  return {
    session: {
      ...recoveredFrom,
      schemaVersion: ctx.currentSchemaVersion,
      state: "partial_recovery",
      blockChecksums: checksums,
      storageErrorCode: "CORRUPT_JSON",
      errorRing: appendNumericError(
        recoveredFrom.errorRing,
        "CORRUPT_JSON",
        ctx.tsMs,
      ),
      auditTrail: appendNumericAudit(
        recoveredFrom.auditTrail,
        NUMERIC_AUDIT_CODES.CHECKSUM_RECOVERY,
        3,
        ctx.tsMs,
      ),
      recoveredBlocks,
      updatedAt: ctx.nowIso,
    },
    status: "fallback",
    recoveredBlocks: [...recoveredBlocks],
    checksumResults: { screen: false, metrics: false, corrections: false },
    storageErrorCode: "CORRUPT_JSON",
  };
};

const buildPartialRecoveryResult = ({
  ctx,
  fields,
  recoveredBlocks,
  checksumResults,
  schemaChanged,
  historyEntries,
}: {
  ctx: RecoveryContext;
  fields: RecoveryFields;
  recoveredBlocks: CalibrationBlockKey[];
  checksumResults: BlockVerificationMap;
  schemaChanged: boolean;
  historyEntries: RecoveryHistoryEntries;
}): RecoverSessionBlocksResult => {
  const errorCode: StorageErrorCode = schemaChanged
    ? "SCHEMA_MISMATCH"
    : "PARTIAL_BLOCK_RECOVERY";
  return {
    session: {
      schemaVersion: ctx.currentSchemaVersion,
      definitionVersion: fields.definitionVersion,
      calibrationId: fields.calibrationId,
      ...(fields.importedFromId ? { importedFromId: fields.importedFromId } : {}),
      profileLabel: fields.profileLabel,
      state: "partial_recovery",
      screenCalibration: fields.screenCalibration,
      handMetrics: fields.handMetrics,
      optionalCorrections: fields.optionalCorrections,
      blockChecksums: fields.blockChecksums,
      storageErrorCode: errorCode,
      errorRing: appendNumericError(historyEntries.errorRing, errorCode, ctx.tsMs),
      auditTrail: appendNumericAudit(
        historyEntries.auditTrail,
        NUMERIC_AUDIT_CODES.CHECKSUM_RECOVERY,
        recoveredBlocks.length,
        ctx.tsMs,
      ),
      recoveredBlocks,
      updatedAt: ctx.nowIso,
    },
    status: "partial_recovery",
    recoveredBlocks,
    checksumResults,
    storageErrorCode: errorCode,
  };
};

const resolveSessionState = ({
  candidate,
  fallbackBaseline,
}: {
  candidate: Record<string, unknown>;
  fallbackBaseline: HandCalibrationSession;
}): HandCalibrationSession["state"] => {
  if (typeof candidate.state !== "string") return fallbackBaseline.state;
  if (!VALID_HAND_STATES.has(candidate.state)) return fallbackBaseline.state;
  return candidate.state as HandCalibrationSession["state"];
};

interface VerifiedCandidateBlocks {
  screenCheck: ValidatedBlock<ScreenCalibration>;
  metricsCheck: ValidatedBlock<HandMetrics>;
  correctionsCheck: ValidatedBlock<OptionalCorrections>;
  checksumResults: BlockVerificationMap;
}

interface ResolvedCandidateBlocks {
  screenCalibration: ScreenCalibration;
  handMetrics: HandMetrics;
  optionalCorrections: OptionalCorrections;
  recoveredBlocks: CalibrationBlockKey[];
}

const verifyCandidateBlocks = (
  candidate: Record<string, unknown>,
): VerifiedCandidateBlocks => {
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
  return {
    screenCheck,
    metricsCheck,
    correctionsCheck,
    checksumResults: {
      screen: screenCheck.valid,
      metrics: metricsCheck.valid,
      corrections: correctionsCheck.valid,
    },
  };
};

const resolveCandidateBlocks = ({
  checks,
  historyNewestFirst,
  fallbackBaseline,
}: {
  checks: VerifiedCandidateBlocks;
  historyNewestFirst: readonly HandCalibrationSession[];
  fallbackBaseline: HandCalibrationSession;
}): ResolvedCandidateBlocks => {
  const recoveredBlocks: CalibrationBlockKey[] = [];
  const screenCalibration = resolveRecoveredBlock<ScreenCalibration>({
    check: checks.screenCheck,
    historyNewestFirst,
    block: "screen",
    parser: screenCalibrationSchema,
    fallback: fallbackBaseline.screenCalibration,
    recoveredBlocks,
  });
  const handMetrics = resolveRecoveredBlock<HandMetrics>({
    check: checks.metricsCheck,
    historyNewestFirst,
    block: "metrics",
    parser: handMetricsSchema,
    fallback: fallbackBaseline.handMetrics,
    recoveredBlocks,
  });
  const optionalCorrections = resolveRecoveredBlock<OptionalCorrections>({
    check: checks.correctionsCheck,
    historyNewestFirst,
    block: "corrections",
    parser: optionalCorrectionsSchema,
    fallback: fallbackBaseline.optionalCorrections,
    recoveredBlocks,
  });
  return {
    screenCalibration,
    handMetrics,
    optionalCorrections,
    recoveredBlocks,
  };
};

const buildRecoveryFields = ({
  candidate,
  fallbackBaseline,
  blocks,
}: {
  candidate: Record<string, unknown>;
  fallbackBaseline: HandCalibrationSession;
  blocks: ResolvedCandidateBlocks;
}): RecoveryFields => ({
  definitionVersion: resolveDefinitionVersion(candidate),
  calibrationId: resolveCalibrationId({ candidate, fallbackBaseline }),
  importedFromId: resolveImportedFromId(candidate),
  profileLabel: resolveProfileLabel({ candidate, fallbackBaseline }),
  screenCalibration: blocks.screenCalibration,
  handMetrics: blocks.handMetrics,
  optionalCorrections: blocks.optionalCorrections,
  blockChecksums: computeBlockChecksums({
    screenCalibration: blocks.screenCalibration,
    handMetrics: blocks.handMetrics,
    optionalCorrections: blocks.optionalCorrections,
  }),
});

const buildHealthyRecoveryResult = ({
  candidate,
  fallbackBaseline,
  currentSchemaVersion,
  nowIso,
  schemaChanged,
  fields,
  checksumResults,
  historyEntries,
}: {
  candidate: Record<string, unknown>;
  fallbackBaseline: HandCalibrationSession;
  currentSchemaVersion: number;
  nowIso: string;
  schemaChanged: boolean;
  fields: RecoveryFields;
  checksumResults: BlockVerificationMap;
  historyEntries: RecoveryHistoryEntries;
}): RecoverSessionBlocksResult => {
  const state = resolveSessionState({ candidate, fallbackBaseline });
  return {
    session: {
      schemaVersion: currentSchemaVersion,
      definitionVersion: fields.definitionVersion,
      calibrationId: fields.calibrationId,
      ...(fields.importedFromId ? { importedFromId: fields.importedFromId } : {}),
      profileLabel: fields.profileLabel,
      state,
      screenCalibration: fields.screenCalibration,
      handMetrics: fields.handMetrics,
      optionalCorrections: fields.optionalCorrections,
      blockChecksums: fields.blockChecksums,
      storageErrorCode: "NONE",
      errorRing: historyEntries.errorRing,
      auditTrail: historyEntries.auditTrail,
      updatedAt:
        typeof candidate.updatedAt === "string" ? candidate.updatedAt : nowIso,
    },
    status: schemaChanged ? "upgraded" : "ok",
    recoveredBlocks: [],
    checksumResults,
    storageErrorCode: "NONE",
  };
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
  const ctx: RecoveryContext = {
    currentSchemaVersion,
    nowIso,
    tsMs,
    fallbackBaseline,
  };
  const historyNewestFirst = sortNewestFirst([
    ...(options.previousValidSessions ?? []),
    fallbackBaseline,
  ]);
  if (!isRecord(candidate)) {
    return buildCorruptFallbackResult({ ctx, historyNewestFirst });
  }

  const checks = verifyCandidateBlocks(candidate);
  const blocks = resolveCandidateBlocks({
    checks,
    historyNewestFirst,
    fallbackBaseline,
  });
  const candidateSchemaVersion = resolveCandidateSchemaVersion({
    candidate,
    currentSchemaVersion,
  });
  const schemaChanged = candidateSchemaVersion !== currentSchemaVersion;
  const historyEntries = parseHistoryEntries(candidate);
  const fields = buildRecoveryFields({
    candidate,
    fallbackBaseline,
    blocks,
  });

  if (blocks.recoveredBlocks.length > 0) {
    return buildPartialRecoveryResult({
      ctx,
      fields,
      recoveredBlocks: blocks.recoveredBlocks,
      checksumResults: checks.checksumResults,
      schemaChanged,
      historyEntries,
    });
  }
  return buildHealthyRecoveryResult({
    candidate,
    fallbackBaseline,
    currentSchemaVersion,
    nowIso,
    schemaChanged,
    fields,
    checksumResults: checks.checksumResults,
    historyEntries,
  });
};
