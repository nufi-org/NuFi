import {
  applyConsumedAtPreset,
  buildInitialConsumedAtForDay,
  clampNotInFuture,
  collectAffectedDays,
  combineLocalDateAndTime,
  detectConsumedAtPreset,
  formatDayKeyInTimezone,
  formatTimeForDisplay,
  formatTimeHHMM,
  formatTimeInputForFormat,
  getDeviceTimezone,
  getUtcOffsetMinutes,
  hydrateLegacyConsumedAt,
  isSameLocalDay,
  isValidLocalDateInput,
  isValidTimeInput,
  normalizeConsumedAtPayload,
  normalizeDigits,
  parseFlexibleTimeInput,
  parseIsoDayString,
  parseValidDate,
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
  to12HourParts,
  to24Hour,
} from "./consumedAt";

describe("consumedAt helpers", () => {
  it("reads device timezone and offsets safely", () => {
    expect(typeof getDeviceTimezone() === "string" || getDeviceTimezone() === undefined).toBe(
      true,
    );
    expect(Number.isFinite(getUtcOffsetMinutes(new Date()))).toBe(true);
  });

  it("formats local day keys and compares local days", () => {
    const date = new Date(2026, 2, 5, 10, 30);
    expect(formatDayKeyInTimezone(date)).toBe("2026-03-05");
    expect(formatDayKeyInTimezone(date, "UTC", 0)).toBe("2026-03-05");
    expect(formatDayKeyInTimezone(date, "Not/AZone", 0)).toBe("2026-03-05");
    expect(isSameLocalDay(date, new Date(2026, 2, 5, 23, 0))).toBe(true);
    expect(isSameLocalDay(date, new Date(2026, 2, 6, 0, 0))).toBe(false);
  });

  it("parses valid dates and ISO day strings", () => {
    expect(parseValidDate("2026-03-05")?.getHours()).toBe(0);
    expect(parseValidDate("2026-03-05T12:00:00.000Z")?.toISOString()).toBe(
      "2026-03-05T12:00:00.000Z",
    );
    expect(parseValidDate(new Date(2026, 0, 1))?.getFullYear()).toBe(2026);
    expect(parseValidDate(new Date(Number.NaN))).toBeNull();
    expect(parseValidDate("")).toBeNull();
    expect(parseValidDate("not a date")).toBeNull();
    expect(parseValidDate(null)).toBeNull();

    expect(parseIsoDayString("2026-03-05")).toEqual({
      year: 2026,
      month: 3,
      day: 5,
    });
    expect(parseIsoDayString("2026-02-30")).toBeNull();
    expect(parseIsoDayString("bad")).toBeNull();
    expect(parseIsoDayString(undefined)).toBeNull();
  });

  it("validates local date inputs against today", () => {
    const now = new Date(2026, 2, 5, 12);
    expect(isValidLocalDateInput("2026-03-05", now)).toBe(true);
    expect(isValidLocalDateInput("2026-03-04", now)).toBe(true);
    expect(isValidLocalDateInput("2026-03-06", now)).toBe(false);
    expect(isValidLocalDateInput("2026-03-05T12:00", now)).toBe(false);
    expect(isValidLocalDateInput("bad", now)).toBe(false);
  });

  it("normalizes digits and converts between 12h and 24h", () => {
    expect(normalizeDigits("١٢:٣٤ ۵۶")).toBe("12:34 56");
    expect(to12HourParts(0)).toEqual({ hour12: 12, period: "AM" });
    expect(to12HourParts(12)).toEqual({ hour12: 12, period: "PM" });
    expect(to12HourParts(13)).toEqual({ hour12: 1, period: "PM" });
    expect(to12HourParts(-1)).toEqual({ hour12: 11, period: "PM" });
    expect(to12HourParts(24)).toEqual({ hour12: 12, period: "AM" });
    expect(to24Hour(12, "AM")).toBe(0);
    expect(to24Hour(12, "PM")).toBe(12);
    expect(to24Hour(1, "AM")).toBe(1);
    expect(to24Hour(1, "PM")).toBe(13);
    expect(to24Hour(0, "PM")).toBe(13);
  });

  it("validates and formats time inputs", () => {
    expect(isValidTimeInput("23:59")).toBe(true);
    expect(isValidTimeInput("٠٨:٣٠")).toBe(true);
    expect(isValidTimeInput("24:00")).toBe(false);
    expect(isValidTimeInput("12:60")).toBe(false);
    expect(isValidTimeInput("1:2")).toBe(false);

    const morning = new Date(2026, 2, 5, 8, 5);
    const evening = new Date(2026, 2, 5, 20, 7);
    expect(formatTimeHHMM(morning)).toBe("08:05");
    expect(formatTimeForDisplay(morning)).toBe("08:05");
    expect(formatTimeForDisplay(morning, "12h")).toBe("8:05 AM");
    expect(
      formatTimeForDisplay(evening, "12h", { am: "ص", pm: "م" }),
    ).toBe("8:07 م");
    expect(formatTimeInputForFormat(morning)).toBe("08:05");
    expect(formatTimeInputForFormat(morning, "12h")).toBe("08:05");
    expect(formatTimeInputForFormat(evening, "12h")).toBe("08:07");
  });

  it("parses flexible time input across suffixes and 12h options", () => {
    expect(parseFlexibleTimeInput("")).toBeNull();
    expect(parseFlexibleTimeInput("invalid")).toBeNull();
    expect(parseFlexibleTimeInput("12:60")).toBeNull();
    expect(parseFlexibleTimeInput("8:30")).toEqual({ hour: 8, minute: 30 });
    expect(parseFlexibleTimeInput("٠٨:٣٠")).toEqual({ hour: 8, minute: 30 });
    expect(parseFlexibleTimeInput("5:15 pm")).toEqual({ hour: 17, minute: 15 });
    expect(parseFlexibleTimeInput("5:15 p.m.")).toEqual({ hour: 17, minute: 15 });
    expect(parseFlexibleTimeInput("5:15 م")).toEqual({ hour: 17, minute: 15 });
    expect(parseFlexibleTimeInput("5:15 am")).toEqual({ hour: 5, minute: 15 });
    expect(parseFlexibleTimeInput("5:15 ص")).toEqual({ hour: 5, minute: 15 });
    expect(parseFlexibleTimeInput("0:30 am")).toBeNull();
    expect(parseFlexibleTimeInput("13:30 pm")).toBeNull();
    expect(parseFlexibleTimeInput("7:45", { timeFormat: "12h", period: "PM" })).toEqual({
      hour: 19,
      minute: 45,
    });
    expect(parseFlexibleTimeInput("7:45", { timeFormat: "12h", period: "AM" })).toEqual({
      hour: 7,
      minute: 45,
    });
    expect(parseFlexibleTimeInput("0:45", { timeFormat: "12h", period: "AM" })).toEqual({
      hour: 0,
      minute: 45,
    });
    expect(parseFlexibleTimeInput("15:45", { timeFormat: "12h", period: "PM" })).toEqual({
      hour: 15,
      minute: 45,
    });
    expect(parseFlexibleTimeInput("25:45", { timeFormat: "12h", period: "PM" })).toBeNull();
    expect(parseFlexibleTimeInput("24:00")).toBeNull();
  });

  it("combines local date and time with future guards", () => {
    const now = new Date(2026, 2, 5, 12, 0);
    expect(combineLocalDateAndTime("2026-03-05", "10:30", now)?.getTime()).toBe(
      new Date(2026, 2, 5, 10, 30).getTime(),
    );
    expect(combineLocalDateAndTime("2026-03-05", "12:00", now)).not.toBeNull();
    expect(combineLocalDateAndTime("2026-03-05", "12:02", now)).toBeNull();
    expect(combineLocalDateAndTime("2026-03-05", "25:00", now)).toBeNull();
    expect(combineLocalDateAndTime("bad", "10:00", now)).toBeNull();
  });

  it("clamps future and invalid dates safely", () => {
    const now = new Date(2026, 2, 5, 12, 0);
    expect(clampNotInFuture(new Date(2026, 2, 5, 11), now).getTime()).toBe(
      new Date(2026, 2, 5, 11).getTime(),
    );
    expect(clampNotInFuture(new Date(2026, 2, 5, 13), now).getTime()).toBe(
      now.getTime(),
    );
    expect(clampNotInFuture(new Date(Number.NaN), now).getTime()).toBe(
      now.getTime(),
    );
  });

  it("normalizes consumedAt payloads with timezone and offset resolution", () => {
    const now = new Date("2026-03-05T20:00:00.000Z");
    const normalized = normalizeConsumedAtPayload(
      new Date("2026-03-05T08:00:00.000Z"),
      { timezone: "Asia/Riyadh", utcOffsetMinutes: 180, now },
    );
    expect(normalized).toMatchObject({
      consumedAt: "2026-03-05T08:00:00.000Z",
      timezone: "Asia/Riyadh",
      utcOffsetMinutes: 180,
      day: "2026-03-05",
    });

    const future = normalizeConsumedAtPayload("2026-03-06T08:00:00.000Z", {
      now,
    });
    expect(future.consumedAt).toBe(now.toISOString());

    const allowFuture = normalizeConsumedAtPayload("2026-03-06T08:00:00.000Z", {
      now,
      allowFuture: true,
      timezone: "   ",
      utcOffsetMinutes: Number.NaN,
    });
    expect(allowFuture.consumedAt).toBe("2026-03-06T08:00:00.000Z");
    expect(allowFuture.timezone).toBe(getDeviceTimezone());
    expect(Number.isFinite(allowFuture.utcOffsetMinutes)).toBe(true);

    const invalid = normalizeConsumedAtPayload("bad-date", { now });
    expect(invalid.consumedAt).toBe(now.toISOString());
  });

  it("builds initial consumedAt and applies presets on today and past days", () => {
    const now = new Date(2026, 2, 5, 18, 45, 0);
    expect(buildInitialConsumedAtForDay(undefined, now).getTime()).toBe(
      now.getTime(),
    );
    expect(buildInitialConsumedAtForDay("bad", now).getTime()).toBe(now.getTime());
    expect(buildInitialConsumedAtForDay("2026-03-05", now).getTime()).toBe(
      now.getTime(),
    );
    const past = buildInitialConsumedAtForDay("2026-03-03", now);
    expect(formatDayKeyInTimezone(past)).toBe("2026-03-03");
    expect(past.getHours()).toBe(18);
    expect(past.getMinutes()).toBe(45);
    expect(past.getSeconds()).toBe(0);

    expect(applyConsumedAtPreset("now", now, now).getTime()).toBe(now.getTime());
    const pastBase = new Date(2026, 2, 3, 14, 0);
    const scopedNow = applyConsumedAtPreset("now", pastBase, now);
    expect(formatDayKeyInTimezone(scopedNow)).toBe("2026-03-03");
    expect(scopedNow.getHours()).toBe(18);
    expect(applyConsumedAtPreset("minus_15m", now, now).getMinutes()).toBe(30);
    expect(applyConsumedAtPreset("minus_30m", now, now).getMinutes()).toBe(15);
    expect(applyConsumedAtPreset("minus_1h", now, now).getHours()).toBe(17);
    const scopedOffset = applyConsumedAtPreset("minus_1h", pastBase, now);
    expect(formatDayKeyInTimezone(scopedOffset)).toBe("2026-03-03");
    expect(scopedOffset.getHours()).toBe(13);
    expect(applyConsumedAtPreset("morning", now, now).getHours()).toBe(8);
    expect(applyConsumedAtPreset("midday", now, now).getHours()).toBe(13);
    expect(applyConsumedAtPreset("evening", now, now).getHours()).toBe(18);
    expect(
      applyConsumedAtPreset("morning", now, now, { scopeToBaseDay: false }).getHours(),
    ).toBe(8);
  });

  it("detects presets from timestamps", () => {
    const now = new Date(2026, 2, 5, 20, 30, 0);
    expect(detectConsumedAtPreset(now, now)).toBe("now");
    expect(detectConsumedAtPreset(new Date(now.getTime() - 15 * 60_000), now)).toBe(
      "minus_15m",
    );
    expect(detectConsumedAtPreset(new Date(now.getTime() - 30 * 60_000), now)).toBe(
      "minus_30m",
    );
    expect(detectConsumedAtPreset(new Date(now.getTime() - 60 * 60_000), now)).toBe(
      "minus_1h",
    );
    expect(
      detectConsumedAtPreset(new Date(2026, 2, 5, 8, 0), now),
    ).toBe("morning");
    expect(
      detectConsumedAtPreset(new Date(2026, 2, 5, 13, 0), now),
    ).toBe("midday");
    expect(
      detectConsumedAtPreset(new Date(2026, 2, 5, 19, 0), now),
    ).toBe("evening");
    expect(
      detectConsumedAtPreset(new Date(2026, 2, 5, 8, 30), now),
    ).toBe("custom");
    expect(
      detectConsumedAtPreset(new Date(2026, 2, 5, 10, 0), now),
    ).toBe("custom");
    expect(
      detectConsumedAtPreset(new Date(2026, 2, 4, 20, 30), now),
    ).toBe("custom");
    expect(
      detectConsumedAtPreset(new Date(now.getTime() + 10 * 60_000), now),
    ).toBe("custom");
    expect(
      detectConsumedAtPreset(new Date(now.getTime() + 30_000), now),
    ).toBe("now");
  });

  it("resolves consumed ISO and day with legacy fallbacks", () => {
    expect(
      resolveRecordConsumedAtIso({
        consumedAt: "2026-03-05T08:00:00.000Z",
        loggedAt: "2026-03-04T08:00:00.000Z",
      }),
    ).toBe("2026-03-05T08:00:00.000Z");
    expect(
      resolveRecordConsumedAtIso({
        loggedAt: "2026-03-04T08:00:00.000Z",
        createdAt: "2026-03-03T08:00:00.000Z",
      }),
    ).toBe("2026-03-04T08:00:00.000Z");
    expect(
      resolveRecordConsumedAtIso({ createdAt: "2026-03-03T08:00:00.000Z" }),
    ).toBe("2026-03-03T08:00:00.000Z");
    expect(resolveRecordConsumedAtIso({})).toBeUndefined();

    expect(
      resolveRecordConsumedDay({
        consumedAt: "2026-03-05T22:30:00.000Z",
        timezone: "Asia/Riyadh",
      }),
    ).toBe("2026-03-06");
    expect(
      resolveRecordConsumedDay({
        loggedAt: "2026-03-05T22:30:00.000Z",
        utcOffsetMinutes: -480,
      }),
    ).toBe("2026-03-05");
    expect(resolveRecordConsumedDay({ day: "2026-03-02T12:00:00Z" })).toBe(
      "2026-03-02",
    );
    expect(resolveRecordConsumedDay({ day: "not-a-day" })).toBe("");
    expect(resolveRecordConsumedDay({ createdAt: "2026-03-01T12:00:00Z" })).toBe(
      "2026-03-01"
    );
    expect(resolveRecordConsumedDay({})).toBe("");
  });

  it("collects affected days and hydrates legacy records", () => {
    expect(
      collectAffectedDays("2026-03-01", "2026-03-01T12:00:00Z", "2026-03-02", null, "bad"),
    ).toEqual(["2026-03-01", "2026-03-02"]);

    const legacy = hydrateLegacyConsumedAt({
      createdAt: "2026-03-01T12:00:00.000Z",
      day: "2026-03-01",
    });
    expect(legacy.consumedAt).toBe("2026-03-01T12:00:00.000Z");
    expect(legacy.day).toBe("2026-03-01");

    const already = hydrateLegacyConsumedAt({
      consumedAt: "2026-03-02T08:00:00.000Z",
    });
    expect(already.consumedAt).toBe("2026-03-02T08:00:00.000Z");
    expect(already.day).toBeDefined();

    const empty = hydrateLegacyConsumedAt({});
    expect(empty.consumedAt).toBeUndefined();
    expect(empty.day).toBeUndefined();
  });
});
