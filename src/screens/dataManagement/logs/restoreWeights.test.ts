import type { User, WeightHistory } from "@/src/query/hooks/userStorage";
import { createRestoreState } from "./restoreState";
import { restoreWeights } from "./restoreWeights";

const mockStorageData = new Map<string, string>();
const mockFailSetKeys = new Set<string>();
const mockReadUser = jest.fn<User | undefined, []>();
const mockReadLocalUsers = jest.fn<User[], []>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error(`write ${key}`);
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => mockStorageData.delete(key),
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    setQueryData: jest.fn(),
    invalidateQueries: jest.fn(),
  },
}));

jest.mock("@/src/query/hooks/userStorage", () => ({
  readUser: (...args: []): User | undefined => mockReadUser(...args),
  readLocalUserList: (...args: []): User[] => mockReadLocalUsers(...args),
}));

const weight = (id: string, newWeight = 80): WeightHistory => ({
  id,
  createdAt: "2026-03-01T12:00:00.000Z",
  oldWeight: newWeight + 1,
  newWeight,
});

const makeUser = (email: string, history: WeightHistory[] = []): User => ({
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

describe("restoreWeights", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    mockReadUser.mockReset();
    mockReadLocalUsers.mockReset();
    mockReadLocalUsers.mockReturnValue([]);
  });

  it("returns early when the payload has no weight groups", () => {
    const state = createRestoreState();
    restoreWeights({}, state);
    restoreWeights({ weightHistories: [] }, state);
    expect(mockReadUser).not.toHaveBeenCalled();
    expect(state).toEqual({ restored: 0, skipped: 0, failed: 0, errors: [] });
  });

  it("merges additions into matching user and local stores while skipping duplicates", () => {
    const currentUser = makeUser("User@Example.com", [weight("w1")]);
    const localUser = makeUser(" user@example.com ", [weight("w2")]);
    const otherLocal = makeUser("other@example.com", []);
    mockReadUser.mockReturnValue(currentUser);
    mockReadLocalUsers.mockReturnValue([localUser, otherLocal]);

    const state = createRestoreState();
    restoreWeights(
      {
        weightHistories: [
          {
            email: "USER@example.com",
            entries: [
              weight("w1"),
              weight("w2"),
              weight("w3"),
              weight("w3"),
              { ...weight("w4"), id: 5 as unknown as string },
              null as unknown as WeightHistory,
            ],
          },
          {
            email: "missing@example.com",
            entries: [weight("w9")],
          },
          {
            email: "other@example.com",
            entries: [weight("w5")],
          },
        ],
      },
      state,
    );

    expect(state).toEqual({ restored: 2, skipped: 4, failed: 0, errors: [] });
    const storedUser = JSON.parse(mockStorageData.get("USER") ?? "{}") as User;
    expect(storedUser.weightHistory?.map((entry) => entry.id)).toEqual([
      "w1",
      "w3",
    ]);
    const storedLocal = JSON.parse(
      mockStorageData.get("LOCAL_USERS") ?? "[]",
    ) as User[];
    expect(storedLocal[0].weightHistory?.map((entry) => entry.id)).toEqual([
      "w2",
      "w3",
    ]);
    expect(storedLocal[1].weightHistory?.map((entry) => entry.id)).toEqual([
      "w5",
    ]);
  });

  it("skips additions when no target store matches and no duplicates exist", () => {
    mockReadUser.mockReturnValue(undefined);
    mockReadLocalUsers.mockReturnValue([]);
    const state = createRestoreState();
    restoreWeights(
      { weightHistories: [{ email: "ghost@example.com", entries: [weight("w1")] }] },
      state,
    );
    expect(state).toEqual({ restored: 0, skipped: 1, failed: 0, errors: [] });
  });

  it("records read failures for user and local stores", () => {
    mockReadUser.mockImplementation(() => {
      throw new Error("user corrupt");
    });
    mockReadLocalUsers.mockImplementation(() => {
      throw "not an error";
    });
    const state = createRestoreState();
    restoreWeights(
      { weightHistories: [{ email: "a@example.com", entries: [weight("w1")] }] },
      state,
    );
    expect(state.failed).toBe(2);
    expect(state.errors).toEqual(["user corrupt", "local_users_read_failed"]);
  });

  it("records write failures for user and local stores", () => {
    mockReadUser.mockReturnValue(makeUser("a@example.com"));
    mockReadLocalUsers.mockReturnValue([makeUser("a@example.com")]);
    mockFailSetKeys.add("USER");
    mockFailSetKeys.add("LOCAL_USERS");
    const state = createRestoreState();
    restoreWeights(
      { weightHistories: [{ email: "a@example.com", entries: [weight("w1")] }] },
      state,
    );
    expect(state.restored).toBe(1);
    expect(state.failed).toBe(2);
    expect(state.errors).toEqual(["write USER", "write LOCAL_USERS"]);
  });

  it("handles a missing email on a weight group", () => {
    mockReadUser.mockReturnValue(makeUser(""));
    mockReadLocalUsers.mockReturnValue([]);
    const state = createRestoreState();
    restoreWeights(
      {
        weightHistories: [
          { email: null, entries: [weight("w1")] },
          { email: null, entries: [weight("w2")] },
        ],
      },
      state,
    );
    expect(state.restored).toBe(2);
  });

  it("handles group empty entries and duplicate local emails", () => {
    mockReadUser.mockReturnValue(undefined);
    mockReadLocalUsers.mockReturnValue([
      makeUser("dup@example.com", [weight("w1")]),
      makeUser("DUP@example.com", [weight("w1")]),
    ]);
    const state = createRestoreState();
    restoreWeights(
      {
        weightHistories: [
          { email: "dup@example.com", entries: [] },
          { email: "dup@example.com", entries: [weight("w1"), weight("w2")] },
        ],
      },
      state,
    );
    expect(state).toEqual({ restored: 1, skipped: 1, failed: 0, errors: [] });
    const storedLocal = JSON.parse(
      mockStorageData.get("LOCAL_USERS") ?? "[]",
    ) as User[];
    expect(storedLocal[0].weightHistory?.map((entry) => entry.id)).toEqual([
      "w1",
      "w2",
    ]);
    expect(storedLocal[1].weightHistory?.map((entry) => entry.id)).toEqual([
      "w1",
    ]);
  });
});
