import type * as VaultModule from "./secureUserVault";

const mockVaultValues = new Map<string, string>();
const mockVaultKeys = new Set<string>();
const mockUnreadableKeys = new Set<string>();
const mockSecureValues = new Map<string, string>();
const mockSecureStore = {
  getItemAsync: jest.fn(async (key: string) =>
    mockSecureValues.get(key) ?? null,
  ),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureValues.set(key, value);
  }),
};
const mockVaultFlags = {
  failWrite: false,
  failRemove: false,
};
let mockFailRandom = false;
let mockFailSecureGet = false;
let mockFailSecureSet = false;

const mockCreateMMKV = jest.fn(() => ({
  getString: (key: string) =>
    mockUnreadableKeys.has(key) ? undefined : mockVaultValues.get(key),
  getAllKeys: () =>
    Array.from(new Set([...mockVaultValues.keys(), ...mockVaultKeys])),
  set: (key: string, value: string) => {
    if (!mockVaultFlags.failWrite) {
      mockVaultValues.set(key, value);
      mockVaultKeys.add(key);
    }
  },
  remove: (key: string) => {
    if (mockVaultFlags.failRemove) throw new Error("remove failed");
    mockVaultValues.delete(key);
    mockVaultKeys.delete(key);
  },
}));

jest.mock("react-native-mmkv", () => ({
  createMMKV: () => mockCreateMMKV(),
}));

jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "when-unlocked-this-device-only",
  getItemAsync: (key: string) => {
    if (mockFailSecureGet) throw new Error("secure get failed");
    return mockSecureStore.getItemAsync(key);
  },
  setItemAsync: (key: string, value: string) => {
    if (mockFailSecureSet) throw new Error("secure set failed");
    return mockSecureStore.setItemAsync(key, value);
  },
}));

jest.mock("expo-crypto", () => ({
  getRandomBytesAsync: async (length: number) => {
    if (mockFailRandom) throw new Error("random failed");
    return new Uint8Array(length).fill(42);
  },
}));

const loadFreshVault = async (): Promise<typeof VaultModule> => {
  let mod!: typeof VaultModule;
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof VaultModule>("./secureUserVault");
  });
  return mod;
};

const waitFor = async (predicate: () => boolean) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("Timed out waiting for vault queue");
};

describe("secure user vault behavior and failure handling", () => {
  beforeEach(() => {
    mockVaultValues.clear();
    mockVaultKeys.clear();
    mockUnreadableKeys.clear();
    mockSecureValues.clear();
    mockVaultFlags.failWrite = false;
    mockVaultFlags.failRemove = false;
    mockFailRandom = false;
    mockFailSecureGet = false;
    mockFailSecureSet = false;
    mockCreateMMKV.mockClear();
    mockSecureStore.getItemAsync.mockClear();
    mockSecureStore.setItemAsync.mockClear();
  });

  it("rejects vault reads before initialization while allowing cache-only operations", async () => {
    const vault = await loadFreshVault();
    await expect(vault.readVaultFields()).rejects.toThrow(
      "SECURE_VAULT_NOT_INITIALIZED",
    );
    await expect(vault.writeVaultFields({ USER_WEIGHT: "70" })).rejects.toThrow(
      "SECURE_VAULT_NOT_INITIALIZED",
    );
    await expect(vault.removeVaultField("USER_WEIGHT")).rejects.toThrow(
      "SECURE_VAULT_NOT_INITIALIZED",
    );

    vault.setCachedVaultField("USER_WEIGHT", "70");
    expect(vault.getCachedVaultField("USER_WEIGHT")).toBe("70");
    vault.removeCachedVaultField("USER_WEIGHT");
    expect(vault.getCachedVaultField("USER_WEIGHT")).toBeUndefined();
    vault.setCachedVaultField("USER_AGE", "30");
    await vault.clearVault();
    expect(vault.getCachedVaultField("USER_AGE")).toBeUndefined();
    expect(mockCreateMMKV).not.toHaveBeenCalled();
  });

  it("retries key bootstrap after SecureStore or crypto failures and reuses successful initialization", async () => {
    const vault = await loadFreshVault();
    mockFailSecureGet = true;
    await expect(vault.initializeSecureUserVault()).rejects.toThrow(
      "SECURE_VAULT_INITIALIZATION_FAILED",
    );
    expect(mockCreateMMKV).not.toHaveBeenCalled();

    mockFailSecureGet = false;
    mockFailSecureSet = true;
    await expect(vault.initializeSecureUserVault()).rejects.toThrow(
      "SECURE_VAULT_INITIALIZATION_FAILED",
    );
    expect(mockCreateMMKV).not.toHaveBeenCalled();

    mockFailSecureSet = false;
    mockFailRandom = true;
    await expect(vault.initializeSecureUserVault()).rejects.toThrow(
      "SECURE_VAULT_INITIALIZATION_FAILED",
    );
    mockFailRandom = false;

    await vault.initializeSecureUserVault();
    expect(mockCreateMMKV).toHaveBeenCalledTimes(1);
    expect(mockSecureValues.get("nufi.secure-user-vault.key.v1")).toHaveLength(
      32,
    );
    await vault.initializeSecureUserVault();
    await vault.initializeSecureUserVault();
    expect(mockCreateMMKV).toHaveBeenCalledTimes(1);
  });

  it("rejects integrity mismatches and unreadable vault fields during bootstrap", async () => {
    const mismatch = await loadFreshVault();
    mockVaultKeys.add("USER_WEIGHT");
    mockUnreadableKeys.add("USER_WEIGHT");
    await expect(mismatch.initializeSecureUserVault()).rejects.toThrow(
      "SECURE_VAULT_INITIALIZATION_FAILED",
    );

    mockVaultKeys.clear();
    mockUnreadableKeys.clear();
    mockVaultValues.set("USER_WEIGHT", "existing-encrypted");
    const readable = await loadFreshVault();
    await readable.initializeSecureUserVault();
    expect(await readable.readVaultFields(["USER_WEIGHT"])).toEqual({
      USER_WEIGHT: "existing-encrypted",
    });
    expect(mockVaultValues.get("__nufi_vault_integrity_v1")).toBe(
      "nufi-secure-vault:aes-256:v1",
    );
  });

  it("writes, reads, removes, and clears encrypted fields with cache synchronization", async () => {
    const vault = await loadFreshVault();
    await vault.initializeSecureUserVault();
    await vault.writeVaultFields({ USER_WEIGHT: "80", USER_AGE: "30" });
    expect(vault.getCachedVaultField("USER_WEIGHT")).toBe("80");
    expect(await vault.readVaultFields()).toEqual({
      USER_WEIGHT: "80",
      USER_AGE: "30",
    });
    expect(await vault.readVaultFields(["USER_HEIGHT"])).toEqual({});

    await vault.removeVaultField("USER_AGE");
    expect(vault.getCachedVaultField("USER_AGE")).toBeUndefined();
    expect(await vault.readVaultFields(["USER_AGE"])).toEqual({});

    mockVaultFlags.failWrite = true;
    await expect(
      vault.writeVaultFields({ USER_WEIGHT: "81" }),
    ).rejects.toThrow("SECURE_VAULT_WRITE_FAILED");
    expect(vault.getCachedVaultField("USER_WEIGHT")).toBe("80");
    mockVaultFlags.failWrite = false;

    mockVaultFlags.failRemove = true;
    await expect(vault.removeVaultField("USER_WEIGHT")).rejects.toThrow(
      "remove failed",
    );
    mockVaultFlags.failRemove = false;

    await vault.clearVault();
    expect(vault.getCachedVaultField("USER_WEIGHT")).toBeUndefined();
    expect(mockVaultValues.size).toBe(0);
    expect(await vault.readVaultFields()).toEqual({});
  });

  it("queues cached writes/removals and records/logs failures until a later success", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const vault = await loadFreshVault();
    try {
      await vault.initializeSecureUserVault();
      mockVaultFlags.failWrite = true;
      vault.setCachedVaultField("USER_WEIGHT", "90");
      await waitFor(
        () => vault.getSecureVaultError() === "SECURE_VAULT_WRITE_FAILED",
      );
      expect(errorSpy).toHaveBeenCalledWith("Secure user vault write failed.");
      expect(vault.getCachedVaultField("USER_WEIGHT")).toBe("90");

      mockVaultFlags.failWrite = false;
      await vault.writeVaultFields({ USER_WEIGHT: "91" });
      expect(vault.getSecureVaultError()).toBeUndefined();

      vault.setCachedVaultField("USER_AGE", "30");
      await waitFor(() => mockVaultValues.get("USER_AGE") === "30");
      mockVaultFlags.failRemove = true;
      vault.removeCachedVaultField("USER_AGE");
      await waitFor(
        () => vault.getSecureVaultError() === "SECURE_VAULT_WRITE_FAILED",
      );
      expect(errorSpy).toHaveBeenCalledWith(
        "Secure user vault deletion failed.",
      );
      expect(vault.getCachedVaultField("USER_AGE")).toBeUndefined();

      mockVaultFlags.failRemove = false;
      vault.setCachedVaultField("USER_AGE", "31");
      await waitFor(() => mockVaultValues.get("USER_AGE") === "31");
      vault.removeCachedVaultField("USER_AGE");
      await waitFor(() => !mockVaultValues.has("USER_AGE"));
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("extracts and sanitizes only valid numeric and string analysis fields", async () => {
    const vault = await loadFreshVault();
    await vault.initializeSecureUserVault();
    await vault.writeVaultFields({
      USER_AGE: "not-a-number",
      USER_HEIGHT: "0",
      USER_WEIGHT: "-5",
      USER_GENDER: "female",
      USER_TARGET_GOAL: "maintain",
    });
    expect(
      await vault.prepareAnalysisPayload([
        "USER_AGE",
        "USER_HEIGHT",
        "USER_WEIGHT",
        "USER_GENDER",
        "USER_TARGET_GOAL",
      ]),
    ).toEqual({ gender: "female", goal: "maintain" });

    await vault.writeVaultFields({
      USER_AGE: "35",
      USER_HEIGHT: "170",
      USER_WEIGHT: "72.5",
    });
    expect(
      await vault.prepareAnalysisPayload([
        "USER_AGE",
        "USER_HEIGHT",
        "USER_WEIGHT",
      ]),
    ).toEqual({ age: 35, heightCm: 170, weightKg: 72.5 });
    expect(
      await vault.prepareAnalysisPayload(["USER_GENDER", "USER_TARGET_GOAL"]),
    ).toEqual({ gender: "female", goal: "maintain" });
  });

  it("rejects invalid endpoints, strips non-analysis fields, and wraps fetch failures", async () => {
    const vault = await loadFreshVault();
    await vault.initializeSecureUserVault();

    const malformedPayload = { age: 31 };
    await expect(
      vault.sendAnalysisPayload("not a url", malformedPayload),
    ).rejects.toThrow("ANALYSIS_ENDPOINT_MUST_USE_HTTPS");
    expect(malformedPayload).toEqual({});

    const fetchSpy = jest.spyOn(globalThis, "fetch");
    try {
      fetchSpy.mockResolvedValueOnce({ ok: true } as Response);
      const unsafePayload = {
        age: Number.NaN,
        gender: 7,
        heightCm: Number.POSITIVE_INFINITY,
        weightKg: "72",
        goal: null,
        extra: "drop-me",
      } as unknown as import("./secureUserVault.types").AnalysisPayload;
      await vault.sendAnalysisPayload(
        "https://analysis.example.test/weights",
        unsafePayload,
      );
      expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({
        method: "POST",
        redirect: "error",
        body: JSON.stringify({}),
      });
      expect(unsafePayload).toEqual({});

      fetchSpy.mockRejectedValueOnce(new Error("network offline"));
      const failedPayload = {
        age: 31,
        extra: "drop-me",
      } as unknown as import("./secureUserVault.types").AnalysisPayload;
      await expect(
        vault.sendAnalysisPayload(
          "https://analysis.example.test/fail",
          failedPayload,
        ),
      ).rejects.toThrow("ANALYSIS_REQUEST_FAILED");
      expect(failedPayload).toEqual({});
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
