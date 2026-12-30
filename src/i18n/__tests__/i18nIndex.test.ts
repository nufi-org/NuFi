import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import * as Localization from "expo-localization";
import { I18nManager } from "react-native";
import Storage from "@/src/storage";
import { getInstalledAddons } from "@/src/utils/addonManager";
import { syncAddonTranslations } from "@/src/i18n/addonTranslations";
import i18n, {
  changeLanguage,
  detectDeviceLanguage,
  resolveLanguageCode,
  translateText,
  useSelectedLanguage,
} from "../index";

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => undefined),
    setItem: jest.fn(),
  },
}));

jest.mock("expo-localization", () => ({
  getLocales: jest.fn(() => []),
}));

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledAddons: jest.fn(() => Promise.resolve([])),
}));

jest.mock("@/src/i18n/addonTranslations", () => ({
  syncAddonTranslations: jest.fn(),
}));

const setNavigator = (value: unknown) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value,
  });
  return () => {
    if (original) {
      Object.defineProperty(globalThis, "navigator", original);
    } else {
      delete (globalThis as { navigator?: unknown }).navigator;
    }
  };
};

describe("i18n core module", () => {
  beforeEach(() => {
    jest.mocked(Storage.setItem).mockClear();
    jest.mocked(Localization.getLocales).mockReturnValue([] as never);
    jest.mocked(getInstalledAddons).mockResolvedValue({});
  });

  afterEach(async () => {
    await changeLanguage("en", false);
  });

  it("normalizes supported language codes and rejects unsupported ones", () => {
    expect(resolveLanguageCode("EN-us")).toBe("en");
    expect(resolveLanguageCode("ar-EG")).toBe("ar");
    expect(resolveLanguageCode("ar")).toBe("ar");
    expect(resolveLanguageCode("fr-FR")).toBeUndefined();
    expect(resolveLanguageCode("")).toBeUndefined();
    expect(resolveLanguageCode(null)).toBeUndefined();
    expect(resolveLanguageCode(undefined)).toBeUndefined();
  });

  it("syncs installed addon translations after initialization", async () => {
    for (
      let attempt = 0;
      attempt < 50 && !jest.mocked(syncAddonTranslations).mock.calls.length;
      attempt += 1
    ) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(getInstalledAddons).toHaveBeenCalled();
    expect(syncAddonTranslations).toHaveBeenCalledWith([]);
  });

  it("detects language from device locales before falling back to browser languages", () => {
    jest.mocked(Localization.getLocales).mockReturnValue([
      { languageCode: "fr", languageTag: "fr-FR" },
      { languageCode: "zz", languageTag: "ar-SA" },
    ] as never);
    expect(detectDeviceLanguage()).toBe("ar");

    jest.mocked(Localization.getLocales).mockReturnValue([
      { languageCode: "en", languageTag: "en-US" },
    ] as never);
    expect(detectDeviceLanguage()).toBe("en");
  });

  it("falls back to browser language lists, then navigator.language, then English", () => {
    jest.mocked(Localization.getLocales).mockImplementation(() => {
      throw new Error("localization unavailable");
    });
    let restore = setNavigator({
      languages: ["fr-FR", "ar-EG"],
      language: "en-US",
    });
    try {
      expect(detectDeviceLanguage()).toBe("ar");
      restore();

      restore = setNavigator({ languages: "not-an-array", language: "en-GB" });
      expect(detectDeviceLanguage()).toBe("en");
      restore();

      restore = setNavigator({ languages: ["fr"], language: "de-DE" });
      expect(detectDeviceLanguage()).toBe("en");
      restore();

      restore = setNavigator(undefined);
      expect(detectDeviceLanguage()).toBe("en");
    } finally {
      restore();
    }
  });

  it("translates keys through the configured i18next singleton", () => {
    i18n.addResource("en", "translation", "__test_greeting__", "Hello");
    i18n.addResource("ar", "translation", "__test_greeting__", "مرحبا");
    expect(translateText("__test_greeting__")).toBe("Hello");
  });

  it("changes language, updates RTL direction, and persists only when requested", async () => {
    const forceRtlSpy = jest.spyOn(I18nManager, "forceRTL");
    try {
      await changeLanguage("ar");
      expect(i18n.language).toBe("ar");
      expect(forceRtlSpy).toHaveBeenCalledWith(true);
      expect(Storage.setItem).toHaveBeenCalledWith("LANGUAGE_CODE", "ar");

      jest.mocked(Storage.setItem).mockClear();
      await changeLanguage("EN-us", false);
      expect(i18n.language).toBe("en");
      expect(forceRtlSpy).toHaveBeenLastCalledWith(false);
      expect(Storage.setItem).not.toHaveBeenCalled();

      await expect(changeLanguage("fr")).rejects.toThrow(
        "Unsupported language: fr",
      );
    } finally {
      forceRtlSpy.mockRestore();
    }
  });

  it("tracks languageChanged events in useSelectedLanguage and unsubscribes on unmount", async () => {
    const onSpy = jest.spyOn(i18n, "on");
    const offSpy = jest.spyOn(i18n, "off");
    let selected = "";
    const Harness = () => {
      selected = useSelectedLanguage();
      return null;
    };
    let renderer!: TestRenderer.ReactTestRenderer;
    let unmounted = false;
    act(() => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    try {
      expect(selected).toBe("en");
      await act(async () => {
        await changeLanguage("ar", false);
      });
      expect(selected).toBe("ar");
      act(() => {
        i18n.emit("languageChanged", "en");
      });
      expect(selected).toBe("en");
      act(() => {
        renderer.unmount();
      });
      unmounted = true;
      expect(offSpy).toHaveBeenCalledWith(
        "languageChanged",
        expect.any(Function),
      );
    } finally {
      if (!unmounted) {
        act(() => renderer.unmount());
      }
      onSpy.mockRestore();
      offSpy.mockRestore();
    }
  });
});
