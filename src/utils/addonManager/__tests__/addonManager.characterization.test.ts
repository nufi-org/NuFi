import { Platform } from "react-native";
import {
  ADDON_CATALOG_URL,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  addStandaloneAddonToScreen,
  auditInstalledAddons,
  downloadAddon,
  fetchAddonDefinitionWithMetadata,
  getAddonFileUrl,
  getAddonScreenPlacements,
  getCachedAddonCatalog,
  getCachedAddonDefinition,
  getInstalledAddons,
  getInstalledEmbeddedData,
  getInstalledStandaloneWidgets,
  getInstalledStandaloneWidgetsForScreen,
  loadAddonCatalog,
  loadLiveAddonCatalog,
  migrateStandaloneAddonPlacementInstanceId,
  normalizeScreenPlacements,
  parseAddonCatalog,
  removeAddon,
  removeStandaloneAddonFromScreen,
  setAddonStorageItemIfChanged,
  updateStandaloneAddonPlacement,
  withAddonStateLock,
} from "../../addonManager";
import { syncAddonTranslations } from "../../../i18n/addonTranslations";

jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///documents/",
  getInfoAsync: jest.fn().mockResolvedValue({ exists: true }),
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  createDownloadResumable: jest.fn(),
  readAsStringAsync: jest.fn(),
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock("../../../i18n/addonTranslations", () => ({
  syncAddonTranslations: jest.fn(),
}));

const fileSystem = jest.requireMock("expo-file-system/legacy") as {
  getInfoAsync: jest.Mock;
  makeDirectoryAsync: jest.Mock;
  createDownloadResumable: jest.Mock;
  readAsStringAsync: jest.Mock;
  writeAsStringAsync: jest.Mock;
  deleteAsync: jest.Mock;
};

const asyncStorage = jest.requireMock(
  "@react-native-async-storage/async-storage",
) as {
  default: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
  };
};

const mockSyncTranslations = syncAddonTranslations as jest.Mock;
const persisted: Record<string, string> = {};

const makeAddon = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  id: "weather.current",
  version: "1.0.0",
  type: "widget",
  requiresNetwork: false,
  defaultScreen: "home",
  targetScreens: ["home", "foods"],
  translations: {
    en: { title: "Weather", description: "Current weather." },
  },
  config: {},
  ...overrides,
});

const resetStorageMocks = () => {
  Object.keys(persisted).forEach((key) => delete persisted[key]);
  asyncStorage.default.getItem.mockImplementation((key: string) =>
    Promise.resolve(persisted[key] ?? null),
  );
  asyncStorage.default.setItem.mockImplementation(
    (key: string, value: string) => {
      persisted[key] = value;
      return Promise.resolve();
    },
  );
  asyncStorage.default.removeItem.mockImplementation((key: string) => {
    delete persisted[key];
    return Promise.resolve();
  });
};

describe("addonManager characterization tests", () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    resetStorageMocks();
    Object.defineProperty(Platform, "OS", { value: originalOs, configurable: true });
    fileSystem.getInfoAsync.mockResolvedValue({ exists: true });
  });

  afterEach(async () => {
    Object.defineProperty(Platform, "OS", { value: originalOs, configurable: true });
    await auditInstalledAddons();
    jest.restoreAllMocks();
  });

  describe("catalog, definition cache, and network behavior", () => {
    it("throws LIVE_STORE_UNAVAILABLE when live catalog fails without cache", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockRejectedValueOnce(new TypeError("network down"));

      await expect(loadLiveAddonCatalog()).rejects.toThrow(
        "LIVE_STORE_UNAVAILABLE",
      );
    });

    it("throws first validation error when all catalog entries are invalid", () => {
      jest.spyOn(console, "warn").mockImplementation(() => undefined);

      expect(() =>
        parseAddonCatalog({
          addons: [
            { id: "bad", file: "addons/bad.json" },
            { id: "weather.current", file: "https://evil.example/a.json" },
          ],
        }),
      ).toThrow("INVALID_ADDONS_CATALOG");
    });

    it("skips duplicate catalog IDs and keeps the first valid entry", () => {
      jest.spyOn(console, "warn").mockImplementation(() => undefined);

      const entries = parseAddonCatalog({
        addons: [
          { id: "weather.current", file: "addons/weather.current.json", version: "1.0.0" },
          { id: "weather.current", file: "addons/weather.v2.json", version: "2.0.0" },
        ],
      });

      expect(entries).toHaveLength(1);
      expect(entries[0].version).toBe("1.0.0");
    });

    it("recovers from corrupt catalog cache and clears corrupt definition cache", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => undefined);
      persisted["@addon_catalog_cache"] = "{bad json";
      persisted["@addon_definition_cache:weather.current"] = "{bad json";

      await expect(getCachedAddonCatalog()).resolves.toBeUndefined();
      await expect(
        getCachedAddonDefinition("weather.current"),
      ).resolves.toBeUndefined();
      expect(asyncStorage.default.removeItem).toHaveBeenCalledWith(
        "@addon_definition_cache:weather.current",
      );
    });

    it("measures UTF-8 byte length via response.text() when fetching definitions", async () => {
      const payload = JSON.stringify(makeAddon({ version: "3.1.0" }));
      jest.spyOn(globalThis, "fetch").mockResolvedValueOnce({
        ok: true,
        text: async () => payload,
      } as Response);

      const result = await fetchAddonDefinitionWithMetadata({
        id: "weather.current",
        file: "addons/weather.current.json",
        requiresNetwork: false,
      });

      expect(result.addon.version).toBe("3.1.0");
      expect(result.sizeBytes).toBeGreaterThan(0);
      expect(persisted["@addon_definition_cache:weather.current"]).toBeDefined();
    });

    it("returns cached catalog when live request returns non-OK HTTP status", async () => {
      persisted["@addon_catalog_cache"] = JSON.stringify({
        cachedAt: 1700000000000,
        catalog: {
          addons: [{ id: "weather.current", file: "addons/weather.current.json" }],
        },
      });
      jest.spyOn(globalThis, "fetch").mockResolvedValueOnce({
        ok: false,
      } as Response);

      const loaded = await loadAddonCatalog({ allowBundledFallback: false });
      expect(loaded.source).toBe("cache");
      expect(loaded.cachedAt).toBe(1700000000000);
      expect(loaded.entries).toHaveLength(1);
    });

    it("rejects traversal paths outside addons directory", () => {
      expect(() => getAddonFileUrl("addons/../secret.json")).toThrow(
        "INVALID_ADDON_FILE_PATH",
      );
      expect(ADDON_CATALOG_URL).toContain("catalog.json");
    });
  });

  describe("state locking, partial downloads, and temp-file cleanup", () => {
    it("serializes async operations through withAddonStateLock even after failure", async () => {
      const order: string[] = [];
      let releaseFirst!: () => void;
      const firstGate = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });

      const first = withAddonStateLock(async () => {
        order.push("first-start");
        await firstGate;
        order.push("first-fail");
        throw new Error("boom");
      });

      const second = withAddonStateLock(async () => {
        order.push("second-run");
        return "ok";
      });

      await Promise.resolve();
      expect(order).toEqual(["first-start"]);
      releaseFirst();

      await expect(first).rejects.toThrow("boom");
      await expect(second).resolves.toBe("ok");
      expect(order).toEqual(["first-start", "first-fail", "second-run"]);
    });

    it("cleans up the temporary file when download returns non-2xx status", async () => {
      fileSystem.createDownloadResumable.mockImplementation(
        (_url: string, tempUri: string) => ({
          downloadAsync: async () => ({ uri: tempUri, status: 500 }),
        }),
      );

      await expect(
        downloadAddon(
          "weather.current",
          "addons/weather.current.json",
          jest.fn(),
          false,
        ),
      ).rejects.toThrow("DOWNLOAD_FAILED");

      expect(fileSystem.deleteAsync).toHaveBeenCalledWith(
        expect.stringMatching(/file:\/\/\/documents\/addons\/weather\.current\.\d+\.download$/),
        { idempotent: true },
      );
      expect(fileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    });

    it("maps a failed download to ADDON_NETWORK_UNAVAILABLE when connectivity drops", async () => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce({ ok: true } as Response)
        .mockResolvedValueOnce({ ok: false } as Response);
      fileSystem.createDownloadResumable.mockImplementation(
        (_url: string, tempUri: string) => ({
          downloadAsync: async () => {
            throw new Error("socket reset");
          },
        }),
      );

      await expect(
        downloadAddon(
          "weather.current",
          "addons/weather.current.json",
          jest.fn(),
          true,
        ),
      ).rejects.toThrow("ADDON_NETWORK_UNAVAILABLE");

      expect(fileSystem.deleteAsync).toHaveBeenCalled();
    });

    it("cleans temporary file on invalid JSON payload without persisting state", async () => {
      fileSystem.createDownloadResumable.mockImplementation(
        (_url: string, tempUri: string) => ({
          downloadAsync: async () => ({ uri: tempUri, status: 200 }),
        }),
      );
      fileSystem.readAsStringAsync.mockResolvedValueOnce("{corrupt");

      await expect(
        downloadAddon(
          "weather.current",
          "addons/weather.current.json",
          jest.fn(),
        ),
      ).rejects.toThrow("INVALID_ADDON_DEFINITION");

      expect(fileSystem.deleteAsync).toHaveBeenCalled();
      expect(fileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    });

    it("downloads and persists addons on web platform with progress reporting", async () => {
      Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
      const prevWindow = (globalThis as { window?: unknown }).window;
      (globalThis as { window?: unknown }).window = {};
      try {
        const progressValues: number[] = [];
        const definition = makeAddon();
        jest.spyOn(globalThis, "fetch").mockResolvedValueOnce({
          ok: true,
          json: async () => definition,
        } as Response);

        const installed = await downloadAddon(
          "weather.current",
          "addons/weather.current.json",
          (p) => progressValues.push(p),
        );

        expect(installed.id).toBe("weather.current");
        expect(progressValues).toEqual([15, 60, 85, 100]);
        expect(persisted["@web_addon_data:weather.current"]).toBeDefined();
      } finally {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    });
  });

  describe("staged inspection, audit, fast-index reads, and translation sync", () => {
    it("removes entries with invalid localUri metadata without reading file content", async () => {
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///outside/weather.current.json",
          addon: makeAddon(),
        },
      });

      await expect(auditInstalledAddons()).resolves.toEqual({});
      expect(fileSystem.readAsStringAsync).not.toHaveBeenCalled();
      expect(mockSyncTranslations).toHaveBeenCalledWith({});
    });

    it("drops entry when native file does not exist and syncs translations", async () => {
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: makeAddon(),
        },
      });
      fileSystem.getInfoAsync.mockResolvedValueOnce({ exists: false });

      await expect(auditInstalledAddons()).resolves.toEqual({});
      expect(fileSystem.readAsStringAsync).not.toHaveBeenCalled();
      expect(mockSyncTranslations).toHaveBeenCalledWith({});
    });

    it("skips translation sync during audit when addon translations are unchanged", async () => {
      const definition = makeAddon();
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: definition,
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      const result = await auditInstalledAddons();
      expect(result["weather.current"]?.addon?.id).toBe("weather.current");
      expect(mockSyncTranslations).not.toHaveBeenCalled();
    });

    it("handles translation sync exceptions without failing addon audit", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => undefined);
      mockSyncTranslations.mockImplementationOnce(() => {
        throw new Error("sync crash");
      });
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(makeAddon()));

      const result = await auditInstalledAddons();
      expect(result["weather.current"]?.installed).toBe(true);
    });

    it("clears invalid non-object installed_addons payload and syncs empty map", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => undefined);
      persisted["@installed_addons"] = JSON.stringify(["not", "an", "object"]);

      await expect(auditInstalledAddons()).resolves.toEqual({});
      expect(mockSyncTranslations).toHaveBeenCalledWith({});
    });

    it("rebuilds embedded data cache when fast embedded entry is corrupt", async () => {
      const definition = makeAddon({
        id: "nutrition.keto",
        type: "data_pack",
        domain: "nutrition",
        deliveryTarget: "embedded_data",
      });
      persisted["@installed_addons"] = JSON.stringify({
        "nutrition.keto": {
          installed: true,
          localUri: "file:///documents/addons/nutrition.keto.json",
          addon: definition,
        },
      });
      persisted["@installed_embedded_data"] = JSON.stringify({
        nutrition: { "nutrition.keto": { broken: true } },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      const data = await getInstalledEmbeddedData("nutrition");
      expect(data["nutrition.keto"].id).toBe("nutrition.keto");
    });

    it("returns cached fast installed addons without waiting for disk read", async () => {
      const definition = makeAddon();
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: definition,
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      const fast = await getInstalledAddons();
      expect(fast["weather.current"]?.installed).toBe(true);
    });
  });

  describe("placements, legacy migrations, archive round-trips, and storage parity", () => {
    it("updates order, size, and position, and no-ops when target instance does not exist", async () => {
      const definition = makeAddon();
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: definition,
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      await addStandaloneAddonToScreen("weather.current", "home", {
        instanceId: "inst-1",
        order: 0,
        size: "compact",
      });
      asyncStorage.default.setItem.mockClear();

      await updateStandaloneAddonPlacement("weather.current", "home", "missing", {
        order: 5,
      });
      expect(asyncStorage.default.setItem).not.toHaveBeenCalled();

      await updateStandaloneAddonPlacement("weather.current", "home", "inst-1", {
        order: 3,
        size: "full",
        position: { x: 2, y: 4 },
      });

      const [widget] = await getInstalledStandaloneWidgetsForScreen("home");
      expect(getAddonScreenPlacements(widget, "home")).toMatchObject([
        { instanceId: "inst-1", order: 3, size: "full", position: { x: 2, y: 4 } },
      ]);
    });

    it("returns added=false without duplicating when adding an existing instanceId", async () => {
      const definition = makeAddon();
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: definition,
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      const first = await addStandaloneAddonToScreen("weather.current", "home", {
        instanceId: "fixed-id",
      });
      const second = await addStandaloneAddonToScreen("weather.current", "home", {
        instanceId: "fixed-id",
      });

      expect(first.added).toBe(true);
      expect(second).toMatchObject({
        screenId: "home",
        instanceId: "fixed-id",
        added: false,
        isDuplicate: true,
        warningKey: "customization.duplicateAddonWarning",
      });
    });

    it("migrates a legacy placement instanceId safely and avoids overwriting existing target id", async () => {
      const definition = makeAddon();
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: definition,
        },
      });
      persisted[INSTALLED_STANDALONE_WIDGETS_KEY] = JSON.stringify({
        "weather.current": {
          id: "weather.current",
          version: "1.0.0",
          type: "widget",
          requiresNetwork: false,
          defaultScreen: "home",
          targetScreens: ["home"],
          config: {},
          screenPlacements: {
            home: [
              { instanceId: "legacy-1", screenId: "home", order: 0, position: { x: 0, y: 0 }, addedAt: 10 },
            ],
          },
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      await migrateStandaloneAddonPlacementInstanceId(
        "weather.current",
        "home",
        "legacy-1",
        "modern-1",
      );

      const widgets = await getInstalledStandaloneWidgets();
      expect(getAddonScreenPlacements(widgets["weather.current"], "home")[0].instanceId).toBe(
        "modern-1",
      );
    });

    it("normalizes legacy object placements and ignores invalid screen keys", () => {
      const normalized = normalizeScreenPlacements(
        {
          nutrition: { order: 2, x: 1, y: 4, size: { width: 200, height: 120 } },
          "invalid screen!": { order: 0 },
        },
        "weather.current",
      );

      expect(normalized.foods).toEqual([
        {
          instanceId: "weather.current:foods:nutrition:0",
          screenId: "foods",
          order: 2,
          position: { x: 1, y: 4 },
          size: { width: 200, height: 120 },
          addedAt: 0,
        },
      ]);
      expect(Object.keys(normalized)).toEqual(["foods"]);
    });

    it("archives object-dimension placements, skips invalid archived entries, and caps archive at 50", async () => {
      const definition = makeAddon();
      const oversizedArchive: Record<string, { t: number; p: unknown[] }> = {};
      for (let i = 0; i < 55; i += 1) {
        oversizedArchive[`pkg.addon_${i}`] = {
          t: 100 + i,
          p: [{ s: "home", o: 0, i: `inst-${i}` }],
        };
      }
      persisted["@addon_placement_archive"] = JSON.stringify(oversizedArchive);
      persisted["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon: definition,
        },
      });
      persisted[INSTALLED_STANDALONE_WIDGETS_KEY] = JSON.stringify({
        "weather.current": {
          id: "weather.current",
          version: "1.0.0",
          type: "widget",
          requiresNetwork: false,
          defaultScreen: "home",
          targetScreens: ["home"],
          config: {},
          screenPlacements: {
            home: [
              {
                instanceId: "dim-1",
                screenId: "home",
                order: 1,
                position: { x: 0, y: 1 },
                size: { width: 180, height: 90 },
                addedAt: 99,
              },
            ],
          },
        },
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

      await removeAddon(
        "weather.current",
        "file:///documents/addons/weather.current.json",
      );

      const archiveAfterRemove = JSON.parse(persisted["@addon_placement_archive"]);
      expect(Object.keys(archiveAfterRemove)).toHaveLength(50);
      expect(archiveAfterRemove["weather.current"].p).toEqual([
        { s: "home", o: 1, i: "dim-1", w: 180, h: 90 },
      ]);

      archiveAfterRemove["weather.current"].p.push(
        { s: "bad screen!", o: 0, i: "bad" },
        { s: "home", o: "NaN", i: "bad-order" },
      );
      persisted["@addon_placement_archive"] = JSON.stringify(archiveAfterRemove);

      fileSystem.createDownloadResumable.mockImplementation(
        (_url: string, localUri: string) => ({
          downloadAsync: async () => ({ uri: localUri, status: 200 }),
        }),
      );
      await downloadAddon(
        "weather.current",
        "addons/weather.current.json",
        jest.fn(),
      );

      const [restored] = await getInstalledStandaloneWidgetsForScreen("home");
      expect(getAddonScreenPlacements(restored, "home")).toMatchObject([
        { instanceId: "dim-1", order: 1, size: { width: 180, height: 90 } },
      ]);
      expect(
        JSON.parse(persisted["@addon_placement_archive"])["weather.current"],
      ).toBeUndefined();
    });

    it("setAddonStorageItemIfChanged skips redundant writes and writes when serialized value differs", async () => {
      await expect(
        setAddonStorageItemIfChanged("@test_key", { a: 1 }),
      ).resolves.toBe(true);
      await expect(
        setAddonStorageItemIfChanged("@test_key", { a: 1 }),
      ).resolves.toBe(false);
      await expect(
        setAddonStorageItemIfChanged("@test_key", { a: 2 }),
      ).resolves.toBe(true);
      expect(asyncStorage.default.setItem).toHaveBeenCalledTimes(2);
    });

    it("removeStandaloneAddonFromScreen ignores invalid screen ids without mutating storage", async () => {
      await removeStandaloneAddonFromScreen("weather.current", "invalid screen!");
      expect(asyncStorage.default.setItem).not.toHaveBeenCalled();
    });
  });
});
