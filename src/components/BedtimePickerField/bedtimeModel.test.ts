import {
  BEDTIME_PRESETS,
  getDeviceTimezone,
  normalizeBedtimeInput,
  resolveBedtimeDraftCommit,
  resolveCompleteClockInput,
  resolveSteppedBedtime,
} from "./bedtimeModel";

describe("bedtimeModel", () => {
  it("exposes bedtime presets", () => {
    expect(BEDTIME_PRESETS).toEqual([
      "21:30",
      "22:30",
      "23:30",
      "00:30",
      "01:30",
      "02:30",
    ]);
  });

  it("normalizes full times and hour-only inputs including Arabic digits", () => {
    expect(normalizeBedtimeInput(" 21:30 ")).toBe("21:30");
    expect(normalizeBedtimeInput("٢١:٣٠")).toBe("21:30");
    expect(normalizeBedtimeInput("۲۱：۳۰")).toBe("21:30");
    expect(normalizeBedtimeInput("9.15")).toBe("09:15");
    expect(normalizeBedtimeInput("12:5")).toBe("12:05");
    expect(normalizeBedtimeInput("9")).toBe("09:00");
    expect(normalizeBedtimeInput("23")).toBe("23:00");
    expect(normalizeBedtimeInput("")).toBeNull();
    expect(normalizeBedtimeInput("   ")).toBeNull();
    expect(normalizeBedtimeInput("24:00")).toBeNull();
    expect(normalizeBedtimeInput("12:60")).toBeNull();
    expect(normalizeBedtimeInput("-1:00")).toBeNull();
    expect(normalizeBedtimeInput("abc")).toBeNull();
    expect(normalizeBedtimeInput("1:2:3")).toBeNull();
    expect(normalizeBedtimeInput("123")).toBeNull();
    expect(normalizeBedtimeInput("24")).toBeNull();
  });

  it("reads the device timezone defensively", () => {
    const compact = getDeviceTimezone();
    expect(compact === null || typeof compact === "string").toBe(true);

    const spy = jest.spyOn(Intl, "DateTimeFormat");
    spy.mockReturnValueOnce({
      resolvedOptions: () => ({ timeZone: "UTC" }),
    } as never);
    expect(getDeviceTimezone()).toBe("UTC");

    spy.mockReturnValueOnce({
      resolvedOptions: () => ({ timeZone: "" }),
    } as never);
    expect(getDeviceTimezone()).toBeNull();

    spy.mockImplementationOnce(() => {
      throw new Error("intl failed");
    });
    expect(getDeviceTimezone()).toBeNull();
    spy.mockRestore();
  });

  it("commits drafts for empty, invalid, and valid inputs", () => {
    expect(
      resolveBedtimeDraftCommit({
        raw: "  ",
        displayedHHMM: "22:00",
        hasCustomValue: true,
      }),
    ).toEqual({ nextValue: null, draftText: "22:00" });
    expect(
      resolveBedtimeDraftCommit({
        raw: "",
        displayedHHMM: "22:00",
        hasCustomValue: false,
      }),
    ).toEqual({ nextValue: undefined, draftText: "22:00" });
    expect(
      resolveBedtimeDraftCommit({
        raw: "bad",
        displayedHHMM: "22:00",
        hasCustomValue: true,
      }),
    ).toEqual({ nextValue: undefined, draftText: "22:00" });
    expect(
      resolveBedtimeDraftCommit({
        raw: "9:15",
        displayedHHMM: "22:00",
        hasCustomValue: true,
      }),
    ).toEqual({ nextValue: "09:15", draftText: "09:15" });
  });

  it("resolves complete clock input and stepped bedtimes", () => {
    expect(resolveCompleteClockInput("9:15")).toBe("09:15");
    expect(resolveCompleteClockInput("9")).toBeNull();
    expect(resolveCompleteClockInput("bad:xx")).toBeNull();

    expect(
      resolveSteppedBedtime({
        displayedHHMM: "22:30",
        bedHour: 22,
        deltaMinutes: 30,
      }),
    ).toBe("23:00");
    expect(
      resolveSteppedBedtime({
        displayedHHMM: "22:30",
        bedHour: 22,
        deltaMinutes: -30,
      }),
    ).toBe("22:00");
    expect(
      resolveSteppedBedtime({
        displayedHHMM: "bad",
        bedHour: 23,
        deltaMinutes: 30,
      }),
    ).toBe("23:30");
  });
});
