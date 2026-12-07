import { readLocalUsers } from "@/src/utils/services";
import Storage from "@/src/storage";
import type { User } from "./useMe";
import { loginLocally } from "./useLogin";

jest.mock("@/src/utils/services", () => ({
  readLocalUsers: jest.fn(),
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    setItem: jest.fn(),
  },
}));

const profile: User = {
  email: "alice@example.com",
  height: 170,
  weight: 70,
  gender: "female",
  age: 30,
  firstName: "Alice",
  lastName: "Example",
  nutritionalNeed: { calories: 0, carbs: 0, protein: 0, fat: 0 },
  weightHistory: [],
};

describe("local profile selection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("opens a matching profile by email without requesting a password", async () => {
    jest.mocked(readLocalUsers).mockReturnValue([profile]);

    await expect(loginLocally({ email: " ALICE@example.com " })).resolves.toMatchObject({
      status: true,
      user: profile,
    });

    expect(Storage.setItem).toHaveBeenCalledWith(
      "USER",
      JSON.stringify(profile),
    );
    expect(Storage.setItem).toHaveBeenCalledWith(
      "TOKEN",
      expect.stringMatching(/^local-/),
    );
  });

  it("does not open a profile when the email is not registered", async () => {
    jest.mocked(readLocalUsers).mockReturnValue([profile]);

    await expect(
      loginLocally({ email: "unknown@example.com" }),
    ).rejects.toThrow("No local profile exists");
    expect(Storage.setItem).not.toHaveBeenCalled();
  });
});
