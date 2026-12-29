import { initReactI18next } from "react-i18next";
import i18n from "i18next";
import * as Localization from "expo-localization";
import en from "./locales/en";
import ar from "./locales/ar";
import "intl-pluralrules";
import Storage from "../storage";
import { useState, useEffect } from "react";
import { I18nManager } from "react-native";
import { getInstalledAddons } from "../utils/addonManager";
import { syncAddonTranslations } from "./addonTranslations";

export const LANGUAGES = [
  { name: "English", originalName: "English", code: "en" },
  { name: "Arabic", originalName: "العربية", code: "ar" },
];

const resources = {
  en: { translation: en, addons: {} },
  ar: { translation: ar, addons: {} },
};

const supportedLanguageCodes = LANGUAGES.map((l) => l.code);

export const resolveLanguageCode = (languageCode?: string | null) => {
  const normalizedCode = languageCode?.toLowerCase().split("-")[0];
  return normalizedCode && supportedLanguageCodes.includes(normalizedCode)
    ? normalizedCode
    : undefined;
};

function resolveLocaleLanguage(): string | undefined {
  try {
    for (const locale of Localization.getLocales()) {
      const resolved =
        resolveLanguageCode(locale.languageCode) ??
        resolveLanguageCode(locale.languageTag);
      if (resolved) return resolved;
    }
  } catch {
    // Fallback to browser or default locale
  }
  return undefined;
}

function resolveBrowserLanguage(): string | undefined {
  if (typeof navigator === "undefined") return undefined;
  const browserLanguages = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ];
  for (const lang of browserLanguages) {
    const resolved = resolveLanguageCode(lang);
    if (resolved) return resolved;
  }
  return undefined;
}

export const detectDeviceLanguage = (): string =>
  resolveLocaleLanguage() ?? resolveBrowserLanguage() ?? "en";

// eslint-disable-next-line import/no-named-as-default-member -- Use the configured i18next singleton.
export const translateText = (key: string): string => String(i18n.t(key));

const savedLanguage = Storage.getItem("LANGUAGE_CODE");
const initialLanguage =
  resolveLanguageCode(savedLanguage) ?? detectDeviceLanguage();

I18nManager.allowRTL(true);
I18nManager.forceRTL(initialLanguage === "ar");

// eslint-disable-next-line import/no-named-as-default-member -- Configure the singleton used by react-i18next.
const initializedI18n = i18n.use(initReactI18next).init({
  resources,
  ns: ["translation", "addons"],
  defaultNS: "translation",
  lng: initialLanguage,
  supportedLngs: supportedLanguageCodes,
  fallbackLng: "en",
  react: {
    useSuspense: false,
    bindI18n: "languageChanged loaded",
    bindI18nStore: "added removed",
    transEmptyNodeValue: "",
  },
  interpolation: {
    escapeValue: false,
  },
  debug: false,
});

void initializedI18n
  .then(() => getInstalledAddons())
  .then((installed) => syncAddonTranslations(installed))
  .catch((error) => {
    console.warn("Could not load installed addon translations:", error);
  });

export const changeLanguage = async (languageCode: string, persist = true) => {
  const supportedLanguage = resolveLanguageCode(languageCode);
  if (!supportedLanguage) {
    throw new Error(`Unsupported language: ${languageCode}`);
  }

  I18nManager.forceRTL(supportedLanguage === "ar");
  // eslint-disable-next-line import/no-named-as-default-member -- Change language on the configured singleton.
  await i18n.changeLanguage(supportedLanguage);
  if (persist) {
    Storage.setItem("LANGUAGE_CODE", supportedLanguage);
  }
};

export const useSelectedLanguage = () => {
  const [selectedLanguage, setSelectedLanguage] = useState(i18n.language);

  useEffect(() => {
    const handleLanguageChanged = (lng: string) => {
      setSelectedLanguage(lng);
    };

    i18n.on("languageChanged", handleLanguageChanged);

    return () => {
      i18n.off("languageChanged", handleLanguageChanged);
    };
  }, []);

  return selectedLanguage;
};

export default i18n;
