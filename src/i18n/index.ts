import { initReactI18next } from "react-i18next";
import i18n from "i18next";
import * as Localization from "expo-localization";
import en from "./locales/en";
import ar from "./locales/ar";
import "intl-pluralrules";
import Storage from "../storage";
import { useState, useEffect } from "react";
import { I18nManager } from "react-native";

export const LANGUAGES = [
  { name: "English", originalName: "English", code: "en" },
  { name: "Arabic", originalName: "العربية", code: "ar" },
];

const resources = {
  en: { translation: en },
  ar: { translation: ar },
};

const supportedLanguageCodes = LANGUAGES.map((l) => l.code);

export const resolveLanguageCode = (languageCode?: string | null) => {
  const normalizedCode = languageCode?.toLowerCase().split("-")[0];
  return normalizedCode && supportedLanguageCodes.includes(normalizedCode)
    ? normalizedCode
    : undefined;
};

// eslint-disable-next-line import/no-named-as-default-member -- Use the configured i18next singleton.
export const translateText = (key: string): string => String(i18n.t(key));

const savedLanguage = Storage.getItem("LANGUAGE_CODE");
const deviceLanguage = Localization.getLocales()[0]?.languageCode;
const initialLanguage =
  resolveLanguageCode(savedLanguage) ??
  resolveLanguageCode(deviceLanguage) ??
  "en";

I18nManager.allowRTL(true);
I18nManager.forceRTL(initialLanguage === "ar");

// eslint-disable-next-line import/no-named-as-default-member -- Configure the singleton used by react-i18next.
i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage,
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

export const changeLanguage = async (languageCode: string) => {
  const supportedLanguage = resolveLanguageCode(languageCode);
  if (!supportedLanguage) {
    throw new Error(`Unsupported language: ${languageCode}`);
  }

  I18nManager.forceRTL(supportedLanguage === "ar");
  // eslint-disable-next-line import/no-named-as-default-member -- Change language on the configured singleton.
  await i18n.changeLanguage(supportedLanguage);
  Storage.setItem("LANGUAGE_CODE", supportedLanguage);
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
