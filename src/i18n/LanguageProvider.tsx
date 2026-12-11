import React, { useEffect, useState } from "react";
import Storage from "../storage";
import i18n, {
  changeLanguage,
  detectDeviceLanguage,
  resolveLanguageCode,
  useSelectedLanguage,
} from "./index";
import { I18nextProvider } from "react-i18next";
import { AppState, Platform, View } from "react-native";

interface LanguageProviderProps {
  children: React.ReactNode;
}

function LanguageDirection({ children }: LanguageProviderProps) {
  const selectedLanguage = useSelectedLanguage();
  const direction = selectedLanguage.toLowerCase().startsWith("ar")
    ? "rtl"
    : "ltr";

  return <View style={{ flex: 1, direction }}>{children}</View>;
}

export function LanguageProvider({ children }: LanguageProviderProps) {
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    const syncWithDeviceLanguage = async () => {
      try {
        const savedLanguage = resolveLanguageCode(
          Storage.getItem("LANGUAGE_CODE"),
        );
        const languageToUse = savedLanguage ?? detectDeviceLanguage();

        await changeLanguage(languageToUse, false);
        setIsInitialized(true);
      } catch (error) {
        console.error("Error initializing language:", error);
        await changeLanguage("en", false);
        setIsInitialized(true);
      }
    };

    void syncWithDeviceLanguage();

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && !Storage.getItem("LANGUAGE_CODE")) {
        void changeLanguage(detectDeviceLanguage(), false);
      }
    });

    const handleWebLanguageChange = () => {
      if (!Storage.getItem("LANGUAGE_CODE")) {
        void changeLanguage(detectDeviceLanguage(), false);
      }
    };

    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      typeof window.addEventListener === "function"
    ) {
      window.addEventListener("languagechange", handleWebLanguageChange);
    }

    return () => {
      appStateSubscription.remove();
      if (
        Platform.OS === "web" &&
        typeof window !== "undefined" &&
        typeof window.removeEventListener === "function"
      ) {
        window.removeEventListener("languagechange", handleWebLanguageChange);
      }
    };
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
