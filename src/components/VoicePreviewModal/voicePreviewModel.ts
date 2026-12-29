import { formatNumber, toFiniteNumber } from "@/src/components/shared/formatters";
import { recordTelemetry } from "@/src/components/shared/telemetry";
import {
  VoiceMealUnit,
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
  computeVoiceItemMultiplier,
} from "@/src/utils/voiceMealParser";
import { hasVoiceItemReviewSignals } from "./voiceTriageModel";

export const MAX_VOICE_TRANSCRIPT_LENGTH = 1000;

export interface VoiceTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface VoiceTranscriptValidation {
  ok: boolean;
  reason?: "empty" | "too_long";
  trimmed: string;
}

export const formatVoiceNumber = (value: number): string =>
  formatNumber(value, { maxFractionDigits: 1 });

export const formatVoiceChipLabel = (
  qty: number,
  unit: VoiceMealUnit,
  unitText: string,
): string =>
  unit === "gram" || unit === "milliliter"
    ? `${formatVoiceNumber(qty)}${unitText}`
    : formatVoiceNumber(qty);

export const validateVoiceTranscript = (
  raw: string,
): VoiceTranscriptValidation => {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    recordTelemetry("voice.transcript_rejected", { reason: "empty" });
    return { ok: false, reason: "empty", trimmed };
  }
  if (trimmed.length > MAX_VOICE_TRANSCRIPT_LENGTH) {
    recordTelemetry("voice.transcript_rejected", { reason: "too_long" });
    return { ok: false, reason: "too_long", trimmed };
  }
  return { ok: true, trimmed };
};

export const computeVoiceMatchedCount = (items: VoiceParsedItem[]): number =>
  items.filter((item) => Boolean(item.matched_meal_id && item.matched_food))
    .length;

export const computeVoiceTotals = (items: VoiceParsedItem[]): VoiceTotals =>
  items.reduce<VoiceTotals>(
    (acc, item) => {
      if (!item.matched_meal_id || !item.matched_food) return acc;
      const mult = computeVoiceItemMultiplier(item);
      return {
        calories: acc.calories + toFiniteNumber(item.matched_food.calories) * mult,
        protein: acc.protein + toFiniteNumber(item.matched_food.protein) * mult,
        carbs: acc.carbs + toFiniteNumber(item.matched_food.carbs) * mult,
        fat: acc.fat + toFiniteNumber(item.matched_food.fat) * mult,
      };
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

export const collectUniqueAlternatives = (
  items: VoiceParsedItem[],
): { itemIndex: number; alt: VoiceParsedAlternative }[] => {
  const seen = new Set<string>();
  const list: { itemIndex: number; alt: VoiceParsedAlternative }[] = [];
  items.forEach((item, idx) => {
    if (item.matched_meal_id) return;
    for (const alt of item.alternatives ?? []) {
      if (!alt?.id || seen.has(alt.id)) continue;
      seen.add(alt.id);
      list.push({ itemIndex: idx, alt });
    }
  });
  return list;
};

export const EXPECTED_VOICE_SCHEMA_VERSION = 1;

const ALLOWED_VOICE_KEYS = new Set<string>([
  "schemaVersion",
  "transcript",
  "raw_text",
  "preview_duration_ms",
  "items",
  "unmatched_segments",
  "unmatchedSegments",
  "status",
]);

const reportVoiceSchemaDrift = (rawObj: Record<string, unknown>): void => {
  const unexpectedCount = Object.keys(rawObj).filter(
    (key) => !ALLOWED_VOICE_KEYS.has(key),
  ).length;
  const rawVersion = rawObj.schemaVersion;
  if (typeof rawVersion === "number" && rawVersion !== EXPECTED_VOICE_SCHEMA_VERSION) {
    recordTelemetry("schema.drift", {
      module: "voice",
      reason: "version_mismatch",
      schemaVersion: rawVersion,
      expectedVersion: EXPECTED_VOICE_SCHEMA_VERSION,
    });
  }
  if (unexpectedCount > 0) {
    recordTelemetry("schema.drift", {
      module: "voice",
      reason: "unexpected_fields",
      unexpectedCount,
    });
  }
};

type VoiceParseCandidate = Partial<VoiceParseResult> & {
  raw_text?: unknown;
  items?: unknown[];
  unmatchedSegments?: unknown[];
};

const resolveAdaptedItems = (candidate: VoiceParseCandidate): VoiceParsedItem[] =>
  Array.isArray(candidate.items)
    ? (candidate.items.filter(
        (entry) => entry && typeof entry === "object",
      ) as VoiceParsedItem[])
    : [];

const resolveStringList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];

const resolveAdaptedUnmatched = (candidate: VoiceParseCandidate): string[] => {
  const hasLegacyField = !Array.isArray(candidate.unmatched_segments);
  const hasCamelField = Array.isArray(candidate.unmatchedSegments);
  if (hasLegacyField && hasCamelField) {
    recordTelemetry("voice.payload_adapted", { field: "unmatchedSegments" });
  }
  if (Array.isArray(candidate.unmatched_segments)) {
    return resolveStringList(candidate.unmatched_segments);
  }
  return resolveStringList(candidate.unmatchedSegments);
};

const resolveAdaptedTranscript = (candidate: VoiceParseCandidate): string => {
  if (typeof candidate.transcript === "string") return candidate.transcript;
  if (typeof candidate.raw_text === "string") return candidate.raw_text;
  return "";
};

const resolveAdaptedStatus = (
  candidate: VoiceParseCandidate,
  items: VoiceParsedItem[],
): VoiceParseResult["status"] => {
  if (candidate.status === "ready_for_review") return candidate.status;
  if (candidate.status === "no_matches") return candidate.status;
  return items.length > 0 ? "ready_for_review" : "no_matches";
};

export const adaptVoiceParseResult = (
  raw: VoiceParseResult | Record<string, unknown> | null | undefined,
): VoiceParseResult | null => {
  if (!raw || typeof raw !== "object") return null;
  reportVoiceSchemaDrift(raw as Record<string, unknown>);
  const candidate = raw as VoiceParseCandidate;
  const items = resolveAdaptedItems(candidate);
  return {
    transcript: resolveAdaptedTranscript(candidate),
    preview_duration_ms: toFiniteNumber(candidate.preview_duration_ms, 1000),
    items,
    unmatched_segments: resolveAdaptedUnmatched(candidate),
    status: resolveAdaptedStatus(candidate, items),
  };
};

export const shouldShowVerifyBadge = (item: VoiceParsedItem): boolean =>
  hasVoiceItemReviewSignals(item);
