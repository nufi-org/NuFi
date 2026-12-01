import {
  addStandaloneAddonToScreen,
  getInstalledStandaloneWidgetsForScreen,
  getAddonFileUrl,
  parseAddonCatalog,
  parseAddonDefinition,
  downloadAddon,
  fetchAddonDefinition,
  getInstalledEmbeddedData,
  getInstalledStandaloneWidgets,
  loadAddonCatalog,
  resolveAddonDefaultScreen,
  removeAddon,
  removeStandaloneAddonFromScreen,
  resolveAddonDeliveryTarget,
  normalizeAddonScreenId,
} from "./addonManager";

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

describe("addon catalog and definition validation", () => {
  afterEach(() => {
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
    expect([
      "home",
      "foods",
      "transformation",
      "achivements",
      "profile",
    ].map(normalizeAddonScreenId)).toEqual([
      "home",
      "foods",
      "transformation",
      "achivements",
      "profile",
    ]);
    expect(normalizeAddonScreenId("nutrition")).toBe("foods");
    expect(normalizeAddonScreenId("unknown screen!")).toBe("home");
    expect(normalizeAddonScreenId("custom_dashboard")).toBe(
      "custom_dashboard",
    );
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
    asyncStorage.default.getItem.mockRejectedValueOnce(
      new Error("storage unavailable"),
    );

    await expect(getInstalledStandaloneWidgets()).rejects.toThrow(
      "INSTALLED_ADDONS_READ_FAILED",
    );
    expect(asyncStorage.default.removeItem).not.toHaveBeenCalled();
    expect(asyncStorage.default.setItem).not.toHaveBeenCalled();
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
        screenPlacements: { home: { x: 2, y: 1 } },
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
        screenPlacements: { home: { x: 2, y: 1 } },
      },
    });
  });

  it("adds a standalone addon to a screen idempotently and supports hiding it", async () => {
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

    await expect(
      addStandaloneAddonToScreen("weather.current"),
    ).resolves.toEqual({ screenId: "home", added: true });
    await expect(
      addStandaloneAddonToScreen("weather.current"),
    ).resolves.toEqual({ screenId: "home", added: false });

    const widgets = await getInstalledStandaloneWidgetsForScreen("home");
    expect(widgets).toHaveLength(1);
    expect(widgets[0].screenPlacements?.home).toMatchObject({
      screenId: "home",
      order: 0,
      position: { x: 0, y: 0 },
      size: { width: 2, height: 1 },
    });

    await removeStandaloneAddonFromScreen("weather.current", "home");
    await expect(
      getInstalledStandaloneWidgetsForScreen("home"),
    ).resolves.toEqual([]);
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
    fileSystem.getInfoAsync.mockResolvedValueOnce({ exists: false });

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
});
