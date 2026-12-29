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

const classifyStorageError = (error: unknown): StorageErrorCode => {
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error ?? "").toLowerCase();
  if (
    message.includes("quota") ||
    message.includes("storage full") ||
    message.includes("exceeded")
  ) {
    return "QUOTA_EXCEEDED";
  }
  return "WRITE_FAILED";
};

const isEnvelope = (value: unknown): value is PersistedHandCalibrationEnvelope => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return (
    rec.envelopeVersion === 1 &&
    "active" in rec &&
    Array.isArray(rec.history)
  );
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

  let raw: string | null | undefined;
  try {
    raw = driver.getItem();
  } catch {
    const tsMs = Date.parse(options.nowIso) || 0;
    return {
      session: {
        ...fallback,
        storageErrorCode: "READ_FAILED",
        errorRing: appendErrorEvent({ ring: fallback.errorRing, code: "READ_FAILED", tsMs }),
      },
      history: [],
      status: "fallback",
      storageErrorCode: "READ_FAILED",
      recoveredBlocks: [],
    };
  }

  if (!raw || !raw.trim()) {
    return {
      session: fallback,
      history: [],
      status: "empty",
      storageErrorCode: "NONE",
      recoveredBlocks: [],
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    const recovery = recoverSessionBlocks(null, fallback, {
      currentSchemaVersion: HAND_CALIBRATION_VERSIONS.schemaVersion,
      nowIso: options.nowIso,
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
  }

  const candidate = isEnvelope(parsedJson) ? parsedJson.active : parsedJson;
  const previousValidSessions = isEnvelope(parsedJson)
    ? parsedJson.history.filter(
        (entry): entry is HandCalibrationSession =>
          handCalibrationSessionSchema.safeParse(entry).success,
      )
    : [];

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
      storageErrorCode: classifyStorageError(error),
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
