import type { VaultReport } from "../types";
import {
  DAY_PATTERN,
  HISTORY_LIMIT,
  dayInBounds,
  errorText,
  failedWriteOutcome,
  isVaultWritten,
  isValidDay,
  normalizeEmail,
  normalizeRange,
  readJsonArray,
  resolveSelectionBounds,
  vaultWriteFailure,
  writeJson,
} from "./shared";

const mockData = new Map<string, string>();
const mockFailReads = new Set<string>();
const mockFailWrites = new Set<string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => {
      if (mockFailReads.has(key)) throw new Error(`read ${key}`);
      return mockData.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (mockFailWrites.has(key)) throw new Error(`write ${key}`);
      mockData.set(key, value);
    },
  },
}));

const report = (status: VaultReport["status"], error?: string): VaultReport => ({
  status,
  ...(error ? { error } : {}),
});

describe("dataManagement logs shared helpers", () => {
  beforeEach(() => {
    mockData.clear();
    mockFailReads.clear();
    mockFailWrites.clear();
  });

  it("normalizes emails and errors", () => {
    expect(normalizeEmail(undefined)).toBe("");
    expect(normalizeEmail(null)).toBe("");
    expect(normalizeEmail("  User@Example.COM ")).toBe("user@example.com");
    expect(errorText(new Error("boom"), "fallback")).toBe("boom");
    expect(errorText("not-error", "fallback")).toBe("fallback");
  });

  it("reads JSON arrays with invalid and failing payloads", () => {
    expect(readJsonArray("MEALS")).toEqual({ items: [], failed: 0 });

    mockData.set("MEALS", JSON.stringify([{ id: "a" }]));
    expect(readJsonArray<{ id: string }>("MEALS")).toEqual({
      items: [{ id: "a" }],
      failed: 0,
    });

    mockData.set("MEALS", "{}");
    expect(readJsonArray("MEALS")).toEqual({
      items: [],
      failed: 1,
      error: "invalid_array_payload",
    });

    mockData.set("MEALS", "[broken");
    expect(readJsonArray("MEALS")).toMatchObject({
      items: [],
      failed: 1,
    });

    mockFailReads.add("MEALS");
    expect(readJsonArray("MEALS")).toEqual({
      items: [],
      failed: 1,
      error: "read MEALS",
    });
  });

  it("writes JSON and reports failures", () => {
    expect(writeJson("MEALS", [{ id: "a" }])).toEqual({ failed: 0 });
    expect(mockData.get("MEALS")).toBe(JSON.stringify([{ id: "a" }]));

    mockFailWrites.add("MEALS");
    expect(writeJson("MEALS", [])).toEqual({
      failed: 1,
      error: "write MEALS",
    });
  });

  it("validates days and normalizes ranges", () => {
    expect(DAY_PATTERN.test("2026-03-01")).toBe(true);
    expect(HISTORY_LIMIT).toBe(400);
    expect(isValidDay("2026-03-01")).toBe(true);
    expect(isValidDay(undefined)).toBe(false);
    expect(isValidDay("2026-3-1")).toBe(false);

    expect(normalizeRange(undefined, "2026-03-01")).toBeNull();
    expect(normalizeRange("2026-03-01", "bad")).toBeNull();
    expect(
      normalizeRange("2026-03-01", "2026-03-05"),
    ).toEqual({ startDay: "2026-03-01", endDay: "2026-03-05" });
    expect(
      normalizeRange("2026-03-05", "2026-03-01"),
    ).toEqual({ startDay: "2026-03-01", endDay: "2026-03-05" });
  });

  it("resolves selection bounds for all, day, and range modes", () => {
    expect(resolveSelectionBounds({ mode: "all" })).toEqual({ valid: true });
    expect(resolveSelectionBounds({ mode: "day", day: "2026-03-01" })).toEqual({
      startDay: "2026-03-01",
      endDay: "2026-03-01",
      valid: true,
    });
    expect(resolveSelectionBounds({ mode: "day", day: "bad" })).toEqual({
      valid: false,
    });
    expect(
      resolveSelectionBounds({
        mode: "range",
        startDay: "2026-03-05",
        endDay: "2026-03-01",
      }),
    ).toEqual({
      startDay: "2026-03-01",
      endDay: "2026-03-05",
      valid: true,
    });
    expect(
      resolveSelectionBounds({
        mode: "range",
        startDay: "2026-03-01",
        endDay: "bad",
      }),
    ).toEqual({ valid: false });
  });

  it("checks day bounds inclusively", () => {
    expect(dayInBounds("2026-03-02", "2026-03-01", "2026-03-03")).toBe(true);
    expect(dayInBounds("2026-02-28", "2026-03-01", "2026-03-03")).toBe(false);
    expect(dayInBounds("2026-03-04", "2026-03-01", "2026-03-03")).toBe(false);
    expect(dayInBounds("2026-03-01")).toBe(true);
  });

  it("builds vault failure and write failure outcomes", () => {
    const failed = report("failed", "vault_full");
    expect(vaultWriteFailure(failed)).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      vault: failed,
      errors: ["vault_full"],
    });
    expect(vaultWriteFailure(report("failed"))).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      vault: report("failed"),
      errors: undefined,
    });
    expect(
      failedWriteOutcome({
        failed: 2,
        error: "explicit",
        vault: failed,
        fallbackError: "fallback",
      }),
    ).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 2,
      vault: failed,
      errors: ["explicit"],
    });
    expect(
      failedWriteOutcome({ failed: 1, fallbackError: "fallback" }),
    ).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      vault: undefined,
      errors: ["fallback"],
    });
  });

  it("detects written vault reports", () => {
    expect(isVaultWritten(report("written"))).toBe(true);
    expect(isVaultWritten(report("failed"))).toBe(false);
    expect(isVaultWritten(report("not_requested"))).toBe(false);
  });
});
