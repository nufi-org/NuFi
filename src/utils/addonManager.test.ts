import {
  getAddonFileUrl,
  parseAddonCatalog,
  parseAddonDefinition,
  downloadAddon,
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
jest.mock(
  "@/src/storage",
  () => ({ __esModule: true, default: { setItem: jest.fn() } }),
  { virtual: true },
);

const fileSystem = jest.requireMock("expo-file-system/legacy") as {
  createDownloadResumable: jest.Mock;
  readAsStringAsync: jest.Mock;
  writeAsStringAsync: jest.Mock;
};
const asyncStorage = jest.requireMock(
  "@react-native-async-storage/async-storage",
) as {
  default: {
    getItem: jest.Mock;
    setItem: jest.Mock;
  };
};

describe("addon catalog and definition validation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    asyncStorage.default.getItem.mockResolvedValue(null);
    asyncStorage.default.setItem.mockResolvedValue(undefined);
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
    const definition = {
      id: "weather.current",
      requiresNetwork: true,
      translations: {
        en: { title: "Current Weather", description: "Weather information." },
      },
    };

    expect(() => parseAddonDefinition(definition, "nutrition.keto")).toThrow(
      "INVALID_ADDON_DEFINITION",
    );
    expect(parseAddonDefinition(definition, "weather.current")).toEqual(
      definition,
    );
  });

  it("downloads and persists only the selected, matching addon", async () => {
    const definition = {
      id: "weather.current",
      requiresNetwork: true,
      translations: {
        en: { title: "Current Weather" },
      },
    };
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
      asyncStorage.default.setItem.mock.calls[0][1],
    );
    expect(savedInstallations["weather.current"].addon).toEqual(definition);
  });

  it("does not save a downloaded file whose id does not match", async () => {
    fileSystem.createDownloadResumable.mockImplementation(
      (_url: string, localUri: string) => ({
        downloadAsync: async () => ({ uri: localUri, status: 200 }),
      }),
    );
    fileSystem.readAsStringAsync.mockResolvedValue(
      JSON.stringify({ id: "nutrition.keto", requiresNetwork: false }),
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
});
