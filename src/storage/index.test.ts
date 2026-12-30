import Storage, {
  legacyVaultStorage,
  parseStoredJSON,
} from "./index";

const mockClearVault = jest.fn();
const mockGetCachedVaultField = jest.fn();
const mockRemoveCachedVaultField = jest.fn();
const mockSetCachedVaultField = jest.fn();

jest.mock("./secureUserVault", () => ({
  clearVault: () => mockClearVault(),
  getCachedVaultField: (field: string) => mockGetCachedVaultField(field),
  removeCachedVaultField: (field: string) =>
    mockRemoveCachedVaultField(field),
  setCachedVaultField: (field: string, value: string) =>
    mockSetCachedVaultField(field, value),
}));

describe("native storage adapter", () => {
  beforeEach(() => {
    Storage.clear();
    jest.clearAllMocks();
    mockGetCachedVaultField.mockReturnValue(undefined);
  });

  it("stores non-vault values in MMKV and parses JSON safely", () => {
    Storage.setItem("LANGUAGE_CODE", JSON.stringify({ code: "ar" }));
    expect(parseStoredJSON("LANGUAGE_CODE", { code: "en" })).toEqual({
      code: "ar",
    });

    Storage.setItem("LANGUAGE_CODE", "{broken");
    expect(parseStoredJSON("LANGUAGE_CODE", { code: "en" })).toEqual({
      code: "en",
    });
    expect(Storage.getItem("LANGUAGE_CODE")).toBeUndefined();

    Storage.setItem("LANGUAGE_CODE", "en");
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBe("en");
    legacyVaultStorage.removeItem("LANGUAGE_CODE" as never);
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBeUndefined();
  });

  it("routes vault fields through the encrypted cache and clears both stores", () => {
    Storage.setItem("USER", "cached-user");
    expect(mockSetCachedVaultField).toHaveBeenCalledWith("USER", "cached-user");

    mockGetCachedVaultField.mockReturnValueOnce("cached-user");
    expect(Storage.getItem("USER")).toBe("cached-user");

    Storage.removeItem("USER");
    expect(mockRemoveCachedVaultField).toHaveBeenCalledWith("USER");

    Storage.setItem("LANGUAGE_CODE", "ar");
    Storage.clear();
    expect(mockClearVault).toHaveBeenCalled();
    expect(Storage.getItem("LANGUAGE_CODE")).toBeUndefined();
  });
});
