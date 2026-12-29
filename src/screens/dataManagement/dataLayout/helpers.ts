import { formatLocalDayKey } from "@/src/utils/consumedAt";
import {
  getLayoutScreenOptions,
  hasUndoSnapshot,
} from "../layoutManager";
import { hasPreferenceUndoSnapshot } from "../preferencesManager";
import { getDataLayoutStatus } from "../status";
import { getVaultSummary } from "../vault";

export type DialogState =
  | { kind: "screenLayout"; screenId: string; titleKey: string }
  | { kind: "globalLayout" }
  | { kind: "preferences" }
  | { kind: "foodLog" }
  | { kind: "history" }
  | { kind: "weightLog" }
  | { kind: "lab" }
  | { kind: "vault" }
  | { kind: "purgeVault" }
  | { kind: "allEntries" }
  | { kind: "factory" }
  | null;

export type UndoNotice =
  | { kind: "screen"; screenId: string }
  | { kind: "global" }
  | { kind: "preferences" }
  | null;

export const isolateLtr = (value: string): string => `\u2066${value}\u2069`;

const parseDayParts = (
  day: string,
): { year: number; month: number; date: number } | null => {
  const parts = day.split("-").map(Number);
  if (parts.length < 3) return null;
  const [year, month, date] = parts;
  if (!year) return null;
  if (!month) return null;
  if (!date) return null;
  return { year, month, date };
};

export const addDaysToLocalDay = (day: string, delta: number): string => {
  const parts = parseDayParts(day);
  if (!parts) return day;
  const base = new Date(parts.year, parts.month - 1, parts.date + delta);
  return formatLocalDayKey(base);
};

export const formatDateTime = (
  timestamp: number | string,
  language: string,
): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return typeof timestamp === "string" ? timestamp : "";
  }
  try {
    return date.toLocaleString(language === "ar" ? "ar" : "en", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString();
  }
};

export const formatDayRange = (
  startDay: string | undefined,
  endDay: string | undefined,
): string => {
  if (!startDay) return endDay ? isolateLtr(endDay) : "";
  const start = isolateLtr(startDay);
  if (!endDay) return start;
  if (startDay === endDay) return start;
  return `${start} – ${isolateLtr(endDay)}`;
};

export const readScreenSnapshot = () => ({
  status: getDataLayoutStatus(),
  layoutOptions: getLayoutScreenOptions(),
  globalUndoAvailable: hasUndoSnapshot(),
  preferenceUndoAvailable: hasPreferenceUndoSnapshot(),
  vaultSummary: getVaultSummary(),
});
