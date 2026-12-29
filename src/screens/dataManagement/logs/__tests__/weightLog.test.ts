import type { User, WeightHistory } from "@/src/query/hooks/userStorage";
import { VAULT_STORAGE_KEY } from "../../vault";
import { _queryClient } from "@/src/query/QueryProvider";
import {
  applyWeightIdRemovalToStores,
  collectWeightGroups,
  countGroupedWeightIds,
  deleteWeightLogSelection,
  filterUserWeightIds,
  groupWeightIdsByEmail,
  previewWeightLogCleanup,
  weightEntryDay,
  writeUpdatedUserStores,
} from "../weightLog";

const mockStorageData = new Map<string, string>();
const mockFailGetKeys = new Set<string>();
const mockFailSetKeys = new Set<string>();
jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => {
      if (mockFailGetKeys.has(key)) throw new Error(`read ${key}`);
      return mockStorageData.get(key);
    },
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error(`write ${key}`);
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    setQueryData: jest.fn(),
    invalidateQueries: jest.fn(),
  },
}));


const entry = (
  id: string,
  day: string,
  newWeight = 80,
): WeightHistory => ({
  id,
  createdAt: `${day}T12:00:00.000Z`,
  oldWeight: newWeight + 1,
  newWeight,
});

const user = (email: string, history: WeightHistory[]): User => ({
  email,
  height: 170,
  weight: 80,
  gender: "male",
  age: 30,
  firstName: "Test",
  lastName: "User",
  nutritionalNeed: { calories: 2000, carbs: 250, protein: 120, fat: 60 },
  weightHistory: history,
});

const waitForVault = async () => {
  await Promise.resolve();
};

describe("weightLog", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailGetKeys.clear();
    mockFailSetKeys.clear();
    jest.clearAllMocks();
  });

  it("derives entry days and groups normalized users safely", () => {
    expect(weightEntryDay(entry("w1", "2026-03-01"))).toBe("2026-03-01");
    expect(
      weightEntryDay({ ...entry("w2", "2026-03-01"), createdAt: "bad-date" }),
    ).toBe("bad-date");

    const groups = collectWeightGroups(user("User@Example.com", [entry("w1", "2026-03-01")]), [
      user(" user@example.com ", [
        entry("w1", "2026-03-01"),
        entry("w2", "2026-03-02"),
        { ...entry("bad", "2026-03-02"), id: 123 as unknown as string },
      ]),
      user("other@example.com", [entry("w3", "2026-03-03")]),
    ]);
    expect(groups.get("user@example.com")?.size).toBe(2);
    expect(groups.get("other@example.com")?.size).toBe(1);
  });

  it("previews cleanup bounds, read failures, and invalid selections", () => {
    mockStorageData.set("USER", JSON.stringify(user("User@Example.com", [
      entry("w1", "2026-03-01"),
      entry("w2", "2026-03-02"),
    ])));
    mockStorageData.set("LOCAL_USERS", JSON.stringify([
      user(" user@example.com ", [
        entry("w2", "2026-03-02"),
        entry("w3", "2026-03-03"),
      ]),
    ]));

    expect(
      previewWeightLogCleanup({ mode: "range", startDay: "2026-03-02", endDay: "2026-03-01" }),
    ).toEqual({
      entryCount: 2,
      dayCount: 2,
      days: ["2026-03-01", "2026-03-02"],
      failed: 0,
    });
    expect(previewWeightLogCleanup({ mode: "day", day: "bad" })).toEqual({
      entryCount: 0,
      dayCount: 0,
      days: [],
      failed: 1,
    });
    expect(previewWeightLogCleanup({ mode: "all" }).entryCount).toBe(3);

    mockFailGetKeys.add("USER");
    expect(previewWeightLogCleanup({ mode: "day", day: "2026-03-01" })).toMatchObject({
      entryCount: 0,
      failed: 1,
    });
    mockFailGetKeys.clear();
    mockFailGetKeys.add("LOCAL_USERS");
    expect(previewWeightLogCleanup({ mode: "day", day: "2026-03-01" })).toMatchObject({
      entryCount: 1,
      failed: 1,
    });
  });

  it("writes updated stores and reports write failures", () => {
    const nextUser = user("user@example.com", []);
    expect(writeUpdatedUserStores(nextUser, [nextUser])).toEqual({
      failed: 0,
      errors: [],
    });
    expect(_queryClient.setQueryData).toHaveBeenCalledWith(["me"], nextUser);

    (_queryClient.setQueryData as jest.Mock).mockImplementationOnce(() => {
      throw new Error("cache unavailable");
    });
    expect(writeUpdatedUserStores(nextUser, undefined)).toEqual({
      failed: 0,
      errors: [],
    });

    mockFailSetKeys.add("USER");
    mockFailSetKeys.add("LOCAL_USERS");
    const failed = writeUpdatedUserStores(nextUser, [nextUser]);
    expect(failed.failed).toBe(2);
    expect(failed.errors).toEqual(["write USER", "write LOCAL_USERS"]);
  });

  it("filters weight ids and applies removals to user stores", () => {
    const ids = groupWeightIdsByEmail([
      { email: "User@Example.com", entries: [entry("w1", "2026-03-01")] },
      { email: " user@example.com ", entries: [entry("w2", "2026-03-02")] },
    ]);
    expect(countGroupedWeightIds(ids)).toBe(2);
    expect(ids.get("user@example.com")?.size).toBe(2);

    const candidate = user("user@example.com", [
      entry("w1", "2026-03-01"),
      entry("w3", "2026-03-03"),
    ]);
    const filtered = filterUserWeightIds({ candidate, idsByEmail: ids });
    expect(filtered.changed).toBe(true);
    expect(filtered.next.weightHistory.map((item) => item.id)).toEqual(["w3"]);

    const unchanged = filterUserWeightIds({
      candidate: user("other@example.com", [entry("w1", "2026-03-01")]),
      idsByEmail: ids,
    });
    expect(unchanged.changed).toBe(false);
    const noHistory = filterUserWeightIds({
      candidate: { ...user("user@example.com", []), weightHistory: undefined } as unknown as User,
      idsByEmail: ids,
    });
    expect(noHistory.changed).toBe(false);

    const removal = applyWeightIdRemovalToStores({
      user: candidate,
      localUsers: [candidate, user("other@example.com", [entry("w9", "2026-03-09")])],
      idsByEmail: ids,
    });
    expect(removal.nextUser?.weightHistory.map((item) => item.id)).toEqual(["w3"]);
    expect(removal.localChanged).toBe(true);
    expect(removal.nextLocalUsers[0].weightHistory.map((item) => item.id)).toEqual(["w3"]);
    expect(removal.nextLocalUsers[1].weightHistory).toHaveLength(1);
  });

  it("handles invalid ranges, read failures, and empty selections", () => {
    expect(
      deleteWeightLogSelection({ mode: "day", day: "bad" }),
    ).toMatchObject({ deleted: 0, failed: 1, errors: ["invalid_range"] });

    mockFailGetKeys.add("USER");
    expect(
      deleteWeightLogSelection({ mode: "all" }),
    ).toMatchObject({ deleted: 0, failed: 1, errors: ["read USER"] });
    mockFailGetKeys.clear();
    mockFailGetKeys.add("LOCAL_USERS");
    expect(
      deleteWeightLogSelection({ mode: "all" }),
    ).toMatchObject({ deleted: 0, failed: 1, errors: ["read LOCAL_USERS"] });
    mockFailGetKeys.clear();

    mockStorageData.set("USER", JSON.stringify(user("user@example.com", [
      entry("w1", "2026-03-01"),
    ])));
    expect(
      deleteWeightLogSelection({ mode: "day", day: "2026-03-05" }),
    ).toEqual({ deleted: 0, skipped: 0, failed: 0 });
  });

  it("permanently deletes matching weight entries across stores", async () => {
    mockStorageData.set("USER", JSON.stringify(user("User@Example.com", [
      entry("w1", "2026-03-01"),
      entry("w2", "2026-03-02"),
      entry("w3", "2026-03-03"),
    ])));
    mockStorageData.set("LOCAL_USERS", JSON.stringify([
      user(" user@example.com ", [
        entry("w2", "2026-03-02"),
        entry("w4", "2026-03-04"),
      ]),
    ]));

    const outcome = deleteWeightLogSelection(
      { mode: "range", startDay: "2026-03-01", endDay: "2026-03-02" },
      { permanent: true },
    );
    await waitForVault();
    expect(outcome).toMatchObject({ deleted: 2, skipped: 0, failed: 0 });
    expect(outcome.vault).toBeUndefined();
    const storedUser = JSON.parse(mockStorageData.get("USER")!) as User;
    expect(storedUser.weightHistory.map((item) => item.id)).toEqual(["w3"]);
    const storedLocals = JSON.parse(mockStorageData.get("LOCAL_USERS")!) as User[];
    expect(storedLocals[0].weightHistory.map((item) => item.id)).toEqual(["w4"]);
  });

  it("writes a vault batch before removing weight entries", async () => {
    mockStorageData.set("USER", JSON.stringify(user("user@example.com", [
      entry("w1", "2026-03-01"),
      entry("w2", "2026-03-05"),
    ])));

    const outcome = deleteWeightLogSelection(
      { mode: "day", day: "2026-03-01" },
      { now: 1_800_000_000_000 },
    );
    await waitForVault();
    expect(outcome.failed).toBe(0);
    expect(outcome.deleted).toBe(1);
    expect(outcome.vault?.status).toBe("written");
    expect(mockStorageData.get(VAULT_STORAGE_KEY)).toContain("weightLog");
    expect((JSON.parse(mockStorageData.get("USER")!) as User).weightHistory).toHaveLength(1);
  });

  it("aborts when the vault write fails", async () => {
    mockStorageData.set("USER", JSON.stringify(user("user@example.com", [
      entry("w1", "2026-03-01"),
    ])));
    mockFailSetKeys.add(VAULT_STORAGE_KEY);

    const outcome = deleteWeightLogSelection(
      { mode: "all" },
      { now: 1_800_000_000_000 },
    );
    await waitForVault();
    expect(outcome.failed).toBe(1);
    expect(outcome.vault?.status).toBe("failed");
    expect((JSON.parse(mockStorageData.get("USER")!) as User).weightHistory).toHaveLength(1);
  });

  it("reports store write failures after staging a vault batch", async () => {
    mockStorageData.set("USER", JSON.stringify(user("user@example.com", [
      entry("w1", "2026-03-01"),
    ])));
    mockFailSetKeys.add("USER");

    const outcome = deleteWeightLogSelection(
      { mode: "all" },
      { now: 1_800_000_000_000 },
    );
    await waitForVault();
    expect(outcome.failed).toBe(1);
    expect(outcome.errors).toEqual(["write USER"]);
    expect(outcome.vault?.status).toBe("written");
  });
});
