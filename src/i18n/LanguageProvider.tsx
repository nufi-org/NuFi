import React, { useEffect, useState } from "react";
import * as Localization from "expo-localization";
import Storage from "../storage";
import i18n, { resolveLanguageCode } from "./index";
import { I18nextProvider } from "react-i18next";
import { View } from "react-native";
import { useSelectedLanguage } from "./index";

interface LanguageProviderProps {
  children: React.ReactNode;
}

function LanguageDirection({ children }: LanguageProviderProps) {
  const selectedLanguage = useSelectedLanguage();
  const direction = selectedLanguage.toLowerCase().startsWith("ar") ? "rtl" : "ltr";

  return <View style={{ flex: 1, direction }}>{children}</View>;
}

export function LanguageProvider({ children }: LanguageProviderProps) {
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    const initializeLanguage = async () => {
      try {
        const savedLanguage = Storage.getItem("LANGUAGE_CODE");
        const systemLanguage = Localization.getLocales();
        const languageToUse =
          resolveLanguageCode(savedLanguage) ??
          resolveLanguageCode(systemLanguage[0]?.languageCode) ??
          "en";

        await i18n.changeLanguage(languageToUse);

        setIsInitialized(true);
      } catch (error) {
        console.error("Error initializing language:", error);
        await i18n.changeLanguage("en");
        setIsInitialized(true);
      }
    };

    initializeLanguage();
  }, []);

  if (!isInitialized) {
    return null;
  }

  return (
    <I18nextProvider i18n={i18n}>
      <LanguageDirection>{children}</LanguageDirection>
    </I18nextProvider>
  );
}
