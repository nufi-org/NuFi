import { getLocalLogCounts } from "./counts";

const mockData = new Map<string, string>();
const mockReadUser = jest.fn();
const mockReadLocalUsers = jest.fn();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockData.get(key) ?? null,
  },
}));

jest.mock("@/src/query/hooks/userStorage", () => ({
  readUser: () => mockReadUser(),
  readLocalUserList: () => mockReadLocalUsers(),
}));

const weight = (id: string) => ({
  id,
  createdAt: "2026-03-01T12:00:00.000Z",
  oldWeight: 81,
  newWeight: 80,
});

describe("dataManagement log counts", () => {
  beforeEach(() => {
    mockData.clear();
    jest.clearAllMocks();
  });

  it("counts meals, history, and unique weight ids across users", () => {
    mockData.set("MEALS", JSON.stringify([{ id: "m1" }, { id: "m2" }]));
    mockData.set("FOOD_LOG_HISTORY", JSON.stringify([{ foodId: "f1" }]));
    mockReadUser.mockReturnValue({
      email: "User@Example.com",
      weightHistory: [weight("w1"), weight("w2")],
    });
    mockReadLocalUsers.mockReturnValue([
      {
        email: " user@example.com ",
        weightHistory: [weight("w2"), weight("w3")],
      },
      { email: "other@example.com", weightHistory: [weight("w4")] },
    ]);

    expect(getLocalLogCounts()).toEqual({
      meals: 2,
      history: 1,
      weights: 4,
    });
  });

  it("degrades to empty user data when user reads throw", () => {
    mockData.set("MEALS", "invalid");
    mockReadUser.mockImplementation(() => {
      throw new Error("user read failed");
    });
    mockReadLocalUsers.mockReturnValue([{ email: "user@example.com" }]);

    expect(getLocalLogCounts()).toEqual({
      meals: 0,
      history: 0,
      weights: 0,
    });
  });
});
