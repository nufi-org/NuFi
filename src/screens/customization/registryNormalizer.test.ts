import type { CustomizableWidget } from "./widgetFactory";
import {
  getBuiltInWidgets,
  getUnifiedWidgetRegistry,
  normalizeCustomizationScreen,
} from "./registryNormalizer";

const mockGetInstalledStandaloneWidgets = jest.fn();

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledStandaloneWidgets: () => mockGetInstalledStandaloneWidgets(),
}));

const builtIn = (
  id: string,
  screenId: CustomizableWidget["screenId"],
): CustomizableWidget =>
  ({
    id,
    screenId,
    titleKey: id,
    capabilityPrefix: id,
    source: "built_in",
    deliveryTarget: "standalone_widget",
    renderKind: "list",
    sizing: { defaultSize: "half", supportedSizes: ["half"], resizable: true },
    defaultSize: "half",
    supportedSizes: ["half"],
    capabilities: [],
    dataSources: [],
    allowMultipleInstances: false,
    locked: false,
  }) as unknown as CustomizableWidget;

const BUILT_INS = [
  builtIn("home-a", "home"),
  builtIn("foods-a", "foods"),
  builtIn("profile-a", "profile"),
];

jest.mock("./widgetFactory", () => ({
  BUILT_IN_WIDGETS: [
    {
      id: "home-a",
      screenId: "home",
    },
    { id: "foods-a", screenId: "foods" },
    { id: "profile-a", screenId: "profile" },
  ],
  normalizeScreenId: (screenId?: string) => {
    if (!screenId) return "home";
    const normalized = screenId.trim().toLowerCase();
    if (normalized === "nutrition") return "foods";
    return /^[A-Za-z0-9_-]+$/.test(normalized) ? normalized : "home";
  },
}));

jest.mock("./addonWidgetMapper", () => ({
  toAddonWidget: (installed: {
    id: string;
    screenId?: string;
    targetScreens?: string[];
    screenPlacements?: Record<string, unknown>;
  }) =>
    ({
      ...builtIn(installed.id, (installed.screenId ?? "home") as never),
      source: "addon",
      installedWidget: installed,
    }) as CustomizableWidget,
}));

describe("registryNormalizer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetInstalledStandaloneWidgets.mockResolvedValue({});
  });

  it("normalizes customization screen ids", () => {
    expect(normalizeCustomizationScreen(undefined)).toBe("home");
    expect(normalizeCustomizationScreen("nutrition")).toBe("foods");
    expect(normalizeCustomizationScreen(" Profile ")).toBe("profile");
    expect(normalizeCustomizationScreen("bad screen!")).toBe("home");
  });

  it("filters built-in widgets by normalized screen", () => {
    expect(getBuiltInWidgets().map((item) => item.id)).toEqual([
      "home-a",
      "foods-a",
      "profile-a",
    ]);
    expect(getBuiltInWidgets("foods").map((item) => item.id)).toEqual([
      "foods-a",
    ]);
    expect(getBuiltInWidgets("nutrition").map((item) => item.id)).toEqual([
      "foods-a",
    ]);
    expect(getBuiltInWidgets("unknown")).toEqual([]);
    expect(BUILT_INS).toHaveLength(3);
  });

  it("combines built-ins with addon widgets scoped by target screens and placements", async () => {
    mockGetInstalledStandaloneWidgets.mockResolvedValue({
      targeted: {
        id: "addon-targeted",
        screenId: "home",
        targetScreens: ["profile", "nutrition"],
      },
      placed: {
        id: "addon-placed",
        screenId: "home",
        screenPlacements: { foods: { x: 0, y: 0 } },
      },
      defaulted: {
        id: "addon-defaulted",
        screenId: "home",
      },
    });

    const all = await getUnifiedWidgetRegistry();
    expect(all.map((item) => item.id)).toEqual([
      "home-a",
      "foods-a",
      "profile-a",
      "addon-targeted",
      "addon-placed",
      "addon-defaulted",
    ]);

    const profile = await getUnifiedWidgetRegistry("profile");
    expect(profile.map((item) => item.id)).toEqual([
      "profile-a",
      "addon-targeted",
    ]);

    const foods = await getUnifiedWidgetRegistry("foods");
    expect(foods.map((item) => item.id)).toEqual([
      "foods-a",
      "addon-targeted",
      "addon-placed",
    ]);

    const home = await getUnifiedWidgetRegistry("home");
    expect(home.map((item) => item.id)).toEqual([
      "home-a",
      "addon-defaulted",
    ]);
  });

  it("supports addon target screens that normalize to aliases", async () => {
    mockGetInstalledStandaloneWidgets.mockResolvedValue({
      alias: {
        id: "addon-alias",
        screenId: "home",
        targetScreens: ["nutrition"],
      },
    });
    const foods = await getUnifiedWidgetRegistry("foods");
    expect(foods.map((item) => item.id)).toContain("addon-alias");
  });
});
