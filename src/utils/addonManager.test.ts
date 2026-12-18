import {
  addStandaloneAddonToScreen,
  auditInstalledAddons,
  getInstalledStandaloneWidgetsForScreen,
  getAddonFileUrl,
  parseAddonCatalog,
  parseAddonDefinition,
  downloadAddon,
  fetchAddonDefinition,
  getFallbackAddonCatalog,
  getFallbackAddonDefinition,
  getInstalledEmbeddedData,
  getInstalledStandaloneWidgets,
  getAddonScreenPlacements,
  loadAddonCatalog,
  resolveAddonDefaultScreen,
  removeAddon,
  removeStandaloneAddonFromScreen,
  resolveAddonDeliveryTarget,
  normalizeAddonScreenId,
} from "./addonManager";
import { buildStandaloneWidgetIndexEntry } from "./addonManager.index";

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
const fileSystem = jest.requireMock("expo-file-system/legacy") as {
  createDownloadResumable: jest.Mock;
  getInfoAsync: jest.Mock;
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

const persistedStorage: Record<string, string> = {};

const makeAddon = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  id: "weather.current",
  version: "1.0.0",
  type: "widget",
  requiresNetwork: true,
  translations: {
    en: { title: "Current Weather", description: "Weather information." },
  },
  config: {},
  ...overrides,
});

const invalidStandaloneWidgetEntries: [string, string, unknown][] = [
  ["non-record entry", "entry", null],
  ["array entry", "entry", []],
  ["mismatched id", "id", "nutrition.keto"],
  ["non-string version", "version", 1],
  ["non-string type", "type", 1],
  ["non-boolean network requirement", "requiresNetwork", "true"],
  ["non-record config", "config", []],
  ["non-string category", "category", 1],
  ["non-string icon", "icon", 1],
  ["non-string default screen", "defaultScreen", 1],
  ["non-string target screen", "targetScreens", ["home", 1]],
  ["non-array supported sizes", "supportedSizes", "half"],
  ["non-string capability prefix", "capabilityPrefix", 1],
  ["non-boolean multiple-instance flag", "allowMultipleInstances", 1],
  ["unsupported render kind", "renderKind", "unknown"],
  ["non-record sizing", "sizing", []],
  ["non-string data source", "dataSources", ["weather", 1]],
  ["non-array actions", "actions", {}],
  ["unsupported action type", "actions", [{ type: "unknown" }]],
  ["non-string action screen", "actions", [{ type: "navigate", screen: 1 }]],
  ["non-string action label", "actions", [{ type: "open_store", label: 1 }]],
  ["unsupported delivery target", "deliveryTarget", "unknown"],
  ["non-string capability", "capabilities", ["weather", 1]],
  ["non-record integration", "integration", []],
  ["non-record screen placements", "screenPlacements", []],
  ["non-string instance id", "instanceId", 1],
];

describe("addon catalog and definition validation", () => {
  afterEach(async () => {
    await auditInstalledAddons();
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(persistedStorage).forEach(
      (key) => delete persistedStorage[key],
    );
    asyncStorage.default.getItem.mockImplementation((key: string) =>
      Promise.resolve(persistedStorage[key] ?? null),
    );
    asyncStorage.default.setItem.mockImplementation(
      (key: string, value: string) => {
        persistedStorage[key] = value;
        return Promise.resolve();
      },
    );
    asyncStorage.default.removeItem.mockImplementation((key: string) => {
      delete persistedStorage[key];
      return Promise.resolve();
    });
  });

  it("resolves catalog file paths under the published addons directory", () => {
    expect(getAddonFileUrl("addons/nutrition.keto.json")).toBe(
      "https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/nutrition.keto.json",
    );
    expect(
      parseAddonCatalog({
        addons: [{ id: "nutrition.keto", file: "addons/nutrition.keto.json" }],
      }),
    ).toEqual([{ id: "nutrition.keto", file: "addons/nutrition.keto.json" }]);
  });

  it("uses the last validated catalog when the network request fails", async () => {
    const fetchSpy = jest.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        schemaVersion: 1,
        addons: [
          {
            id: "nutrition.keto",
            file: "addons/nutrition.keto.json",
            requiresNetwork: false,
          },
        ],
      }),
    } as Response);

    const firstLoad = await loadAddonCatalog();
    expect(firstLoad.source).toBe("network");

    fetchSpy.mockRejectedValueOnce(new TypeError("offline"));
    const offlineLoad = await loadAddonCatalog();
    expect(offlineLoad.source).toBe("cache");
    expect(offlineLoad.entries).toEqual([
      {
        id: "nutrition.keto",
        file: "addons/nutrition.keto.json",
        requiresNetwork: false,
      },
    ]);
    fetchSpy.mockRestore();
  });

  it("falls back to bundled catalog and definitions when network and cache are unavailable", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const fallbackLoad = await loadAddonCatalog();
    expect(fallbackLoad.source).toBe("cache");
    expect(fallbackLoad.entries.map((entry) => entry.id)).toEqual([
      "nutrition.keto",
      "daily_quote.offline",
      "weather.current",
    ]);

    for (const entry of getFallbackAddonCatalog().entries) {
      const definition = getFallbackAddonDefinition(entry.id);
      expect(definition).toBeDefined();
      expect(parseAddonDefinition(definition, entry.id).id).toBe(entry.id);
    }
    fetchSpy.mockRestore();
  });

  it("does not probe connectivity for offline-capable addon definitions", async () => {
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => makeAddon({ id: "nutrition.keto" }),
    } as Response);

    await fetchAddonDefinition({
      id: "nutrition.keto",
      file: "addons/nutrition.keto.json",
      requiresNetwork: false,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][1]?.method).toBeUndefined();
    fetchSpy.mockRestore();
  });

  it("checks connectivity before fetching a network-required addon", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: true } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeAddon(),
      } as Response);

    await fetchAddonDefinition({
      id: "weather.current",
      file: "addons/weather.current.json",
      requiresNetwork: true,
    });

    expect(fetchSpy.mock.calls[0][1]?.method).toBe("HEAD");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    fetchSpy.mockRestore();
  });

  it("does not fetch a network-required definition while offline", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: false } as Response);

    await expect(
      fetchAddonDefinition({
        id: "weather.current",
        file: "addons/weather.current.json",
        requiresNetwork: true,
      }),
    ).rejects.toThrow("ADDON_NETWORK_UNAVAILABLE");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });

  it("preserves a definition request error while connectivity remains available", async () => {
    const requestError = new TypeError("request failed");
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: true } as Response)
      .mockRejectedValueOnce(requestError)
      .mockResolvedValueOnce({ ok: true } as Response);

    await expect(
      fetchAddonDefinition({
        id: "weather.current",
        file: "addons/weather.current.json",
        requiresNetwork: true,
      }),
    ).rejects.toBe(requestError);

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    fetchSpy.mockRestore();
  });

  it("maps a failed definition response to network-unavailable when connectivity drops", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: true } as Response)
      .mockResolvedValueOnce({ ok: false } as Response)
      .mockResolvedValueOnce({ ok: false } as Response);

    await expect(
      fetchAddonDefinition({
        id: "weather.current",
        file: "addons/weather.current.json",
        requiresNetwork: true,
      }),
    ).rejects.toThrow("ADDON_NETWORK_UNAVAILABLE");

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    fetchSpy.mockRestore();
  });

  it("rejects file paths outside the catalog's addons directory", () => {
    expect(() => getAddonFileUrl("../catalog.json")).toThrow(
      "INVALID_ADDON_FILE_PATH",
    );
    expect(() =>
      parseAddonCatalog({
        addons: [
          { id: "weather.current", file: "https://example.com/addon.json" },
        ],
      }),
    ).toThrow("INVALID_ADDON_FILE_PATH");
  });

  it("requires the fetched definition id to match the catalog entry", () => {
    const definition = makeAddon();

    expect(() => parseAddonDefinition(definition, "nutrition.keto")).toThrow(
      "INVALID_ADDON_DEFINITION",
    );
    expect(parseAddonDefinition(definition, "weather.current")).toEqual(
      definition,
    );
  });

  it("rejects manifests missing required schema fields", () => {
    const { config: _config, ...definition } = makeAddon();
    expect(() => parseAddonDefinition(definition, "weather.current")).toThrow(
      "INVALID_ADDON_DEFINITION",
    );
    expect(() =>
      parseAddonDefinition(
        makeAddon({ id: "not-an-addon-id" }),
        "not-an-addon-id",
      ),
    ).toThrow("INVALID_ADDON_DEFINITION");
  });

  it("accepts sizing columns up to the configured grid width", () => {
    expect(
      parseAddonDefinition(
        makeAddon({ sizing: { columns: { compact: 4, half: 10, full: 18 } } }),
        "weather.current",
      ).sizing,
    ).toEqual({ columns: { compact: 4, half: 10, full: 18 } });
    expect(() =>
      parseAddonDefinition(
        makeAddon({ sizing: { columns: { full: 19 } } }),
        "weather.current",
      ),
    ).toThrow("INVALID_ADDON_DEFINITION");
  });

  it("resolves delivery targets by metadata, widget properties, and safe fallback", () => {
    expect(
      resolveAddonDeliveryTarget(
        makeAddon({ deliveryTarget: "embedded_data" }),
      ),
    ).toBe("embedded_data");
    expect(
      resolveAddonDeliveryTarget(
        makeAddon({
          id: "nutrition.keto",
          type: "data_pack",
          domain: "nutrition",
        }),
      ),
    ).toBe("embedded_data");
    expect(
      resolveAddonDeliveryTarget(
        makeAddon({
          id: "custom.quote",
          type: "content",
          defaultSize: { width: 2, height: 1 },
        }),
      ),
    ).toBe("standalone_widget");
    expect(
      resolveAddonDeliveryTarget(
        makeAddon({ id: "unknown.extension", type: "extension" }),
      ),
    ).toBe("embedded_data");
  });

  it("parses manifests with omitted optional fields safely and populates defaults", () => {
    const minimal = makeAddon();
    delete (minimal as Record<string, unknown>).requiresNetwork;
    delete (minimal as Record<string, unknown>).schemaVersion;

    const parsed = parseAddonDefinition(minimal, "weather.current");
    expect(parsed.id).toBe("weather.current");
    expect(parsed.requiresNetwork).toBe(false);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.version).toBe("1.0.0");
  });

  it("preserves custom and extensible manifest metadata generically in index entries", () => {
    const custom = makeAddon({
      author: "Health Lab",
      license: "MIT",
      tags: ["wellness", "sleep"],
      themeConfig: { primary: "#38BDF8", rounded: true },
    });

    const parsed = parseAddonDefinition(custom, "weather.current");
    expect(parsed.author).toBe("Health Lab");
    expect(parsed.license).toBe("MIT");
    expect(parsed.tags).toEqual(["wellness", "sleep"]);

    const indexEntry = buildStandaloneWidgetIndexEntry(parsed, {
      position: { x: 1, y: 2 },
      size: "half",
    });

    expect(indexEntry.author).toBe("Health Lab");
    expect(indexEntry.license).toBe("MIT");
    expect(indexEntry.tags).toEqual(["wellness", "sleep"]);
    expect(indexEntry.themeConfig).toEqual({ primary: "#38BDF8", rounded: true });
    expect(indexEntry.deliveryTarget).toBe("standalone_widget");
    expect(indexEntry.position).toEqual({ x: 1, y: 2 });
    expect(indexEntry.size).toBe("half");
  });

  it("resiliently parses multi-entry catalogs without dropping valid addons when one entry is invalid", () => {
    const mixedCatalog = {
      schemaVersion: 1,
      addons: [
        { id: "weather.current", file: "addons/weather.current.json" },
        { id: "broken.entry", file: "https://evil.com/hack.json" },
        { id: "nutrition.keto", file: "addons/nutrition.keto.json", customField: "preserved" },
      ],
    };

    const entries = parseAddonCatalog(mixedCatalog);
    expect(entries).toHaveLength(2);
    expect(entries[0].id).toBe("weather.current");
    expect(entries[1].id).toBe("nutrition.keto");
    expect(entries[1].customField).toBe("preserved");
  });

  it("resolves delivery targets for new standalone tools and data packs without hardcoded names", () => {
    expect(
      resolveAddonDeliveryTarget({
        id: "habits.water_tracker",
        type: "tool",
        defaultSize: "compact",
      }),
    ).toBe("standalone_widget");
    expect(
      resolveAddonDeliveryTarget({
        id: "timers.workout_clock",
        type: "timer",
      }),
    ).toBe("standalone_widget");
    expect(
      resolveAddonDeliveryTarget({
        id: "recipes.mediterranean",
        type: "content_pack",
      }),
    ).toBe("embedded_data");
  });

  it("resolves a widget's default screen before its first target screen", () => {
    expect(
      resolveAddonDefaultScreen({
        defaultScreen: "home",
        targetScreens: ["nutrition"],
      }),
    ).toBe("home");
    expect(
      resolveAddonDefaultScreen({
        targetScreens: ["nutrition", "home"],
      }),
    ).toBe("foods");
    expect(resolveAddonDefaultScreen({})).toBe("home");
  });

  it("normalizes every supported target screen and falls back to home", () => {
    expect(
      ["home", "foods", "transformation", "achievements", "profile"].map(
        normalizeAddonScreenId,
      ),
    ).toEqual(["home", "foods", "transformation", "achievements", "profile"]);
    expect(normalizeAddonScreenId("achivements")).toBe("achievements");
    expect(normalizeAddonScreenId("nutrition")).toBe("foods");
    expect(normalizeAddonScreenId("unknown screen!")).toBe("home");
    expect(normalizeAddonScreenId("custom_dashboard")).toBe("custom_dashboard");
  });

  it("reads legacy achievements placements using the canonical screen id", async () => {
    const definition = makeAddon({
      defaultScreen: "achievements",
      targetScreens: ["achievements"],
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: {
          achivements: { screenId: "achivements", order: 0 },
        },
      },
    });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await expect(
      getInstalledStandaloneWidgetsForScreen("achievements"),
    ).resolves.toHaveLength(1);
  });

  it("downloads and persists only the selected, matching addon", async () => {
    const definition = makeAddon();
    fileSystem.createDownloadResumable.mockImplementation(
      (_url: string, localUri: string) => ({
        downloadAsync: async () => ({ uri: localUri, status: 200 }),
      }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await downloadAddon(
      "weather.current",
      "addons/weather.current.json",
      jest.fn(),
    );

    expect(fileSystem.createDownloadResumable).toHaveBeenCalledWith(
      "https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/weather.current.json",
      expect.stringContaining("weather.current."),
      {},
      expect.any(Function),
    );
    expect(fileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      "file:///documents/addons/weather.current.json",
      JSON.stringify(definition),
    );
    const savedInstallations = JSON.parse(
      persistedStorage["@installed_addons"],
    );
    expect(savedInstallations["weather.current"].addon).toEqual(definition);
    expect(await getInstalledStandaloneWidgets()).toEqual({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        deliveryTarget: "standalone_widget",
        config: {},
      },
    });
  });

  it("does not save a downloaded file whose id does not match", async () => {
    fileSystem.createDownloadResumable.mockImplementation(
      (_url: string, localUri: string) => ({
        downloadAsync: async () => ({ uri: localUri, status: 200 }),
      }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(
      JSON.stringify(makeAddon({ id: "nutrition.keto" })),
    );

    await expect(
      downloadAddon(
        "weather.current",
        "addons/weather.current.json",
        jest.fn(),
      ),
    ).rejects.toThrow("INVALID_ADDON_DEFINITION");
    expect(fileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    expect(asyncStorage.default.setItem).not.toHaveBeenCalled();
  });

  it("indexes embedded addons by domain without adding them to standalone widgets", async () => {
    const definition = makeAddon({
      id: "nutrition.keto",
      type: "data_pack",
      domain: "nutrition",
      config: { foods: [{ name: "Tofu" }] },
    });
    fileSystem.createDownloadResumable.mockImplementation(
      (_url: string, localUri: string) => ({
        downloadAsync: async () => ({ uri: localUri, status: 200 }),
      }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await downloadAddon(
      "nutrition.keto",
      "addons/nutrition.keto.json",
      jest.fn(),
    );

    expect(await getInstalledEmbeddedData("nutrition")).toEqual({
      "nutrition.keto": definition,
    });
    expect(await getInstalledStandaloneWidgets()).toEqual({});
  });

  it("removes corrupt installed files from local storage during safe boot", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    persistedStorage["@installed_addons"] = JSON.stringify({
      "nutrition.keto": {
        installed: true,
        localUri: "file:///documents/addons/nutrition.keto.json",
      },
    });
    fileSystem.readAsStringAsync.mockResolvedValue("{invalid json");

    await expect(getInstalledStandaloneWidgets()).resolves.toEqual({});

    expect(fileSystem.deleteAsync).toHaveBeenCalledWith(
      "file:///documents/addons/nutrition.keto.json",
      { idempotent: true },
    );
    expect(JSON.parse(persistedStorage["@installed_addons"])).toEqual({});
  });

  it("does not erase addon indexes when persistent storage is temporarily unavailable", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    asyncStorage.default.getItem.mockResolvedValueOnce(null);
    asyncStorage.default.getItem.mockRejectedValueOnce(
      new Error("storage unavailable"),
    );

    await expect(getInstalledStandaloneWidgets()).rejects.toThrow(
      "INSTALLED_ADDONS_READ_FAILED",
    );
    expect(asyncStorage.default.removeItem).not.toHaveBeenCalled();
    expect(asyncStorage.default.setItem).not.toHaveBeenCalled();
  });

  it("returns cached indexes before the queued disk audit completes", async () => {
    const definition = makeAddon();
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: {},
      },
    });
    persistedStorage["@installed_embedded_data"] = JSON.stringify({
      nutrition: { "weather.current": definition },
    });

    let releaseDiskCheck!: (result: { exists: boolean }) => void;
    let onDiskCheckStarted!: () => void;
    const diskCheckStarted = new Promise<void>((resolve) => {
      onDiskCheckStarted = resolve;
    });
    fileSystem.getInfoAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseDiskCheck = resolve;
          onDiskCheckStarted();
        }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await expect(getInstalledStandaloneWidgets()).resolves.toMatchObject({
      "weather.current": { id: "weather.current" },
    });
    await expect(getInstalledEmbeddedData("nutrition")).resolves.toMatchObject({
      "weather.current": { id: "weather.current" },
    });
    await diskCheckStarted;
    expect(fileSystem.getInfoAsync).toHaveBeenCalledTimes(1);

    releaseDiskCheck({ exists: true });
    await auditInstalledAddons();
  });

  it.each(invalidStandaloneWidgetEntries)(
    "rebuilds the standalone widget cache when it contains a %s",
    async (_description, field, invalidValue) => {
      const addon = makeAddon();
      const validWidget = {
        id: "weather.current",
        version: "cached",
        type: "widget",
        requiresNetwork: true,
        config: {},
      };
      const widget =
        field === "entry"
          ? invalidValue
          : { ...validWidget, [field]: invalidValue };

      persistedStorage["@installed_addons"] = JSON.stringify({
        "weather.current": {
          installed: true,
          localUri: "file:///documents/addons/weather.current.json",
          addon,
        },
      });
      persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
        "weather.current": widget,
      });
      fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(addon));

      await expect(getInstalledStandaloneWidgets()).resolves.toMatchObject({
        "weather.current": {
          id: "weather.current",
          version: "1.0.0",
          type: "widget",
        },
      });
      expect(fileSystem.getInfoAsync).toHaveBeenCalledWith(
        "file:///documents/addons/weather.current.json",
      );
    },
  );

  it("audits installed files in the background and refreshes changed indexes", async () => {
    const cachedAddon = makeAddon({
      version: "1.0.0",
      translations: { en: { title: "Cached title" } },
    });
    const diskAddon = makeAddon({
      version: "2.0.0",
      translations: { en: { title: "Updated title" } },
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: cachedAddon,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: {},
      },
    });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(diskAddon));

    await expect(getInstalledStandaloneWidgets()).resolves.toMatchObject({
      "weather.current": { version: "1.0.0" },
    });
    await auditInstalledAddons();

    expect(JSON.parse(persistedStorage["@installed_addons"])).toMatchObject({
      "weather.current": { addon: { version: "2.0.0" } },
    });
    expect(
      JSON.parse(persistedStorage["@installed_standalone_widgets"]),
    ).toMatchObject({
      "weather.current": { version: "2.0.0" },
    });
    expect(asyncStorage.default.setItem).toHaveBeenCalledTimes(3);
  });

  it("removes corrupt addon files and clears their stale indexes during audit", async () => {
    const definition = makeAddon();
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: {},
      },
    });
    fileSystem.readAsStringAsync.mockRejectedValue(
      new Error("invalid addon file"),
    );

    await expect(auditInstalledAddons()).resolves.toEqual({});

    expect(fileSystem.deleteAsync).toHaveBeenCalledWith(
      "file:///documents/addons/weather.current.json",
      { idempotent: true },
    );
    expect(JSON.parse(persistedStorage["@installed_addons"])).toEqual({});
    expect(
      JSON.parse(persistedStorage["@installed_standalone_widgets"]),
    ).toEqual({});
  });

  it("does not let a background audit overwrite a later placement mutation", async () => {
    const definition = makeAddon({
      defaultScreen: "home",
      targetScreens: ["home"],
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        defaultScreen: "home",
        targetScreens: ["home"],
        config: {},
        screenPlacements: {},
      },
    });
    let releaseDiskCheck!: (result: { exists: boolean }) => void;
    let onDiskCheckStarted!: () => void;
    const diskCheckStarted = new Promise<void>((resolve) => {
      onDiskCheckStarted = resolve;
    });
    fileSystem.getInfoAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseDiskCheck = resolve;
          onDiskCheckStarted();
        }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    const audit = auditInstalledAddons();
    await diskCheckStarted;
    let placementCompleted = false;
    const placement = addStandaloneAddonToScreen("weather.current", "home", {
      instanceId: "new-placement",
      order: 0,
    }).then((result) => {
      placementCompleted = true;
      return result;
    });
    expect(placementCompleted).toBe(false);

    releaseDiskCheck({ exists: true });
    await audit;
    await expect(placement).resolves.toMatchObject({
      instanceId: "new-placement",
      added: true,
    });
    expect(
      JSON.parse(persistedStorage["@installed_standalone_widgets"])[
        "weather.current"
      ].screenPlacements.home,
    ).toMatchObject([{ instanceId: "new-placement" }]);
  });

  it("preserves widget placement and size when an installed version is updated", async () => {
    const previousAddon = makeAddon({
      version: "1.0.0",
      config: { old: true },
    });
    const updatedAddon = makeAddon({
      version: "2.0.0",
      config: { updated: true },
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: previousAddon,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        position: { x: 2, y: 1 },
        size: "large",
        screenPlacements: {
          home: [
            {
              instanceId: "weather.current:home:home:0",
              screenId: "home",
              order: 0,
              position: { x: 2, y: 1 },
              addedAt: 0,
            },
          ],
        },
      },
    });
    fileSystem.createDownloadResumable.mockImplementation(
      (_url: string, localUri: string) => ({
        downloadAsync: async () => ({ uri: localUri, status: 200 }),
      }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(
      JSON.stringify(updatedAddon),
    );

    await downloadAddon(
      "weather.current",
      "addons/weather.current.json",
      jest.fn(),
    );

    expect(await getInstalledStandaloneWidgets()).toEqual({
      "weather.current": {
        id: "weather.current",
        version: "2.0.0",
        type: "widget",
        requiresNetwork: true,
        deliveryTarget: "standalone_widget",
        config: { updated: true },
        position: { x: 2, y: 1 },
        size: "large",
        screenPlacements: {
          home: [
            {
              instanceId: "weather.current:home:home:0",
              screenId: "home",
              order: 0,
              position: { x: 2, y: 1 },
              addedAt: 0,
            },
          ],
        },
      },
    });
  });

  it("supports multiple standalone addon placements and removes one instance at a time", async () => {
    const definition = makeAddon({
      defaultScreen: "home",
      targetScreens: ["home"],
      defaultSize: { width: 2, height: 1 },
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    const firstPlacement = await addStandaloneAddonToScreen("weather.current");
    expect(firstPlacement).toMatchObject({
      screenId: "home",
      added: true,
      isDuplicate: false,
    });
    const secondPlacement = await addStandaloneAddonToScreen("weather.current");
    expect(secondPlacement).toMatchObject({
      screenId: "home",
      added: true,
      isDuplicate: true,
      warningKey: "customization.duplicateAddonWarning",
    });
    expect(secondPlacement.instanceId).not.toBe(firstPlacement.instanceId);

    const widgets = await getInstalledStandaloneWidgetsForScreen("home");
    expect(widgets).toHaveLength(2);
    expect(new Set(widgets.map((widget) => widget.instanceId)).size).toBe(2);
    expect(
      getAddonScreenPlacements(widgets[0], "home").map((placement) => ({
        screenId: placement.screenId,
        size: placement.size,
      })),
    ).toEqual([
      { screenId: "home", size: { width: 2, height: 1 } },
      { screenId: "home", size: { width: 2, height: 1 } },
    ]);

    await removeStandaloneAddonFromScreen(
      "weather.current",
      "home",
      firstPlacement.instanceId,
    );
    await expect(
      getInstalledStandaloneWidgetsForScreen("home"),
    ).resolves.toHaveLength(1);
    await removeStandaloneAddonFromScreen("weather.current", "home");
    await expect(
      getInstalledStandaloneWidgetsForScreen("home"),
    ).resolves.toEqual([]);
  });

  it("migrates a legacy single placement record to a unique instance", async () => {
    const definition = makeAddon({
      defaultScreen: "home",
      targetScreens: ["home"],
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: {
          home: {
            screenId: "home",
            order: 3,
            position: { x: 2, y: 3 },
            size: "half",
          },
        },
      },
    });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    const [widget] = await getInstalledStandaloneWidgetsForScreen("home");
    expect(widget.instanceId).toBe("weather.current:home:home:0");
    expect(getAddonScreenPlacements(widget, "home")).toMatchObject([
      {
        screenId: "home",
        order: 3,
        position: { x: 2, y: 3 },
        size: "half",
      },
    ]);
  });

  it("supports safe dynamic target screens and rejects unsupported placement", async () => {
    const definition = makeAddon({
      defaultScreen: "custom_dashboard",
      targetScreens: ["custom_dashboard"],
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await expect(
      addStandaloneAddonToScreen("weather.current", "custom_dashboard"),
    ).resolves.toMatchObject({ screenId: "custom_dashboard", added: true });
    await expect(
      addStandaloneAddonToScreen("weather.current", "foods"),
    ).rejects.toThrow("ADDON_SCREEN_NOT_SUPPORTED");
    await expect(
      getInstalledStandaloneWidgetsForScreen("custom_dashboard"),
    ).resolves.toHaveLength(1);

    const indexedWidgets = JSON.parse(
      persistedStorage["@installed_standalone_widgets"],
    );
    indexedWidgets["weather.current"].screenPlacements.foods = {
      screenId: "foods",
      order: 0,
    };
    persistedStorage["@installed_standalone_widgets"] =
      JSON.stringify(indexedWidgets);
    await expect(
      getInstalledStandaloneWidgetsForScreen("foods"),
    ).resolves.toEqual([]);
  });

  it("removes installed data and screen placements when an addon is deleted", async () => {
    const definition = makeAddon();
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: { home: { position: { x: 1, y: 1 } } },
      },
    });
    fileSystem.getInfoAsync.mockResolvedValue({ exists: true });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await removeAddon(
      "weather.current",
      "file:///documents/addons/weather.current.json",
    );

    expect(JSON.parse(persistedStorage["@installed_addons"])).toEqual({});
    expect(
      JSON.parse(persistedStorage["@installed_standalone_widgets"]),
    ).toEqual({});
    expect(JSON.parse(persistedStorage["@installed_embedded_data"])).toEqual(
      {},
    );
  });

  it("archives compact placements on removal and restores them after reinstall", async () => {
    const definition = makeAddon({
      defaultScreen: "home",
      targetScreens: ["home"],
    });
    persistedStorage["@installed_addons"] = JSON.stringify({
      "weather.current": {
        installed: true,
        localUri: "file:///documents/addons/weather.current.json",
        addon: definition,
      },
    });
    persistedStorage["@installed_standalone_widgets"] = JSON.stringify({
      "weather.current": {
        id: "weather.current",
        version: "1.0.0",
        type: "widget",
        requiresNetwork: true,
        config: {},
        screenPlacements: {
          home: [
            {
              instanceId: "copy-one",
              screenId: "home",
              order: 2,
              position: { x: 0, y: 2 },
              size: "half",
              addedAt: 123,
            },
          ],
        },
      },
    });
    fileSystem.getInfoAsync.mockResolvedValue({ exists: true });
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));

    await removeAddon(
      "weather.current",
      "file:///documents/addons/weather.current.json",
    );

    const archived = JSON.parse(persistedStorage["@addon_placement_archive"]);
    expect(archived["weather.current"].p).toEqual([
      { s: "home", o: 2, i: "copy-one", z: "half" },
    ]);

    fileSystem.createDownloadResumable.mockImplementation(
      (_url: string, localUri: string) => ({
        downloadAsync: async () => ({ uri: localUri, status: 200 }),
      }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(JSON.stringify(definition));
    await downloadAddon(
      "weather.current",
      "addons/weather.current.json",
      jest.fn(),
    );

    const [restoredWidget] =
      await getInstalledStandaloneWidgetsForScreen("home");
    expect(getAddonScreenPlacements(restoredWidget, "home")).toMatchObject([
      {
        instanceId: "copy-one",
        order: 2,
        size: "half",
      },
    ]);
    expect(JSON.parse(persistedStorage["@addon_placement_archive"])).toEqual(
      {},
    );
  });

  it("preserves object-shaped dataSources and extensible actions in standalone widget index", () => {
    const parsed = parseAddonDefinition(
      makeAddon({
        id: "acme.remote_card",
        renderKind: "dynamic_widget",
        dataSources: {
          endpoint: "https://api.example.com/v1/current",
          refreshIntervalMinutes: 20,
          queryParams: { unit: "metric" },
        },
        actions: [
          { type: "refresh", labelKey: "actions.reload" },
          { type: "open_url", url: "https://example.com/docs", label: "Docs" },
        ],
      }),
      "acme.remote_card",
    );

    const indexed = buildStandaloneWidgetIndexEntry(parsed, {});
    expect(indexed.dataSources).toEqual({
      endpoint: "https://api.example.com/v1/current",
      refreshIntervalMinutes: 20,
      queryParams: { unit: "metric" },
    });
    expect(indexed.actions).toEqual([
      { type: "refresh", labelKey: "actions.reload" },
      { type: "open_url", url: "https://example.com/docs", label: "Docs" },
    ]);

    expect(() =>
      parseAddonDefinition(
        makeAddon({
          id: "acme.unsafe_action",
          renderKind: "action_button",
          actions: [{ type: "open_url", url: "http://insecure.example.com" }],
        }),
        "acme.unsafe_action",
      ),
    ).toThrow();
  });
});
