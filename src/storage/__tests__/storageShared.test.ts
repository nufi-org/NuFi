import {
  STORAGE_KEYS,
  isVaultField,
  parseStoredJSONWith,
  resolveRawStorageKey,
  type StorageKey,
} from "../storageShared";

describe("storageShared", () => {
  it("resolves known and dynamic keys and detects vault fields", () => {
    expect(resolveRawStorageKey("USER")).toBe(STORAGE_KEYS.USER);
    expect(resolveRawStorageKey("undoSnapshot:meal-1")).toBe(
      "undoSnapshot:meal-1",
    );
    expect(isVaultField("USER")).toBe(true);
    expect(isVaultField("TOKEN")).toBe(true);
    expect(isVaultField("CUSTOMIZATION_LAYOUTS")).toBe(false);
    expect(isVaultField("undoSnapshot:meal-1")).toBe(false);
  });

  it("parses stored JSON and removes corrupt or missing values safely", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: StorageKey) => values.get(resolveRawStorageKey(key)),
      removeItem: (key: StorageKey) => {
        values.delete(resolveRawStorageKey(key));
      },
    };

    expect(parseStoredJSONWith(storage, "USER", { fallback: true })).toEqual({
      fallback: true,
    });

    values.set("USER", JSON.stringify({ id: "u1" }));
    expect(parseStoredJSONWith(storage, "USER", null)).toEqual({ id: "u1" });

    values.set("USER", "{bad-json");
    expect(parseStoredJSONWith(storage, "USER", { fallback: true })).toEqual({
      fallback: true,
    });
    expect(values.has("USER")).toBe(false);
  });
});
