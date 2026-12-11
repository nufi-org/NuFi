import { createInstance } from "i18next";
import type { AddonDefinition, InstalledAddon } from "../utils/addonManager";
import {
  getAddonTranslationKey,
  syncAddonTranslations,
} from "./addonTranslations";

const makeInstalledAddon = (
  id: string,
  translations: Record<string, unknown>,
): InstalledAddon => ({
  installed: true,
  localUri: `file:///addons/${id}.json`,
  addon: {
    schemaVersion: 1,
    id,
    version: "1.0.0",
    type: "widget",
    requiresNetwork: false,
    translations: translations as unknown as AddonDefinition["translations"],
    config: {},
  },
});

describe("installed addon translations", () => {
  it("uses safe addon keys and merges missing locale keys from English", async () => {
    const instance = createInstance();
    await instance.init({
      resources: { en: { translation: {} }, ar: { translation: {} } },
      lng: "ar",
      fallbackLng: "en",
      supportedLngs: ["en", "ar"],
    });

    expect(getAddonTranslationKey("weather.current")).toBe("weather_current");
    syncAddonTranslations(
      {
        "weather.current": makeInstalledAddon("weather.current", {
          en: {
            weather_current: {
              title: "Current weather",
              greeting: "Hello {{city}}",
            },
          },
          ar: { weather_current: { title: "الطقس الحالي" } },
          fr: { weather_current: { title: "Météo actuelle" } },
        }),
      },
      instance,
    );

    expect(
      instance.t("weather_current.title", { lng: "ar", ns: "addons" }),
    ).toBe("الطقس الحالي");
    expect(
      instance.t("weather_current.greeting", {
        lng: "ar",
        ns: "addons",
        city: "Cairo",
      }),
    ).toBe("Hello Cairo");
    expect(instance.getResource("fr", "addons", "weather_current.title")).toBe(
      "Météo actuelle",
    );
  });

  it("removes stale keys when rebuilding the namespace after uninstall", async () => {
    const instance = createInstance();
    await instance.init({
      resources: { en: { translation: {} } },
      lng: "en",
      fallbackLng: "en",
      supportedLngs: ["en"],
    });
    syncAddonTranslations(
      {
        "quote.daily": makeInstalledAddon("quote.daily", {
          en: { quote_daily: { title: "Quote" } },
        }),
      },
      instance,
    );
    expect(instance.getResource("en", "addons", "quote_daily.title")).toBe(
      "Quote",
    );

    syncAddonTranslations({}, instance);

    expect(
      instance.getResource("en", "addons", "quote_daily.title"),
    ).toBeUndefined();
  });
});
