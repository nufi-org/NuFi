export const MS_PER_DAY = 1000 * 60 * 60 * 24;
export const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const ISO_DAY_CAPTURE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export const toLocalMidnightMs = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export const getLocalTodayMidnightMs = (): number => toLocalMidnightMs(new Date());

const parseCalendarYmd = (isoPrefix: string): number | null => {
  const match = ISO_DAY_CAPTURE_REGEX.exec(isoPrefix);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(year, month - 1, day);
  if (candidate.getFullYear() !== year) return null;
  if (candidate.getMonth() !== month - 1) return null;
  if (candidate.getDate() !== day) return null;
  const ms = candidate.getTime();
  return Number.isFinite(ms) ? ms : null;
};

export const isValidIsoDayString = (
  value: string | undefined,
): value is string =>
  typeof value === "string" &&
  ISO_DAY_REGEX.test(value) &&
  parseCalendarYmd(value) !== null;

export const parseIsoDayMs = (
  isoDate: string | undefined,
  fallbackMs: number = getLocalTodayMidnightMs(),
): number => {
  if (typeof isoDate !== "string") return fallbackMs;
  const trimmed = isoDate.trim();
  if (!trimmed) return fallbackMs;

  const prefix = trimmed.slice(0, 10);
  if (ISO_DAY_REGEX.test(prefix)) {
    const localDayMs = parseCalendarYmd(prefix);
    return localDayMs !== null ? localDayMs : fallbackMs;
  }

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed)
    ? toLocalMidnightMs(new Date(parsed))
    : fallbackMs;
};

export const parseIsoMs = (
  isoDate: string | undefined,
  fallbackMs: number = getLocalTodayMidnightMs(),
): number => parseIsoDayMs(isoDate, fallbackMs);

export const diffCalendarDays = (fromMs: number, toMs: number): number => {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  const fromDayMs = toLocalMidnightMs(new Date(fromMs));
  const toDayMs = toLocalMidnightMs(new Date(toMs));
  return Math.round((toDayMs - fromDayMs) / MS_PER_DAY);
};

export const diffCalendarWeeksFloor = (fromMs: number, toMs: number): number =>
  Math.max(0, Math.floor(diffCalendarDays(fromMs, toMs) / 7));
