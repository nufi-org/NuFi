import React, {
  createContext,
  useContext,
} from "react";
import type {
  ConsumedAtPresetId,
  NormalizedConsumedAt,
  TimeFormatPreference,
} from "@/src/utils/consumedAt";
import { useEntryTimestampStateValue } from "./useEntryTimestampState";

interface EntryTimestampContextValue {
  /** Currently selected consumption timestamp (defaults to Now when mode is "now" on today). */
  consumedAt: Date;
  /** Whether the user explicitly chose a non-"now" timestamp override or a past day. */
  isOverride: boolean;
  /** Whether the currently active consumedAt falls on today's local calendar day. */
  isTargetToday: boolean;
  /** Current active preset selection. */
  preset: ConsumedAtPresetId;
  /** Global display/entry clock format preference shared across all entry screens. */
  timeFormat: TimeFormatPreference;
  /** Explicitly set the global 24h / 12h format preference. */
  setTimeFormat: (next: TimeFormatPreference) => void;
  /** Toggle global clock format between 24h and 12h. */
  toggleTimeFormat: () => void;
  /** Set an explicit consumption timestamp Date (clamped to <= now). */
  setConsumedAt: (date: Date, preset?: ConsumedAtPresetId) => void;
  /** Apply a quick preset scoped to the current selected calendar day when non-today. */
  applyPreset: (preset: Exclude<ConsumedAtPresetId, "custom">) => void;
  /** Initialize the active timestamp from a route/screen day (e.g. Home selected date). */
  initializeForDay: (routeDay?: string | null) => void;
  /** Reset selection back to "Now". Call on save or cancel. */
  resetToNow: () => void;
  /**
   * Read the latest normalized consumedAt payload synchronously at submit time
   * via a ref, preventing stale closures inside async mutations or event handlers.
   */
  getSubmitPayload: () => NormalizedConsumedAt;
}

const EntryTimestampContext = createContext<EntryTimestampContextValue | null>(
  null,
);

export const EntryTimestampProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const value = useEntryTimestampStateValue();
  return (
    <EntryTimestampContext.Provider value={value}>
      {children}
    </EntryTimestampContext.Provider>
  );
};

export const useEntryTimestamp = (): EntryTimestampContextValue => {
  const ctx = useContext(EntryTimestampContext);
  if (!ctx) {
    throw new Error(
      "useEntryTimestamp must be used inside an EntryTimestampProvider",
    );
  }
  return ctx;
};
