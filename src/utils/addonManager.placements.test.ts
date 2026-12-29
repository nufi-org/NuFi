import {
  addStandaloneAddonToScreen,
  auditInstalledAddons,
  downloadAddon,
  getAddonScreenPlacements,
  getInstalledStandaloneWidgetsForScreen,
  parseAddonDefinition,
  removeAddon,
  removeStandaloneAddonFromScreen,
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

describe("addon standalone placements and index extensibility", () => {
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
