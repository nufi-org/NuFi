import Ionicons from "@expo/vector-icons/Ionicons";
import { FontDisplay, useFonts } from "expo-font";
import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "nativewind";
import React, { useEffect, useMemo, type ComponentProps, type ReactNode } from "react";
import { View } from "react-native";
import {
  configureReanimatedLogger,
  ReanimatedLogLevel,
} from "react-native-reanimated";
import "../../global.css";
import RouteOriginTracker from "../components/RouteOriginTracker";
import SecureUserVaultGate from "../components/SecureUserVaultGate";
import StackHeaderBackButton from "../components/StackHeaderBackButton";
import WebAlertProvider from "../components/WebAlertProvider";
import { DarkTheme, LightTheme } from "../constants/Colors";
import { EntryTimestampProvider } from "../context/EntryTimestampContext";
import { LanguageProvider } from "../i18n/LanguageProvider";
import { ModesProvider } from "../modes/ModeProvider";
import { QueryProvider } from "../query/QueryProvider";
import Storage from "../storage";
import { scheduleAfterInteractions } from "../utils/performance/scheduling";

configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false,
});

type StackScreenConfig = ComponentProps<typeof Stack.Screen>;
type StackOptions = ComponentProps<typeof Stack>["screenOptions"];
type BackButtonProps = ComponentProps<typeof StackHeaderBackButton>;

const ROOT_STACK_SCREENS: StackScreenConfig[] = [
  { name: "index", options: { headerShown: false } },
  { name: "login", options: { headerShown: false } },
  { name: "register", options: { headerShown: false } },
  { name: "onboarding", options: { headerShown: false } },
  { name: "camera", options: { presentation: "modal" } },
  {
    name: "photoUpload",
    options: { presentation: "modal", gestureEnabled: false },
  },
  {
    name: "components",
    options: {
      headerShown: true,
      headerTitle: "",
      gestureEnabled: false,
      headerBackVisible: false,
      headerLeft: () => null,
    },
  },
  {
    name: "addonsStore",
    options: { headerShown: true, headerTitle: "", gestureEnabled: true },
  },
  {
    name: "customization/index",
    options: { headerShown: true, headerTitle: "" },
  },
  {
    name: "customization/editor",
    options: { headerShown: true, headerTitle: "" },
  },
  {
    name: "dataAndLayout",
    options: { headerShown: true, headerTitle: "" },
  },
  {
    name: "favorites",
    options: { headerShown: true, headerTitle: "" },
  },
  {
    name: "customBuilder",
    options: { headerShown: true, headerTitle: "" },
  },
  {
    name: "modes",
    options: { headerShown: true, headerTitle: "" },
  },
];

const renderStackHeaderLeft = (props: BackButtonProps) => (
  <StackHeaderBackButton {...props} />
);

const buildRootStackScreenOptions = (isDark: boolean): StackOptions => {
  const backgroundColor = isDark ? "#000000" : "#ffffff";
  const foregroundColor = isDark ? "#ffffff" : "#000000";

  return {
    navigationBarColor: backgroundColor,
    headerShown: false,
    headerShadowVisible: false,
    headerStyle: { backgroundColor },
    headerTintColor: foregroundColor,
    headerLeft: renderStackHeaderLeft,
    contentStyle: { backgroundColor },
  };
};

const useRootThemeSync = () => {
  const { colorScheme, setColorScheme } = useColorScheme();
  const [, fontError] = useFonts({
    ionicons: {
      uri: Ionicons.font.ionicons,
      display: FontDisplay.SWAP,
    },
  });

  useEffect(() => {
    const savedScheme = Storage.getItem("COLOR_SCHEME");
    if (savedScheme !== "dark" && savedScheme !== "light") {
      return;
    }
    setColorScheme(savedScheme);
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", savedScheme === "dark");
    }
  }, [setColorScheme]);

  useEffect(() => {
    if (fontError && __DEV__) {
      console.warn("Failed to preload icon fonts:", fontError);
    }
  }, [fontError]);

  return { isDark: colorScheme === "dark" };
};

const AppProviders = ({ children }: { children: ReactNode }) => (
  <LanguageProvider>
    <QueryProvider>
      <WebAlertProvider>
        <EntryTimestampProvider>
          <ModesProvider>
            <SecureUserVaultGate>{children}</SecureUserVaultGate>
          </ModesProvider>
        </EntryTimestampProvider>
      </WebAlertProvider>
    </QueryProvider>
  </LanguageProvider>
);

const InitialLayout = () => {
  const { isDark } = useRootThemeSync();
  useEffect(() => {
    let cancelled = false;
    const cancelIdle = scheduleAfterInteractions(() => {
      if (cancelled) return;
      void import("../screens/dataManagement/vault")
        .then(({ pruneExpiredVaultBatches }) => {
          if (cancelled) return;
          pruneExpiredVaultBatches();
        })
        .catch((error: unknown) => {
          if (__DEV__) {
            console.warn("Failed to prune expired data recovery batches:", error);
          }
        });
    });
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, []);
  const backgroundColor = isDark ? "#000000" : "#ffffff";
  const screenOptions = useMemo(
    () => buildRootStackScreenOptions(isDark),
    [isDark],
  );

  return (
    <AppProviders>
      <View style={{ flex: 1, backgroundColor }}>
        <ThemeProvider value={isDark ? DarkTheme : LightTheme}>
          <RouteOriginTracker />
          <StatusBar style={isDark ? "light" : "dark"} />
          <Stack screenOptions={screenOptions}>
            {ROOT_STACK_SCREENS.map((screen) => (
              <Stack.Screen
                key={screen.name}
                name={screen.name}
                options={screen.options}
              />
            ))}
          </Stack>
        </ThemeProvider>
      </View>
    </AppProviders>
  );
};

export default InitialLayout;
