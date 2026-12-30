import Storage, {
  legacyVaultStorage,
  parseStoredJSON,
} from "./index.web";
import { STORAGE_KEYS } from "./storageShared";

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

const createFakeLocalStorage = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: jest.fn((key: string) => values.get(key) ?? null),
    setItem: jest.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: jest.fn((key: string) => {
      values.delete(key);
    }),
  };
};

type FakeLocalStorage = ReturnType<typeof createFakeLocalStorage>;

const setWindowLocalStorage = (storage: FakeLocalStorage | undefined) => {
  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
  });
};

describe("web storage adapter", () => {
  afterEach(() => {
    setWindowLocalStorage(createFakeLocalStorage());
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  beforeEach(() => {
    setWindowLocalStorage(createFakeLocalStorage());
    Storage.clear();
    jest.clearAllMocks();
    mockGetCachedVaultField.mockReturnValue(undefined);
  });

  it("keeps memory and localStorage in sync for non-vault values", () => {
    const storage = createFakeLocalStorage();
    setWindowLocalStorage(storage);

    Storage.setItem("LANGUAGE_CODE", "ar");
    expect(storage.setItem).toHaveBeenCalledWith("LANGUAGE_CODE", "ar");
    expect(Storage.getItem("LANGUAGE_CODE")).toBe("ar");
    expect(storage.getItem).not.toHaveBeenCalled();

    Storage.removeItem("LANGUAGE_CODE");
    storage.values.set("LANGUAGE_CODE", "en");
    expect(Storage.getItem("LANGUAGE_CODE")).toBe("en");
    expect(storage.getItem).toHaveBeenCalledTimes(1);
    expect(Storage.getItem("LANGUAGE_CODE")).toBe("en");
    expect(storage.getItem).toHaveBeenCalledTimes(1);

    storage.values.delete("LANGUAGE_CODE");
    Storage.removeItem("LANGUAGE_CODE");
    expect(Storage.getItem("LANGUAGE_CODE")).toBeUndefined();
  });

  it("reads legacy values from memory or localStorage and clears storage", () => {
    const storage = createFakeLocalStorage();
    setWindowLocalStorage(storage);
    Storage.setItem("LANGUAGE_CODE", "memory-value");
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBe(
      "memory-value",
    );

    Storage.removeItem("LANGUAGE_CODE");
    storage.values.set("LANGUAGE_CODE", "legacy-value");
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBe(
      "legacy-value",
    );
    legacyVaultStorage.removeItem("LANGUAGE_CODE" as never);
    expect(storage.values.has("LANGUAGE_CODE")).toBe(false);
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBeUndefined();

    Storage.setItem("LANGUAGE_CODE", JSON.stringify({ ok: true }));
    expect(parseStoredJSON("LANGUAGE_CODE", null)).toEqual({ ok: true });
    storage.removeItem.mockClear();
    Storage.clear();
    expect(mockClearVault).toHaveBeenCalled();
    expect(storage.removeItem).toHaveBeenCalledWith(STORAGE_KEYS.USER);
    expect(Storage.getItem("LANGUAGE_CODE")).toBeUndefined();
  });

  it("routes vault fields through the encrypted cache", () => {
    Storage.setItem("USER", "cached-user");
    expect(mockSetCachedVaultField).toHaveBeenCalledWith("USER", "cached-user");

    mockGetCachedVaultField.mockReturnValueOnce("cached-user");
    expect(Storage.getItem("USER")).toBe("cached-user");

    Storage.removeItem("USER");
    expect(mockRemoveCachedVaultField).toHaveBeenCalledWith("USER");
  });

  it("works in memory when localStorage is unavailable", () => {
    setWindowLocalStorage(undefined);

    Storage.setItem("LANGUAGE_CODE", "offline");
    expect(Storage.getItem("LANGUAGE_CODE")).toBe("offline");
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBe("offline");
    Storage.removeItem("LANGUAGE_CODE");
    expect(Storage.getItem("LANGUAGE_CODE")).toBeUndefined();
    expect(legacyVaultStorage.getItem("LANGUAGE_CODE" as never)).toBeUndefined();

    Storage.setItem("LANGUAGE_CODE", "clear-me");
    Storage.clear();
    expect(mockClearVault).toHaveBeenCalled();
    expect(Storage.getItem("LANGUAGE_CODE")).toBeUndefined();
  });
});
