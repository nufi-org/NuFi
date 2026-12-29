import {
  addDaysToLocalDay,
  formatDateTime,
  formatDayRange,
  isolateLtr,
  readScreenSnapshot,
} from "./helpers";

const mockGetLayoutScreenOptions = jest.fn();
const mockHasUndoSnapshot = jest.fn();
const mockHasPreferenceUndoSnapshot = jest.fn();
const mockGetDataLayoutStatus = jest.fn();
const mockGetVaultSummary = jest.fn();

jest.mock("../layoutManager", () => ({
  getLayoutScreenOptions: () => mockGetLayoutScreenOptions(),
  hasUndoSnapshot: () => mockHasUndoSnapshot(),
}));

jest.mock("../preferencesManager", () => ({
  hasPreferenceUndoSnapshot: () => mockHasPreferenceUndoSnapshot(),
}));

jest.mock("../status", () => ({
  getDataLayoutStatus: () => mockGetDataLayoutStatus(),
}));

jest.mock("../vault", () => ({
  getVaultSummary: () => mockGetVaultSummary(),
}));

describe("dataLayout helpers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetLayoutScreenOptions.mockReturnValue([{ id: "home" }]);
    mockHasUndoSnapshot.mockReturnValue(true);
    mockHasPreferenceUndoSnapshot.mockReturnValue(false);
    mockGetDataLayoutStatus.mockReturnValue({ meals: 1 });
    mockGetVaultSummary.mockReturnValue({ batchCount: 2 });
  });

  it("isolates LTR content with directional markers", () => {
    expect(isolateLtr("2026-03-01")).toBe("\u20662026-03-01\u2069");
  });

  it("adds days to valid local day strings and passes invalid strings through", () => {
    expect(addDaysToLocalDay("2026-03-01", 1)).toBe("2026-03-02");
    expect(addDaysToLocalDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysToLocalDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToLocalDay("bad", 1)).toBe("bad");
    expect(addDaysToLocalDay("2026-03", 1)).toBe("2026-03");
    expect(addDaysToLocalDay("0-03-01", 1)).toBe("0-03-01");
    expect(addDaysToLocalDay("2026-0-01", 1)).toBe("2026-0-01");
    expect(addDaysToLocalDay("2026-03-0", 1)).toBe("2026-03-0");
  });

  it("formats valid timestamps in both languages and falls back on invalid input", () => {
    const timestamp = new Date(2026, 2, 5, 14, 30).getTime();
    const options: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    };
    expect(formatDateTime(timestamp, "en")).toBe(
      new Date(timestamp).toLocaleString("en", options),
    );
    expect(formatDateTime(timestamp, "ar")).toBe(
      new Date(timestamp).toLocaleString("ar", options),
    );
    expect(formatDateTime("2026-03-05", "en")).not.toBe("");
    expect(formatDateTime("not-a-date", "en")).toBe("not-a-date");
    expect(formatDateTime(Number.NaN, "en")).toBe("");

    const spy = jest
      .spyOn(Date.prototype, "toLocaleString")
      .mockImplementationOnce(() => {
        throw new Error("locale failed");
      });
    expect(formatDateTime(timestamp, "en")).toBe(
      new Date(timestamp).toISOString(),
    );
    spy.mockRestore();
  });

  it("formats day ranges with directionality and deduplication", () => {
    expect(formatDayRange(undefined, undefined)).toBe("");
    expect(formatDayRange(undefined, "2026-03-02")).toBe(
      "\u20662026-03-02\u2069",
    );
    expect(formatDayRange("2026-03-01", undefined)).toBe(
      "\u20662026-03-01\u2069",
    );
    expect(formatDayRange("2026-03-01", "2026-03-01")).toBe(
      "\u20662026-03-01\u2069",
    );
    expect(formatDayRange("2026-03-01", "2026-03-02")).toBe(
      "\u20662026-03-01\u2069 – \u20662026-03-02\u2069",
    );
  });

  it("reads screen snapshots from all data sources", () => {
    expect(readScreenSnapshot()).toEqual({
      status: { meals: 1 },
      layoutOptions: [{ id: "home" }],
      globalUndoAvailable: true,
      preferenceUndoAvailable: false,
      vaultSummary: { batchCount: 2 },
    });
  });
});
