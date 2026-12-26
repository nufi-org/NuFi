import {
  buildAddonEndpointUrl,
  extractAddonCollection,
  extractAddonResponseMetrics,
  extractAddonScalarConfigEntries,
  extractVaultDataSourceNames,
  getDailyCollectionIndex,
  interpolateAddonTemplate,
  isAddonCacheFresh,
  isSafeExternalUrl,
  resolveAddonActionLabel,
  resolveAddonActionRoute,
  resolveAddonEndpointConfig,
  resolveAddonRenderKind,
  resolveCollectionItemDisplay,
  sanitizeDataSourceObject,
  stripAddonTranslationPrefix,
} from "./addonRuntime";

describe("generic schema-driven addon runtime", () => {
  it("maps addon type to renderKind when renderKind is omitted", () => {
    expect(resolveAddonRenderKind({ type: "button" })).toBe("action_button");
    expect(resolveAddonRenderKind({ type: "dynamic_card" })).toBe("dynamic_widget");
    expect(resolveAddonRenderKind({ type: "widget" })).toBe("dynamic_widget");
    expect(resolveAddonRenderKind({ type: "screen" })).toBe("interactive_screen");
    expect(resolveAddonRenderKind({ type: "builtin_component" })).toBe("static_widget");
    expect(
      resolveAddonRenderKind({ type: "widget", renderKind: "action_button" }),
    ).toBe("action_button");
    expect(resolveAddonRenderKind({ type: "custom_unknown" })).toBe("static_widget");
  });

  it("validates external URLs strictly for https without credentials", () => {
    expect(isSafeExternalUrl("https://api.example.com/v1/feed")).toBe(true);
    expect(isSafeExternalUrl("http://api.example.com/v1/feed")).toBe(false);
    expect(isSafeExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl("https://user:pass@example.com/feed")).toBe(false);
    expect(isSafeExternalUrl("")).toBe(false);
    expect(isSafeExternalUrl(null)).toBe(false);
  });

  it("resolves endpoint config from object dataSources or config and builds query URL", () => {
    const config = resolveAddonEndpointConfig({
      dataSources: {
        endpoint: "https://api.example.com/v1/metrics",
        refreshIntervalMinutes: 15,
        queryParams: { unit: "metric" },
      },
      config: {
        queryParams: { region: "north", fields: ["alpha", "beta"] },
      },
    });
    expect(config).toBeDefined();
    expect(config?.refreshIntervalMinutes).toBe(15);
    expect(buildAddonEndpointUrl(config!)).toBe(
      "https://api.example.com/v1/metrics?unit=metric&region=north&fields=alpha%2Cbeta",
    );

    expect(
      resolveAddonEndpointConfig({
        dataSources: { endpoint: "http://insecure.example.com/data" },
        config: {},
      }),
    ).toBeUndefined();

    expect(extractVaultDataSourceNames(["user.weight", "user.age"])).toEqual([
      "user.weight",
      "user.age",
    ]);
    expect(
      extractVaultDataSourceNames({ endpoint: "https://api.example.com" }),
    ).toEqual([]);
    expect(
      sanitizeDataSourceObject({
        endpoint: "https://api.example.com/v2",
        refreshIntervalMinutes: 20,
        queryParams: { mode: "summary" },
      }),
    ).toEqual({
      endpoint: "https://api.example.com/v2",
      refreshIntervalMinutes: 20,
      queryParams: { mode: "summary" },
    });
  });

  it("checks cache freshness strictly against refreshIntervalMinutes", () => {
    const now = 1_000_000_000;
    expect(isAddonCacheFresh(now - 5 * 60_000, 15, now)).toBe(true);
    expect(isAddonCacheFresh(now - 16 * 60_000, 15, now)).toBe(false);
    expect(isAddonCacheFresh(undefined, 15, now)).toBe(false);
  });

  it("extracts response metrics with companion units and translated suffix-stripped labels", () => {
    const dict: Record<string, string> = {
      reading: "Primary Reading",
      level: "Level",
      rate: "Flow Rate",
    };
    const translate = (key: string) => dict[key] ?? "";

    const extracted = extractAddonResponseMetrics(
      {
        current_units: {
          time: "iso8601",
          reading_2m: "pts",
          relative_level_2m: "%",
          flow_rate_10m: "u/s",
        },
        current: {
          time: "2026-12-18T08:00:00Z",
          interval: 900,
          reading_2m: 23.46,
          relative_level_2m: 58,
          flow_rate_10m: 12.3,
        },
      },
      translate,
      {},
    );

    expect(extracted.timestamp).toBe("2026-12-18T08:00:00Z");
    expect(extracted.metrics).toEqual([
      { key: "reading_2m", label: "Primary Reading", value: "23.5", unit: "pts" },
      { key: "relative_level_2m", label: "Level", value: "58", unit: "%" },
      { key: "flow_rate_10m", label: "Flow Rate", value: "12.3", unit: "u/s" },
    ]);
  });

  it("extracts generic bundled collection arrays, strips addon prefix, and resolves localized item objects", () => {
    expect(
      stripAddonTranslationPrefix("acme_collection_card.entries.e1", "acme.collection_card"),
    ).toBe("entries.e1");

    const collection = extractAddonCollection(
      {
        entries: [
          {
            id: "e1",
            translationKey: "acme_collection_card.entries.e1",
            tag: "focus",
          },
          {
            id: "e2",
            text: "Fallback primary",
            author: "Fallback secondary",
          },
        ],
      },
      "acme.collection_card",
    );

    expect(collection?.collectionKey).toBe("entries");
    expect(collection?.items).toHaveLength(2);

    const displayFromRaw = resolveCollectionItemDisplay(
      "entries",
      collection!.items[0],
      {
        t: () => "",
        getRaw: (key) =>
          key === "entries.e1"
            ? { text: "Localized entry one", author: "Author A" }
            : undefined,
      },
    );
    expect(displayFromRaw).toEqual({
      primary: "Localized entry one",
      secondary: "Author A",
    });

    const displayFromFallback = resolveCollectionItemDisplay(
      "entries",
      collection!.items[1],
      { t: () => "" },
    );
    expect(displayFromFallback).toEqual({
      primary: "Fallback primary",
      secondary: "Fallback secondary",
    });
  });

  it("keeps valid metrics when individual response fields are malformed", () => {
    const extracted = extractAddonResponseMetrics(
      {
        current: {
          timestamp: "2026-12-18T08:00:00Z",
          valid: 12,
          empty: "  ",
          nonFinite: Number.NaN,
          nested: { value: 4 },
        },
      },
      () => "",
    );

    expect(extracted).toEqual({
      metrics: [{ key: "valid", label: "Valid", value: "12" }],
      rawValues: {
        timestamp: "2026-12-18T08:00:00Z",
        valid: 12,
        empty: "  ",
      },
      timestamp: "2026-12-18T08:00:00Z",
    });
  });

  it("computes deterministic daily collection indices", () => {
    const day1 = new Date(2026, 11, 18);
    const day2 = new Date(2026, 11, 19);
    expect(getDailyCollectionIndex(5, day1)).toBe(getDailyCollectionIndex(5, day1));
    expect(getDailyCollectionIndex(5, day2)).not.toBe(
      getDailyCollectionIndex(5, day1),
    );
    expect(getDailyCollectionIndex(0, day1)).toBe(0);
  });

  it("interpolates count, config scalars, and live response values in templates", () => {
    const widget = {
      config: {
        place: "Harbor",
        entries: [{ id: "1" }, { id: "2" }, { id: "3" }],
      },
    };
    expect(
      interpolateAddonTemplate("{{count}} saved items for {{place}}", widget),
    ).toBe("3 saved items for Harbor");
    expect(
      interpolateAddonTemplate("Value: {{score}} {{missing}}", widget, {
        score: 91,
      }),
    ).toBe("Value: 91");
  });

  it("extracts readable non-technical scalar config entries", () => {
    const entries = extractAddonScalarConfigEntries(
      {
        endpoint: "https://api.example.com",
        refreshIntervalMinutes: 30,
        latitude: 30,
        longitude: 31,
        cadence: "daily",
      },
      (key) => (key === "cadence" ? "Cadence" : ""),
    );
    expect(entries).toEqual([
      { key: "cadence", label: "Cadence", value: "daily" },
    ]);
  });

  it("resolves normalized screen routes and localized action labels", () => {
    expect(resolveAddonActionRoute("home")).toBe("/(auth)/(tabs)/(home)");
    expect(resolveAddonActionRoute("achivements")).toBe(
      "/(auth)/(tabs)/(achievements)",
    );
    expect(resolveAddonActionRoute("addons_store")).toBe("/addonsStore");
    expect(resolveAddonActionRoute("meal_history")).toBe(
      "/(auth)/(tabs)/(home)/mealHistory",
    );
    expect(resolveAddonActionRoute("unknown_screen")).toBeUndefined();

    expect(
      resolveAddonActionLabel(
        { type: "refresh", labelKey: "actions.reload" },
        (k) => (k === "actions.reload" ? "Reload Now" : ""),
        (k) => k,
      ),
    ).toBe("Reload Now");
    expect(
      resolveAddonActionLabel(
        { type: "open_url", url: "https://example.com" },
        () => "",
        (k) => (k === "customization.addonRuntime.openLink" ? "Open link" : k),
      ),
    ).toBe("Open link");
  });
});
