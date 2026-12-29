import * as vault from "./secureUserVault";

const mockVaultValues = new Map<string, string>();
const mockSecureValues = new Map<string, string>();
let mockFailVaultWrites = false;

jest.mock("react-native-mmkv", () => ({
  createMMKV: jest.fn(() => ({
    getString: (key: string) => mockVaultValues.get(key),
    getAllKeys: () => Array.from(mockVaultValues.keys()),
    set: (key: string, value: string) => {
      if (!mockFailVaultWrites) mockVaultValues.set(key, value);
    },
    remove: (key: string) => mockVaultValues.delete(key),
  })),
}));

jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "when-unlocked-this-device-only",
  getItemAsync: async (key: string) => mockSecureValues.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockSecureValues.set(key, value);
  },
}));

jest.mock("expo-crypto", () => ({
  getRandomBytesAsync: async (length: number) =>
    new Uint8Array(length).fill(42),
}));

async function seedLegacyVault() {
  const failedLegacyRemove = jest.fn();
  mockFailVaultWrites = true;
  await expect(
    vault.initializeSecureUserVault({
      getItem: () => "74.5",
      removeItem: failedLegacyRemove,
    }),
  ).rejects.toThrow("SECURE_VAULT_INITIALIZATION_FAILED");
  expect(failedLegacyRemove).not.toHaveBeenCalled();

  mockFailVaultWrites = false;
  const legacy = new Map([
    ["USER_WEIGHT", "74.5"],
    ["USER_AGE", "31"],
  ]);
  const removed: string[] = [];
  await vault.initializeSecureUserVault({
    getItem: (field) => legacy.get(field),
    removeItem: (field) => {
      removed.push(field);
      legacy.delete(field);
    },
  });
  return { legacy, removed };
}

async function assertMigratedVault(legacy: Map<string, string>, removed: string[]) {
  expect(await vault.readVaultFields(["USER_WEIGHT", "USER_AGE"])).toEqual({
    USER_WEIGHT: "74.5",
    USER_AGE: "31",
  });
  expect(removed.sort()).toEqual(["USER_AGE", "USER_WEIGHT"]);
  expect(legacy.size).toBe(0);
  expect(mockSecureValues.get("nufi.secure-user-vault.key.v1")).toHaveLength(32);
  await vault.initializeSecureUserVault({
    getItem: () => undefined,
    removeItem: jest.fn(),
  });
  expect(removed).toHaveLength(2);
}

async function assertAnalysisPayloadSafety() {
  await vault.initializeSecureUserVault();
  await vault.writeVaultFields({
    USER_AGE: "31",
    USER_GENDER: "female",
    USER_WEIGHT: "74.5",
    USER_HEIGHT: "168",
    USER_BODY_FAT: "27",
  });
  await expect(vault.prepareAnalysisPayload(["USER_AGE", "USER_WEIGHT"])).resolves.toEqual({
    age: 31,
    weightKg: 74.5,
  });
  const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true } as Response);
  const payload = {
    age: 31,
    weightKg: 74.5,
    token: "must-not-be-sent",
  } as import("./secureUserVault.types").AnalysisPayload;
  await vault.sendAnalysisPayload("https://analysis.example.test/summary", payload);
  expect(fetchSpy.mock.calls[0][1]).toMatchObject({
    method: "POST",
    redirect: "error",
    body: JSON.stringify({ age: 31, weightKg: 74.5 }),
  });
  expect(payload).toEqual({});
  fetchSpy.mockRestore();

  const rejectedPayload = { age: 31 };
  await expect(
    vault.sendAnalysisPayload("http://example.test/analysis", rejectedPayload),
  ).rejects.toThrow("ANALYSIS_ENDPOINT_MUST_USE_HTTPS");
  expect(rejectedPayload).toEqual({});
}

describe("secure user vault", () => {
  beforeEach(() => {
    mockVaultValues.clear();
    mockFailVaultWrites = false;
  });

  it("preserves encrypted values when the system key no longer matches", async () => {
    mockSecureValues.set(
      "nufi.secure-user-vault.key.v1",
      "k".repeat(32),
    );
    mockVaultValues.set("__nufi_vault_integrity_v1", "unexpected-marker");
    mockVaultValues.set("USER_WEIGHT", "encrypted-weight");

    await expect(
      vault.initializeSecureUserVault({
        getItem: jest.fn(),
        removeItem: jest.fn(),
      }),
    ).rejects.toThrow("SECURE_VAULT_INITIALIZATION_FAILED");
    expect(mockVaultValues.get("USER_WEIGHT")).toBe("encrypted-weight");
  });

  it("migrates once, preserves failed migrations, and limits analysis fields", async () => {
    const { legacy, removed } = await seedLegacyVault();
    await assertMigratedVault(legacy, removed);
    await assertAnalysisPayloadSafety();
  });
});
