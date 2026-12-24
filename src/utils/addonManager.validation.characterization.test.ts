import {
  getOptionalCatalogFields,
  hasValidAddonBaseFields,
  hasValidAddonTranslations,
  hasValidOptionalCatalogFields,
  isAddonDeliveryTarget,
  isRecord,
  isStandaloneWidgetIndexEntry,
  isValidAddonCapabilitiesIntegrationAndActions,
  isValidAddonId,
  isValidAddonScreen,
  isValidAddonScreenAndSizing,
  isValidCatalogEntry,
} from "./addonManager.validation";
import {
  ADDON_ACTION_TYPES,
  ADDON_DELIVERY_TARGETS,
  isAddonActionType,
  isAddonSchemaVersion,
} from "./addonManager/addonSchemaContract";
import { getAddonValidationRejectionReasons } from "./addonManager/addonSchemaRunner";

const makeDefinition = (overrides: Record<string, unknown> = {}) => ({
  id: "weather.current",
  schemaVersion: 1,
  version: "1.0.0",
  type: "widget",
  requiresNetwork: false,
  translations: { en: { title: "Weather" } },
  config: {},
  ...overrides,
});

describe("addonManager validation characterization", () => {
  it("rejects corrupt records and handles deep records without recursive traversal", () => {
    expect(isRecord(null)).toBe(false);
    expect(isRecord(undefined)).toBe(false);
    expect(isRecord([])).toBe(false);
    expect(isRecord(Number.NaN)).toBe(false);

    let nested: Record<string, unknown> = {};
    for (let index = 0; index < 2_000; index += 1) {
      nested = { child: nested };
    }
    expect(isRecord(nested)).toBe(true);
  });

  it("keeps addon identifiers and screen identifiers on their existing patterns", () => {
    expect(isValidAddonId("weather.current")).toBe(true);
    expect(isValidAddonId(" whitespace ")).toBe(false);
    expect(isValidAddonId("weather")).toBe(false);
    expect(isValidAddonScreen("home_dashboard")).toBe(true);
    expect(isValidAddonScreen("home dashboard")).toBe(false);
  });

  it("keeps delivery and action union members aligned with their contracts", () => {
    for (const target of ADDON_DELIVERY_TARGETS) {
      expect(isAddonDeliveryTarget(target)).toBe(true);
    }
    expect(isAddonDeliveryTarget("unknown")).toBe(false);

    for (const type of ADDON_ACTION_TYPES) {
      expect(isAddonActionType(type)).toBe(true);
      expect(
        isValidAddonCapabilitiesIntegrationAndActions({
          actions: [{ type }],
        }),
      ).toBe(true);
    }
    expect(
      isValidAddonCapabilitiesIntegrationAndActions({
        actions: [{ type: "unknown" }],
      }),
    ).toBe(false);
    expect(isAddonActionType("unknown")).toBe(false);
  });

  it("keeps schema-version acceptance aligned with the shared contract guard", () => {
    for (const schemaVersion of ["1.0.0", 1]) {
      expect(isAddonSchemaVersion(schemaVersion)).toBe(true);
    }
    for (const schemaVersion of ["  ", 0, -1, 1.5, Number.NaN, Infinity]) {
      expect(isAddonSchemaVersion(schemaVersion)).toBe(false);
    }
  });

  it("preserves schema-version rules through the base-field validator", () => {
    for (const schemaVersion of ["1.0.0", 1]) {
      expect(
        hasValidAddonBaseFields(
          makeDefinition({ schemaVersion }),
          "weather.current",
        ),
      ).toBe(true);
    }
    for (const schemaVersion of ["  ", 0, -1, 1.5, Number.NaN, Infinity]) {
      expect(
        hasValidAddonBaseFields(
          makeDefinition({ schemaVersion }),
          "weather.current",
        ),
      ).toBe(false);
    }
  });

  it("preserves optional catalog compatibility and rejects non-finite sizes", () => {
    expect(hasValidOptionalCatalogFields({ id: "weather.current", file: "" })).toBe(
      true,
    );
    expect(
      hasValidOptionalCatalogFields({
        id: "weather.current",
        file: "",
        sizeBytes: Number.NaN,
      }),
    ).toBe(false);
    expect(
      hasValidOptionalCatalogFields({
        id: "weather.current",
        file: "",
        sizeKb: Infinity,
      }),
    ).toBe(false);

    const fields = getOptionalCatalogFields({
      id: "weather.current",
      file: "addons/weather.current.json",
      legacyMetadata: { nested: true },
    });
    expect(fields).toEqual({ legacyMetadata: { nested: true } });
  });

  it("preserves distinction between strict definition sizing and legacy widget index fields", () => {
    expect(
      isValidAddonScreenAndSizing({
        defaultScreen: "home",
        sizing: { columns: { compact: 4, full: 18 } },
      }),
    ).toBe(true);
    expect(
      isValidAddonScreenAndSizing({
        sizing: { columns: { full: 19 } },
      }),
    ).toBe(false);

    const legacyWidget = {
      id: "weather.current",
      version: "1.0.0",
      type: "widget",
      requiresNetwork: false,
      config: {},
      defaultScreen: "legacy screen",
      supportedSizes: ["retired-size"],
    };
    expect(
      isStandaloneWidgetIndexEntry(legacyWidget, "weather.current"),
    ).toBe(true);
    expect(
      isStandaloneWidgetIndexEntry(
        { ...legacyWidget, schemaVersion: Number.NaN },
        "weather.current",
      ),
    ).toBe(false);
    expect(isStandaloneWidgetIndexEntry(legacyWidget, "invalid")).toBe(false);
  });

  it("validates catalog identity and translation leaf shapes", () => {
    expect(
      isValidCatalogEntry({
        id: "weather.current",
        file: "addons/weather.current.json",
      }),
    ).toBe(true);
    expect(
      isValidCatalogEntry({ id: "invalid", file: "addons/invalid.json" }),
    ).toBe(false);
    expect(hasValidAddonTranslations({ en: { title: "Weather" } })).toBe(true);
    expect(hasValidAddonTranslations({ en: { title: 1 } })).toBe(false);
  });

  it("aggregates stable structural rejection reasons for malformed definitions", () => {
    expect(
      getAddonValidationRejectionReasons(
        {
          id: "not-an-id",
          schemaVersion: Number.NaN,
          version: "  ",
          type: "",
          requiresNetwork: "yes",
          translations: [],
          config: [],
          deliveryTarget: "unknown",
          targetScreens: ["not a screen"],
          actions: [{ type: "unknown" }],
        },
        "not-an-id",
      ),
    ).toEqual([
      "id",
      "schemaVersion",
      "version",
      "type",
      "requiresNetwork",
      "translations",
      "config",
      "deliveryTarget",
      "screenAndSizing",
      "capabilitiesIntegrationAndActions",
      "translationsContent",
    ]);
  });
});
