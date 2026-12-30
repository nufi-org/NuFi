import React, { useEffect, useState } from "react";
import Storage from "../storage";
import i18n, {
  changeLanguage,
  detectDeviceLanguage,
  resolveLanguageCode,
  useSelectedLanguage,
} from "./index";
import { I18nextProvider } from "react-i18next";
import { LocaleProvider } from "expo-router";
import { Platform, View } from "react-native";
import { AppShellSkeleton } from "../components/shared/AppShellSkeleton";
import { subscribeAppResume } from "../utils/performance/resumeGuard";

interface LanguageProviderProps {
  children: React.ReactNode;
}

function LanguageDirection({ children }: LanguageProviderProps) {
  const selectedLanguage = useSelectedLanguage();
  const isArabic = selectedLanguage.toLowerCase().startsWith("ar");
  const direction = isArabic ? "rtl" : "ltr";

  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.documentElement.dir = direction;
      document.documentElement.lang = isArabic ? "ar" : "en";
    }
  }, [direction, isArabic]);

  return (
    <LocaleProvider direction={direction}>
      <View style={{ flex: 1, direction }}>{children}</View>
    </LocaleProvider>
  );
}

const LANGUAGE_STORAGE_KEY = "LANGUAGE_CODE";

const getWebWindow = (): Window | null => {
  if (Platform.OS !== "web") return null;
  if (typeof window === "undefined") return null;
  return window;
};

const syncLanguageFromDeviceWhenUnset = (): void => {
  if (Storage.getItem(LANGUAGE_STORAGE_KEY)) return;
  void changeLanguage(detectDeviceLanguage(), false);
};

const initializeLanguage = async (
  onInitialized: () => void,
): Promise<void> => {
  try {
    const savedLanguage = resolveLanguageCode(Storage.getItem(LANGUAGE_STORAGE_KEY));
    const languageToUse = savedLanguage ?? detectDeviceLanguage();
    await changeLanguage(languageToUse, false);
  } catch (error) {
    console.error("Error initializing language:", error);
    await changeLanguage("en", false);
  }
  onInitialized();
};

export function LanguageProvider({ children }: LanguageProviderProps) {
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    void initializeLanguage(() => setIsInitialized(true));
    const appStateSubscription = subscribeAppResume(
      syncLanguageFromDeviceWhenUnset,
    );

    const webWindow = getWebWindow();
    const canListen =
      webWindow !== null &&
      typeof webWindow.addEventListener === "function";
    if (canListen) {
      webWindow.addEventListener("languagechange", syncLanguageFromDeviceWhenUnset, {
        passive: true,
      });
    }

    return () => {
      appStateSubscription();
      const canUnlisten =
        webWindow !== null &&
        typeof webWindow.removeEventListener === "function";
      if (canUnlisten) {
        webWindow.removeEventListener(
          "languagechange",
          syncLanguageFromDeviceWhenUnset,
        );
      }
    };
  }, []);

  if (!isInitialized) {
    return <AppShellSkeleton />;
  }

  return (
    <I18nextProvider i18n={i18n}>
      <LanguageDirection>{children}</LanguageDirection>
    </I18nextProvider>
  );
}
