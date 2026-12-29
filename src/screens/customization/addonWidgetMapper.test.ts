import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import { toAddonWidget } from "./addonWidgetMapper";

const makeAddon = (
  overrides: Partial<InstalledStandaloneWidget> = {},
): InstalledStandaloneWidget => ({
  id: "addon-1",
  version: "1.0.0",
  type: "widget",
  requiresNetwork: false,
  config: {},
  ...overrides,
});

describe("toAddonWidget", () => {
  it("applies safe defaults for missing sizing and screen metadata", () => {
    const widget = toAddonWidget(makeAddon());

    expect(widget).toMatchObject({
      id: "addon-1",
      titleKey: "addon-1",
      screenId: "home",
      capabilityPrefix: "addon-1",
      source: "addon",
      deliveryTarget: "standalone_widget",
      renderKind: "dynamic_widget",
      defaultSize: "full",
      supportedSizes: ["compact", "half", "full"],
      sizing: {
        defaultSize: "full",
        supportedSizes: ["compact", "half", "full"],
        resizable: true,
      },
      capabilities: [],
      dataSources: [],
      allowMultipleInstances: false,
      locked: false,
      requiresNetwork: false,
      targetScreens: ["home"],
    });
    expect(widget.actions).toBeUndefined();
  });

  it("passes through explicit columns, sizing, actions, and strings", () => {
    const actions = [{ type: "navigate" as const, screen: "foods" }];
    const widget = toAddonWidget(
      makeAddon({
        capabilityPrefix: "custom",
        defaultScreen: "foods",
        targetScreens: ["foods", "PROFILE"],
        sizing: {
          defaultSize: "half",
          supportedSizes: ["compact", "half", "invalid"],
          resizable: false,
          minHeight: 120,
          columns: {
            compact: 3,
            half: 9,
            full: 18,
            other: 2,
            negative: 0,
            fractional: 2.5,
            tooWide: 19,
            wrongType: "4",
          },
        },
        actions,
        allowMultipleInstances: true,
        requiresNetwork: true,
        capabilities: ["water", "steps"],
        dataSources: { endpoint: "https://example.com" },
        screenPlacements: { profile: [] },
      }),
    );

    expect(widget).toMatchObject({
      capabilityPrefix: "custom",
      screenId: "foods",
      targetScreens: ["foods", "profile"],
      renderKind: "dynamic_widget",
      defaultSize: "half",
      supportedSizes: ["compact", "half"],
      sizing: {
        defaultSize: "half",
        supportedSizes: ["compact", "half"],
        resizable: false,
        minHeight: 120,
        columns: { compact: 3, half: 9, full: 18 },
      },
      actions,
      allowMultipleInstances: true,
      requiresNetwork: true,
      capabilities: ["water", "steps"],
      dataSources: ["https://example.com"],
    });
  });

  it("falls back to safe sizes when configured sizes are invalid", () => {
    const widget = toAddonWidget(
      makeAddon({
        defaultSize: "giant",
        supportedSizes: ["giant", "tiny"],
      }),
    );
    expect(widget.supportedSizes).toEqual(["full"]);
    expect(widget.defaultSize).toBe("full");
    expect(widget.sizing.resizable).toBe(false);
  });

  it("keeps a valid default size outside the supported list by picking the first size", () => {
    const widget = toAddonWidget(
      makeAddon({
        defaultSize: "compact",
        supportedSizes: ["half", "full"],
      }),
    );
    expect(widget.supportedSizes).toEqual(["half", "full"]);
    expect(widget.defaultSize).toBe("half");
  });

  it("ignores non-object columns and derives screens from placements", () => {
    const widget = toAddonWidget(
      makeAddon({
        sizing: { columns: ["compact"] },
        screenPlacements: { profile: [], Foods: [] },
      }),
    );
    expect(widget.sizing.columns).toBeUndefined();
    expect(widget.screenId).toBe("profile");
    expect(widget.targetScreens).toEqual(["profile"]);
  });

  it("uses the default screen over target and placed screens", () => {
    const widget = toAddonWidget(
      makeAddon({
        defaultScreen: "foods",
        targetScreens: ["profile"],
        screenPlacements: { home: [] },
      }),
    );
    expect(widget.screenId).toBe("foods");
    expect(widget.targetScreens).toEqual(["profile"]);
  });

  it("normalizes single string capabilities and explicit render kind", () => {
    const widget = toAddonWidget(
      makeAddon({
        renderKind: "action_button",
        capabilities: "water" as unknown as InstalledStandaloneWidget["capabilities"],
        dataSources: "user.weight" as unknown as InstalledStandaloneWidget["dataSources"],
      }),
    );
    expect(widget.renderKind).toBe("action_button");
    expect(widget.capabilities).toEqual(["water"]);
    expect(widget.dataSources).toEqual(["user.weight"]);
  });
});
