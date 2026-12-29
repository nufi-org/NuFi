import i18n from "i18next";
import type { i18n as I18nInstance, TOptions } from "i18next";
import { useTranslation } from "react-i18next";
import type { InstalledAddon } from "../utils/addonManager";

type TranslationObject = Record<string, unknown>;

const isRecord = (value: unknown): value is TranslationObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isSafeResourceKey = (key: string) =>
  key !== "__proto__" && key !== "constructor" && key !== "prototype";

const normalizeLanguage = (language: string) =>
  language.toLowerCase().split("-")[0];

export const getAddonTranslationKey = (addonId: string) =>
  addonId.replace(/[^A-Za-z0-9_-]/g, "_");

const deepMerge = (
  target: TranslationObject,
  source: TranslationObject,
): TranslationObject => {
  const merged: TranslationObject = { ...target };
  Object.entries(source).forEach(([key, value]) => {
    if (!isSafeResourceKey(key)) return;
    if (isRecord(value)) {
      merged[key] = deepMerge(isRecord(merged[key]) ? merged[key] : {}, value);
    } else if (Array.isArray(value)) {
      merged[key] = value.map((item) =>
        isRecord(item) ? deepMerge({}, item) : item,
      );
    } else {
      merged[key] = value;
    }
  });
  return merged;
};

const normalizeAddonTranslation = (
  addonId: string,
  value: unknown,
): TranslationObject | undefined => {
  if (!isRecord(value)) return undefined;
  const key = getAddonTranslationKey(addonId);
  return isRecord(value[key]) ? value[key] : value;
};

const getAvailableLanguages = (
  i18next: I18nInstance,
  installed: Record<string, InstalledAddon>,
) => {
  const languages = new Set(["en"]);
  const supportedLanguages = i18next.options.supportedLngs;

  if (Array.isArray(supportedLanguages)) {
    supportedLanguages.forEach((language) => {
      if (language !== "cimode") {
        languages.add(normalizeLanguage(language));
      }
    });
  }

  Object.entries(installed).forEach(([addonId, status]) => {
    try {
      const translations = status.addon?.translations;
      if (!isRecord(translations)) return;
      Object.keys(translations).forEach((language) => {
        if (language !== "cimode") {
          languages.add(normalizeLanguage(language));
        }
      });
    } catch (error) {
      console.warn(`Could not discover languages for addon ${addonId}:`, error);
    }
  });

  return languages;
};

const mergeLocalizedAddonTranslations = ({
  addonId,
  addonKey,
  translations,
  resourcesByLanguage,
}: {
  addonId: string;
  addonKey: string;
  translations: TranslationObject;
  resourcesByLanguage: Record<string, TranslationObject>;
}): void => {
  Object.entries(translations).forEach(([rawLanguage, localizedValue]) => {
    try {
      const language = normalizeLanguage(rawLanguage);
      const localizedAddon = normalizeAddonTranslation(addonId, localizedValue);
      if (!localizedAddon) {
        throw new Error("INVALID_ADDON_TRANSLATIONS");
      }
      resourcesByLanguage[language] = deepMerge(
        resourcesByLanguage[language] ?? {},
        { [addonKey]: localizedAddon },
      );
    } catch (error) {
      console.warn(
        `Could not merge ${rawLanguage} translations for addon ${addonId}:`,
        error,
      );
    }
  });
};

const collectInstalledAddonTranslations = (
  installed: Record<string, InstalledAddon>,
): Record<string, TranslationObject> => {
  const resourcesByLanguage: Record<string, TranslationObject> = {};
  Object.entries(installed).forEach(([addonId, status]) => {
    try {
      if (!status.installed || !status.addon) return;
      const translations = status.addon.translations;
      if (!isRecord(translations)) {
        throw new Error("INVALID_ADDON_TRANSLATIONS");
      }
      mergeLocalizedAddonTranslations({
        addonId,
        addonKey: getAddonTranslationKey(addonId),
        translations,
        resourcesByLanguage,
      });
    } catch (error) {
      console.warn(`Could not merge translations for addon ${addonId}:`, error);
    }
  });
  return resourcesByLanguage;
};

const injectAddonBundle = ({
  i18next,
  language,
  englishBundle,
  resourcesByLanguage,
}: {
  i18next: I18nInstance;
  language: string;
  englishBundle: TranslationObject;
  resourcesByLanguage: Record<string, TranslationObject>;
}): void => {
  try {
    const languageBundle = deepMerge(
      englishBundle,
      resourcesByLanguage[normalizeLanguage(language)] ?? {},
    );
    if (i18next.hasResourceBundle(language, "addons")) {
      i18next.removeResourceBundle(language, "addons");
    }
    i18next.addResourceBundle(language, "addons", languageBundle, false, true);
    const resourceStore = i18next.store as {
      emit?: (event: string, ...args: unknown[]) => void;
    };
    resourceStore?.emit?.("added", language, "addons");
  } catch (error) {
    console.warn(
      `Could not inject addon translations for language ${language}:`,
      error,
    );
  }
};

export const syncAddonTranslations = (
  installed: Record<string, InstalledAddon>,
  i18next: I18nInstance = i18n,
) => {
  if (!i18next.isInitialized) return;
  const resourcesByLanguage = collectInstalledAddonTranslations(installed);
  const languages = getAvailableLanguages(i18next, installed);
  Object.keys(i18next.store.data).forEach((language) => languages.add(language));
  const englishBundle = resourcesByLanguage.en ?? {};
  languages.forEach((language) =>
    injectAddonBundle({ i18next, language, englishBundle, resourcesByLanguage }),
  );
};

export const useAddonTranslator = (addonId: string) => {
  const keyPrefix = getAddonTranslationKey(addonId);
  const {
    t,
    i18n: activeI18n,
    ready,
  } = useTranslation("addons", {
    keyPrefix,
  });

  const translate = (key: string, options?: TOptions) =>
    String(
      t(key, {
        ...options,
        defaultValue: options?.defaultValue ?? "",
      }),
    );

  const getRaw = (key: string): unknown => {
    const fullKey = `${keyPrefix}.${key}`;
    if (!activeI18n.exists(fullKey, { ns: "addons" })) {
      return undefined;
    }
    return activeI18n.t(fullKey, {
      ns: "addons",
      returnObjects: true,
    });
  };

  return { t: translate, getRaw, i18n: activeI18n, ready };
};
