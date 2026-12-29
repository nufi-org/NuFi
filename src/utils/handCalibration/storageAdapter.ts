import type {
  CalibrationMethod,
  HandCalibrationSession,
  StorageErrorCode,
} from "@/src/types/handCalibration";
import {
  recoverSessionBlocks,
  type RecoverSessionBlocksResult,
} from "./checksums";
import { HAND_CALIBRATION_VERSIONS } from "./constants";
import { handCalibrationSessionSchema } from "./schemas";
import {
  appendErrorEvent,
  createDefaultHandCalibrationSession,
} from "./stateMachine";

export interface HandCalibrationStorageDriver {
  getItem: () => string | null | undefined;
  setItem: (value: string) => void;
  removeItem: () => void;
}

export interface PersistedHandCalibrationEnvelope {
  envelopeVersion: 1;
  active: HandCalibrationSession;
  history: HandCalibrationSession[];
}

const MAX_VALID_HISTORY_SNAPSHOTS = 3;

const QUOTA_ERROR_TOKENS = ["quota", "storage full", "exceeded"] as const;

const classifyStorageError = ({ error }: { error: unknown }): StorageErrorCode => {
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error ?? "").toLowerCase();
  return QUOTA_ERROR_TOKENS.some((token) => message.includes(token))
    ? "QUOTA_EXCEEDED"
    : "WRITE_FAILED";
};

const isObjectRecord = ({ value }: { value: unknown }): boolean => {
  if (!value) return false;
  if (typeof value !== "object") return false;
  return !Array.isArray(value);
};

const resolveEnvelope = ({
  value,
}: {
  value: unknown;
}): PersistedHandCalibrationEnvelope | null => {
  if (!isObjectRecord({ value })) return null;
  const rec = value as Record<string, unknown>;
  const checks = [
    rec.envelopeVersion === 1,
    "active" in rec,
    Array.isArray(rec.history),
  ];
  if (!checks.every(Boolean)) return null;
  return value as PersistedHandCalibrationEnvelope;
};

export interface LoadSessionResult {
  session: HandCalibrationSession;
  history: HandCalibrationSession[];
  status: RecoverSessionBlocksResult["status"] | "empty";
  storageErrorCode: StorageErrorCode;
  recoveredBlocks: RecoverSessionBlocksResult["recoveredBlocks"];
}

/**
 * Loads and validates persisted hand calibration state through the storage driver
 * using per-block checksums and "latest valid after upgrade" recovery.
 * Never throws and never persists raw touch logs, images, or PII.
 */
const buildReadFailureResult = ({
  fallback,
  nowIso,
}: {
  fallback: HandCalibrationSession;
  nowIso: string;
}): LoadSessionResult => {
  const tsMs = Date.parse(nowIso) || 0;
  return {
    session: {
      ...fallback,
      storageErrorCode: "READ_FAILED",
      errorRing: appendErrorEvent({
        ring: fallback.errorRing,
        code: "READ_FAILED",
        tsMs,
      }),
    },
    history: [],
    status: "fallback",
    storageErrorCode: "READ_FAILED",
    recoveredBlocks: [],
  };
};

const buildEmptyStorageResult = ({
  fallback,
}: {
  fallback: HandCalibrationSession;
}): LoadSessionResult => ({
  session: fallback,
  history: [],
  status: "empty",
  storageErrorCode: "NONE",
  recoveredBlocks: [],
});

const buildCorruptJsonResult = ({
  fallback,
  nowIso,
}: {
  fallback: HandCalibrationSession;
  nowIso: string;
}): LoadSessionResult => {
  const recovery = recoverSessionBlocks(null, fallback, {
    currentSchemaVersion: HAND_CALIBRATION_VERSIONS.schemaVersion,
    nowIso,
  });
  return {
    session: {
      ...recovery.session,
      storageErrorCode: "CORRUPT_JSON",
    },
    history: [],
    status: "fallback",
    storageErrorCode: "CORRUPT_JSON",
    recoveredBlocks: recovery.recoveredBlocks,
  };
};

const resolveValidHistoryEntry = ({
  entry,
}: {
  entry: unknown;
}): HandCalibrationSession | null => {
  const parsed = handCalibrationSessionSchema.safeParse(entry);
  if (!parsed.success) return null;
  return parsed.data;
};

const extractPersistedCandidates = ({
  parsedJson,
}: {
  parsedJson: unknown;
}): {
  candidate: unknown;
  previousValidSessions: HandCalibrationSession[];
} => {
  const envelope = resolveEnvelope({ value: parsedJson });
  if (!envelope) {
    return { candidate: parsedJson, previousValidSessions: [] };
  }
  const previousValidSessions = envelope.history
    .map((entry) => resolveValidHistoryEntry({ entry }))
    .filter((entry): entry is HandCalibrationSession => entry !== null);
  return {
    candidate: envelope.active,
    previousValidSessions,
  };
};

const readRawStorageValue = ({
  driver,
}: {
  driver: HandCalibrationStorageDriver;
}): { ok: true; raw: string | null | undefined } | { ok: false } => {
  try {
    return { ok: true, raw: driver.getItem() };
  } catch {
    return { ok: false };
  }
};

const parseJsonSafely = ({
  raw,
}: {
  raw: string;
}): { ok: true; value: unknown } | { ok: false } => {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
};

/**
 * Loads and validates persisted hand calibration state through the storage driver
 * using per-block checksums and "latest valid after upgrade" recovery.
 * Never throws and never persists raw touch logs, images, or PII.
 */
export const loadHandCalibrationSession = (
  driver: HandCalibrationStorageDriver,
  options: {
    nowIso: string;
    fallbackCalibrationId?: string;
    fallbackProfileLabel?: string;
  },
): LoadSessionResult => {
  const fallback = createDefaultHandCalibrationSession({
    calibrationId: options.fallbackCalibrationId ?? "cal_local_default",
    profileLabel: options.fallbackProfileLabel ?? "Default Profile",
    nowIso: options.nowIso,
  });
  const rawRead = readRawStorageValue({ driver });
  if (!rawRead.ok) {
    return buildReadFailureResult({ fallback, nowIso: options.nowIso });
  }
  const raw = rawRead.raw;
  if (!raw || !raw.trim()) {
    return buildEmptyStorageResult({ fallback });
  }
  const parsed = parseJsonSafely({ raw });
  if (!parsed.ok) {
    return buildCorruptJsonResult({ fallback, nowIso: options.nowIso });
  }
  const { candidate, previousValidSessions } = extractPersistedCandidates({
    parsedJson: parsed.value,
  });
  const recovery = recoverSessionBlocks(candidate, fallback, {
    currentSchemaVersion: HAND_CALIBRATION_VERSIONS.schemaVersion,
    previousValidSessions,
    nowIso: options.nowIso,
  });
  return {
    session: recovery.session,
    history: previousValidSessions,
    status: recovery.status,
    storageErrorCode: recovery.storageErrorCode,
    recoveredBlocks: recovery.recoveredBlocks,
  };
};

export interface SaveSessionResult {
  saved: boolean;
  storageErrorCode: StorageErrorCode;
  history: HandCalibrationSession[];
}

/**
 * Validates and persists a session snapshot along with a bounded ring of valid
 * prior snapshots for block-level recovery.
 * Enforces the hard rule: `non_standard_card` stays temporary and is NOT
 * promoted into the multi-profile valid history snapshots.
 */
export const saveHandCalibrationSession = (
  driver: HandCalibrationStorageDriver,
  session: HandCalibrationSession,
  existingHistory: readonly HandCalibrationSession[],
  options: { nowIso?: string } = {},
): SaveSessionResult => {
  const parsed = handCalibrationSessionSchema.safeParse(session);
  if (!parsed.success) {
    return {
      saved: false,
      storageErrorCode: "SCHEMA_MISMATCH",
      history: [...existingHistory],
    };
  }

  const validSession = parsed.data;
  const isTemporaryMethod: boolean =
    (validSession.screenCalibration.method as CalibrationMethod) ===
    "non_standard_card";

  const nextHistory = isTemporaryMethod
    ? [...existingHistory].slice(-MAX_VALID_HISTORY_SNAPSHOTS)
    : [
        ...existingHistory.filter(
          (item) =>
            item.updatedAt !== validSession.updatedAt ||
            item.calibrationId !== validSession.calibrationId,
        ),
        validSession,
      ].slice(-MAX_VALID_HISTORY_SNAPSHOTS);

  const envelope: PersistedHandCalibrationEnvelope = {
    envelopeVersion: 1,
    active: {
      ...validSession,
      updatedAt: options.nowIso ?? validSession.updatedAt,
    },
    history: nextHistory,
  };

  try {
    driver.setItem(JSON.stringify(envelope));
    return {
      saved: true,
      storageErrorCode: "NONE",
      history: nextHistory,
    };
  } catch (error) {
    return {
      saved: false,
      storageErrorCode: classifyStorageError({ error }),
      history: [...existingHistory],
    };
  }
};

export const clearHandCalibrationStorage = (
  driver: HandCalibrationStorageDriver,
): { cleared: boolean; storageErrorCode: StorageErrorCode } => {
  try {
    driver.removeItem();
    return { cleared: true, storageErrorCode: "NONE" };
  } catch {
    return { cleared: false, storageErrorCode: "WRITE_FAILED" };
  }
};
