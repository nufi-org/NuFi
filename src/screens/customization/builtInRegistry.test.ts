import {
  CUSTOMIZATION_SCREENS,
  getBuiltInWidgets,
  normalizeCustomizationScreen,
} from "./builtInRegistry";

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledStandaloneWidgets: jest.fn().mockResolvedValue({}),
}));

describe("built-in widget registry", () => {
  it("uses the canonical achievements screen and migrates legacy screen ids", () => {
    expect(CUSTOMIZATION_SCREENS.map(({ id }) => id)).toContain("achievements");
    expect(normalizeCustomizationScreen("achivements")).toBe("achievements");
    expect(normalizeCustomizationScreen("nutrition")).toBe("foods");
  });

  it("provides complete descriptors with prefix.suffix ids and real integrations", () => {
    const widgets = getBuiltInWidgets();

    expect(widgets.length).toBeGreaterThan(0);
    for (const widget of widgets) {
      expect(widget.id).toMatch(/^[a-z0-9_]+\.[a-z0-9_]+$/);
      expect(widget.capabilityPrefix).toBe(widget.id);
      expect(widget.deliveryTarget).toBe("standalone_widget");
      expect(widget.renderKind).toBeTruthy();
      expect(widget.sizing.supportedSizes).toEqual(widget.supportedSizes);
      expect(widget.supportedSizes).toContain(widget.defaultSize);
      expect(widget.integration?.component).toBeTruthy();
      expect(Array.isArray(widget.capabilities)).toBe(true);
      expect(Array.isArray(widget.dataSources)).toBe(true);
    }

    expect(widgets.filter((widget) => widget.locked).map((widget) => widget.id))
      .toEqual([
        "settings.customization",
        "settings.language",
        "settings.logout",
      ]);
  });
});
