import test from "node:test";
import assert from "node:assert/strict";
import {
  applyConsumedAtPreset,
  buildInitialConsumedAtForDay,
  collectAffectedDays,
  combineLocalDateAndTime,
  detectConsumedAtPreset,
  formatDayKeyInTimezone,
  formatLocalDayKey,
  hydrateLegacyConsumedAt,
  isValidLocalDateInput,
  isValidTimeInput,
  normalizeConsumedAtPayload,
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "./consumedAt";

void test("normalizeConsumedAtPayload outputs UTC ISO, timezone, offset, and local day", () => {
  const now = new Date("2026-12-21T20:00:00.000Z");
  const target = new Date("2026-12-21T08:00:00.000Z");
  const normalized = normalizeConsumedAtPayload(target, {
    timezone: "Asia/Riyadh",
    utcOffsetMinutes: 180,
    now,
  });

  assert.equal(normalized.consumedAt, "2026-12-21T08:00:00.000Z");
  assert.equal(normalized.timezone, "Asia/Riyadh");
  assert.equal(normalized.utcOffsetMinutes, 180);
  assert.equal(normalized.day, "2026-12-21");
});

void test("cross-midnight day key uses recorded timezone rather than raw UTC slice", () => {
  // 2026-12-20T22:30:00Z is 2026-12-21 01:30 in UTC+3 (Asia/Riyadh)
  const lateUtc = new Date("2026-12-20T22:30:00.000Z");
  assert.equal(
    formatDayKeyInTimezone(lateUtc, "Asia/Riyadh", 180),
    "2026-12-21",
  );
  // Same instant is 2026-12-20 14:30 in UTC-8 (America/Los_Angeles)
  assert.equal(
    formatDayKeyInTimezone(lateUtc, "America/Los_Angeles", -480),
    "2026-12-20",
  );
  // Fallback via utcOffsetMinutes when timezone string is missing
  assert.equal(formatDayKeyInTimezone(lateUtc, undefined, 180), "2026-12-21");
});

void test("presets calculate Now, -15m, -30m, -1h, Morning, Midday, Evening safely", () => {
  const eveningNow = new Date(2026, 11, 21, 20, 30, 0, 0);

  const nowTs = applyConsumedAtPreset("now", eveningNow, eveningNow);
  assert.equal(nowTs.getTime(), eveningNow.getTime());

  const minus15 = applyConsumedAtPreset("minus_15m", eveningNow, eveningNow);
  assert.equal(minus15.getTime(), eveningNow.getTime() - 15 * 60_000);

  const minus30 = applyConsumedAtPreset("minus_30m", eveningNow, eveningNow);
  assert.equal(minus30.getTime(), eveningNow.getTime() - 30 * 60_000);

  const minus1h = applyConsumedAtPreset("minus_1h", eveningNow, eveningNow);
  assert.equal(minus1h.getTime(), eveningNow.getTime() - 60 * 60_000);

  const morning = applyConsumedAtPreset("morning", eveningNow, eveningNow);
  assert.equal(morning.getHours(), 8);
  assert.equal(morning.getMinutes(), 0);
  assert.equal(formatLocalDayKey(morning), "2026-12-21");

  const midday = applyConsumedAtPreset("midday", eveningNow, eveningNow);
  assert.equal(midday.getHours(), 13);

  const evening = applyConsumedAtPreset("evening", eveningNow, eveningNow);
  assert.equal(evening.getHours(), 19);

  // If picking Evening at 09:00 on today, clamps safely to <= now
  const morningNow = new Date(2026, 11, 21, 9, 0, 0, 0);
  const clampedEvening = applyConsumedAtPreset("evening", morningNow, morningNow);
  assert.equal(clampedEvening.getTime(), morningNow.getTime());
});

void test("detectConsumedAtPreset classifies relative and clock presets accurately", () => {
  const now = new Date(2026, 11, 21, 20, 30, 0, 0);
  assert.equal(detectConsumedAtPreset(now, now), "now");
  assert.equal(
    detectConsumedAtPreset(new Date(now.getTime() - 15 * 60_000), now),
    "minus_15m",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(now.getTime() - 30 * 60_000), now),
    "minus_30m",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(now.getTime() - 60 * 60_000), now),
    "minus_1h",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(2026, 11, 21, 8, 0, 0, 0), now),
    "morning",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(2026, 11, 21, 13, 0, 0, 0), now),
    "midday",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(2026, 11, 21, 19, 0, 0, 0), now),
    "evening",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(2026, 11, 20, 8, 0, 0, 0), now),
    "morning",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(2026, 11, 20, 20, 30, 0, 0), now),
    "custom",
  );
  assert.equal(
    detectConsumedAtPreset(new Date(2026, 11, 20, 20, 15, 0, 0), now),
    "custom",
  );
});

void test("non-today preset scoping never jumps back to today or returns literal now", () => {
  const now = new Date(2026, 11, 21, 16, 45, 0, 0);
  const pastBase = new Date(2026, 11, 19, 14, 0, 0, 0);

  const atThisTime = applyConsumedAtPreset("now", pastBase, now, {
    scopeToBaseDay: true,
  });
  assert.equal(formatLocalDayKey(atThisTime), "2026-12-19");
  assert.equal(atThisTime.getHours(), 16);
  assert.equal(atThisTime.getMinutes(), 45);
  assert.notEqual(detectConsumedAtPreset(atThisTime, now), "now");

  const minus1hPast = applyConsumedAtPreset("minus_1h", pastBase, now, {
    scopeToBaseDay: true,
  });
  assert.equal(formatLocalDayKey(minus1hPast), "2026-12-19");
  assert.equal(minus1hPast.getHours(), 13);
  assert.equal(minus1hPast.getMinutes(), 0);
  assert.equal(detectConsumedAtPreset(minus1hPast, now), "midday");

  const minus15Past = applyConsumedAtPreset("minus_15m", pastBase, now, {
    scopeToBaseDay: true,
  });
  assert.equal(formatLocalDayKey(minus15Past), "2026-12-19");
  assert.equal(minus15Past.getHours(), 13);
  assert.equal(minus15Past.getMinutes(), 45);
  assert.equal(detectConsumedAtPreset(minus15Past, now), "custom");
});

void test("buildInitialConsumedAtForDay preserves past day with current time-of-day", () => {
  const now = new Date(2026, 11, 21, 18, 45, 0, 0);
  const past = buildInitialConsumedAtForDay("2026-12-19", now);
  assert.equal(formatLocalDayKey(past), "2026-12-19");
  assert.equal(past.getHours(), 18);
  assert.equal(past.getMinutes(), 45);

  const today = buildInitialConsumedAtForDay("2026-12-21", now);
  assert.equal(today.getTime(), now.getTime());
});

void test("legacy fallback resolves consumedAt -> loggedAt -> createdAt without mutating createdAt", () => {
  const legacyOnlyCreated = {
    createdAt: "2026-12-18T10:00:00.000Z",
    day: "2026-12-18",
  };
  assert.equal(
    resolveRecordConsumedAtIso(legacyOnlyCreated),
    "2026-12-18T10:00:00.000Z",
  );
  assert.equal(resolveRecordConsumedDay(legacyOnlyCreated), "2026-12-18");

  const legacyWithLogged = {
    createdAt: "2026-12-18T22:00:00.000Z",
    loggedAt: "2026-12-18T08:00:00.000Z",
  };
  assert.equal(
    resolveRecordConsumedAtIso(legacyWithLogged),
    "2026-12-18T08:00:00.000Z",
  );

  const modernRecord = {
    createdAt: "2026-12-21T21:00:00.000Z",
    loggedAt: "2026-12-21T20:00:00.000Z",
    consumedAt: "2026-12-20T07:30:00.000Z",
    timezone: "UTC",
    utcOffsetMinutes: 0,
  };
  assert.equal(
    resolveRecordConsumedAtIso(modernRecord),
    "2026-12-20T07:30:00.000Z",
  );
  assert.equal(resolveRecordConsumedDay(modernRecord), "2026-12-20");

  const hydrated = hydrateLegacyConsumedAt(legacyWithLogged);
  assert.equal(hydrated.consumedAt, "2026-12-18T08:00:00.000Z");
  assert.equal(hydrated.createdAt, "2026-12-18T22:00:00.000Z");
});

void test("date/time validation and combineLocalDateAndTime reject invalid or future timestamps", () => {
  const now = new Date(2026, 11, 21, 14, 0, 0, 0);
  assert.equal(isValidLocalDateInput("2026-12-20", now), true);
  assert.equal(isValidLocalDateInput("2026-12-21", now), true);
  assert.equal(isValidLocalDateInput("2026-12-22", now), false);
  assert.equal(isValidLocalDateInput("2026-02-30", now), false);
  assert.equal(isValidTimeInput("08:30"), true);
  assert.equal(isValidTimeInput("24:00"), false);
  assert.equal(isValidTimeInput("12:99"), false);

  const valid = combineLocalDateAndTime("2026-12-21", "08:15", now);
  assert.ok(valid);
  assert.equal(valid.getHours(), 8);
  assert.equal(valid.getMinutes(), 15);

  const future = combineLocalDateAndTime("2026-12-21", "22:00", now);
  assert.equal(future, null);
});

void test("collectAffectedDays deduplicates old and new dates for cache invalidation", () => {
  assert.deepEqual(collectAffectedDays("2026-12-21", "2026-12-20", "2026-12-21"), [
    "2026-12-21",
    "2026-12-20",
  ]);
});

void test("12h/24h conversion, formatting, and flexible parsing handle all hours and Arabic digits", async () => {
  const {
    formatTimeForDisplay,
    formatTimeInputForFormat,
    normalizeDigits,
    parseFlexibleTimeInput,
    to12HourParts,
    to24Hour,
  } = await import("./consumedAt");

  // Full 24-hour roundtrip check
  for (let h = 0; h < 24; h += 1) {
    const { hour12, period } = to12HourParts(h);
    assert.ok(hour12 >= 1 && hour12 <= 12);
    assert.equal(to24Hour(hour12, period), h);
  }
  assert.deepEqual(to12HourParts(0), { hour12: 12, period: "AM" });
  assert.deepEqual(to12HourParts(12), { hour12: 12, period: "PM" });
  assert.deepEqual(to12HourParts(15), { hour12: 3, period: "PM" });

  // Display formatting
  const afternoon = new Date(2026, 11, 21, 14, 5, 0, 0);
  const midnight = new Date(2026, 11, 21, 0, 30, 0, 0);
  assert.equal(formatTimeForDisplay(afternoon, "24h"), "14:05");
  assert.equal(formatTimeForDisplay(afternoon, "12h"), "2:05 PM");
  assert.equal(
    formatTimeForDisplay(afternoon, "12h", { am: "ص", pm: "م" }),
    "2:05 م",
  );
  assert.equal(formatTimeForDisplay(midnight, "12h"), "12:30 AM");
  assert.equal(formatTimeInputForFormat(afternoon, "12h"), "02:05");
  assert.equal(formatTimeInputForFormat(afternoon, "24h"), "14:05");

  // Arabic-Indic digit normalization & flexible parsing
  assert.equal(normalizeDigits("١٤:٣٥"), "14:35");
  assert.deepEqual(parseFlexibleTimeInput("١٤:٣٥"), { hour: 14, minute: 35 });
  assert.deepEqual(parseFlexibleTimeInput("2:35 PM"), { hour: 14, minute: 35 });
  assert.deepEqual(parseFlexibleTimeInput("02:05 م"), { hour: 14, minute: 5 });
  assert.deepEqual(parseFlexibleTimeInput("12:05 ص"), { hour: 0, minute: 5 });
  assert.deepEqual(
    parseFlexibleTimeInput("2:45", { timeFormat: "12h", period: "PM" }),
    { hour: 14, minute: 45 },
  );
  assert.deepEqual(
    parseFlexibleTimeInput("12:10", { timeFormat: "12h", period: "AM" }),
    { hour: 0, minute: 10 },
  );
  // Explicit 24h typed while in 12h mode still works
  assert.deepEqual(
    parseFlexibleTimeInput("19:20", { timeFormat: "12h", period: "AM" }),
    { hour: 19, minute: 20 },
  );
  assert.equal(parseFlexibleTimeInput("25:00"), null);
  assert.equal(parseFlexibleTimeInput("13:00 PM"), null);
  assert.equal(parseFlexibleTimeInput("12:60"), null);
});
