import {
  formatDecimalHourHHMM,
  parseHHMMToDecimalHour,
} from "@/src/utils/aiRecommendations/circadianProfile";

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

export const BEDTIME_PRESETS = [
  "21:30",
  "22:30",
  "23:30",
  "00:30",
  "01:30",
  "02:30",
] as const;

const convertInputText = (raw: string): string =>
  raw
    .trim()
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_DIGIT_MAP[ch] ?? ch)
    .replace(/[：.]/g, ":");

const isValidHour = (value: number): boolean =>
  Number.isInteger(value) && value >= 0 && value <= 23;

const isValidMinute = (value: number): boolean =>
  Number.isInteger(value) && value >= 0 && value <= 59;

const formatClock = ({
  hour,
  minute,
}: {
  hour: number;
  minute: number;
}): string => `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

const parseFullTime = (value: string): string | null => {
  const match = value.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!isValidHour(hour)) return null;
  if (!isValidMinute(minute)) return null;
  return formatClock({ hour, minute });
};

const parseHourOnly = (value: string): string | null => {
  const match = value.match(/^(\d{1,2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  if (!isValidHour(hour)) return null;
  return formatClock({ hour, minute: 0 });
};

export const normalizeBedtimeInput = (raw: string): string | null => {
  const converted = convertInputText(raw);
  if (!converted) return null;
  return parseFullTime(converted) ?? parseHourOnly(converted);
};

export const getDeviceTimezone = (): string | null => {
  try {
    return typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
      : null;
  } catch {
    return null;
  }
};

export interface BedtimeDraftCommit {
  nextValue: string | null | undefined;
  draftText: string;
}

export const resolveBedtimeDraftCommit = ({
  raw,
  displayedHHMM,
  hasCustomValue,
}: {
  raw: string;
  displayedHHMM: string;
  hasCustomValue: boolean;
}): BedtimeDraftCommit => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      nextValue: hasCustomValue ? null : undefined,
      draftText: displayedHHMM,
    };
  }
  const normalized = normalizeBedtimeInput(trimmed);
  if (!normalized) {
    return { nextValue: undefined, draftText: displayedHHMM };
  }
  return { nextValue: normalized, draftText: normalized };
};

export const resolveCompleteClockInput = (text: string): string | null => {
  if (!text.includes(":")) return null;
  return normalizeBedtimeInput(text);
};

export const resolveSteppedBedtime = ({
  displayedHHMM,
  bedHour,
  deltaMinutes,
}: {
  displayedHHMM: string;
  bedHour: number;
  deltaMinutes: number;
}): string => {
  const currentHour = parseHHMMToDecimalHour(displayedHHMM) ?? bedHour;
  return formatDecimalHourHHMM(currentHour + deltaMinutes / 60);
};
