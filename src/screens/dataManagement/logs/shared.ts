import Storage, { type StorageKey } from "@/src/storage";
import { createOutcome, type DataOperationOutcome, type VaultReport } from "../types";

export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const HISTORY_LIMIT = 400;

export const normalizeEmail = (email?: string | null): string =>
  (email ?? "").trim().toLowerCase();

export const errorText = (error: unknown, fallback: string): string =>
  error instanceof Error ? error.message : fallback;

export interface ArrayReadResult<T> {
  items: T[];
  failed: number;
  error?: string;
}

export const readJsonArray = <T>(key: StorageKey): ArrayReadResult<T> => {
  try {
    const raw = Storage.getItem(key);
    if (!raw) return { items: [], failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { items: [], failed: 1, error: "invalid_array_payload" };
    }
    return { items: parsed as T[], failed: 0 };
  } catch (error) {
    return {
      items: [],
      failed: 1,
      error: errorText(error, "storage_read_failed"),
    };
  }
};

export const writeJson = (
  key: StorageKey,
  value: unknown,
): { failed: number; error?: string } => {
  try {
    Storage.setItem(key, JSON.stringify(value));
    return { failed: 0 };
  } catch (error) {
    return { failed: 1, error: errorText(error, "storage_write_failed") };
  }
};

export const isValidDay = (value: string | undefined): value is string =>
  typeof value === "string" && DAY_PATTERN.test(value);

export const normalizeRange = (
  startDay?: string,
  endDay?: string,
): { startDay: string; endDay: string } | null => {
  if (!isValidDay(startDay) || !isValidDay(endDay)) return null;
  return startDay <= endDay
    ? { startDay, endDay }
    : { startDay: endDay, endDay: startDay };
};

export type LogSelection =
  | { mode: "day"; day: string }
  | { mode: "range"; startDay: string; endDay: string }
  | { mode: "all" };

export interface SelectionBounds {
  startDay?: string;
  endDay?: string;
  valid: boolean;
}

export const resolveSelectionBounds = (
  selection: LogSelection,
): SelectionBounds => {
  if (selection.mode === "all") return { valid: true };
  if (selection.mode === "day") {
    if (!isValidDay(selection.day)) return { valid: false };
    return { startDay: selection.day, endDay: selection.day, valid: true };
  }
  const range = normalizeRange(selection.startDay, selection.endDay);
  if (!range) return { valid: false };
  return { ...range, valid: true };
};

export const dayInBounds = (
  day: string,
  startDay?: string,
  endDay?: string,
): boolean => {
  if (startDay && day < startDay) return false;
  if (endDay && day > endDay) return false;
  return true;
};

export interface CleanupExecutionOptions {
  permanent?: boolean;
  now?: number;
}

export const vaultWriteFailure = (
  report: VaultReport,
): DataOperationOutcome =>
  createOutcome({
    failed: 1,
    vault: report,
    errors: report.error ? [report.error] : undefined,
  });

export const failedWriteOutcome = ({
  failed,
  error,
  vault,
  fallbackError,
}: {
  failed: number;
  error?: string;
  vault?: VaultReport;
  fallbackError: string;
}): DataOperationOutcome =>
  createOutcome({
    failed,
    vault,
    errors: [error ?? fallbackError],
  });

export const isVaultWritten = (report: VaultReport): boolean =>
  report.status === "written";
