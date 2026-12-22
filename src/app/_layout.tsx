import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { Stack, ThemeProvider } from "expo-router";
import { useColorScheme } from "nativewind";
import "../../global.css";
import { DarkTheme, LightTheme } from "../constants/Colors";
import { QueryProvider } from "../query/QueryProvider";
import SecureUserVaultGate from "../components/SecureUserVaultGate";
import WebAlertProvider from "../components/WebAlertProvider";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { LanguageProvider } from "../i18n/LanguageProvider";
import Storage from "../storage";
import { View } from "react-native";
import StackHeaderBackButton from "../components/StackHeaderBackButton";
import RouteOriginTracker from "../components/RouteOriginTracker";
import { EntryTimestampProvider } from "../context/EntryTimestampContext";
import {
  configureReanimatedLogger,
  ReanimatedLogLevel,
} from "react-native-reanimated";

configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false,
});

const InitialLayout = () => {
  const { colorScheme, setColorScheme } = useColorScheme();
  const [, fontError] = useFonts({
    ...Ionicons.font,
    ...MaterialIcons.font,
  });

  useEffect(() => {
    const savedScheme = Storage.getItem("COLOR_SCHEME");
    if (savedScheme === "dark" || savedScheme === "light") {
      setColorScheme(savedScheme);
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle(
          "dark",
          savedScheme === "dark",
        );
      }
    }
  }, [setColorScheme]);

  useEffect(() => {
    if (fontError && __DEV__) {
      console.warn("Failed to preload icon fonts:", fontError);
    }
  }, [fontError]);

  const isDark = colorScheme === "dark";
  const currentTheme = isDark ? DarkTheme : LightTheme;
  const statusBarStyle = isDark ? "light" : "dark";

  const appContent = (
    <View style={{ flex: 1, backgroundColor: isDark ? "#000000" : "#ffffff" }}>
      <ThemeProvider value={currentTheme}>
        <RouteOriginTracker />
        <StatusBar style={statusBarStyle} />
        <Stack
          screenOptions={{
            navigationBarColor: isDark ? "#000000" : "#ffffff",
            headerShown: false,
            headerShadowVisible: false,
            headerStyle: {
              backgroundColor: isDark ? "#000000" : "#ffffff",
            },
            headerTintColor: isDark ? "#ffffff" : "#000000",
            headerLeft: (props) => <StackHeaderBackButton {...props} />,
            contentStyle: {
              backgroundColor: isDark ? "#000000" : "#ffffff",
            },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="register" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
          <Stack.Screen
            name="camera"
            options={{
              presentation: "modal",
            }}
          />
          <Stack.Screen
            name="photoUpload"
            options={{
              presentation: "modal",
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="components"
            options={{
              headerShown: true,
              headerTitle: "",
              gestureEnabled: false,
              headerBackVisible: false,
              headerLeft: () => null,
            }}
          />
          <Stack.Screen
            name="addonsStore"
            options={{
              headerShown: true,
              headerTitle: "",
              gestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="customization/index"
            options={{
              headerShown: true,
              headerTitle: "",
            }}
          />
          <Stack.Screen
            name="customization/editor"
            options={{
              headerShown: true,
              headerTitle: "",
            }}
          />
        </Stack>
      </ThemeProvider>
    </View>
  );

  return (
    <LanguageProvider>
      <QueryProvider>
        <WebAlertProvider>
          <EntryTimestampProvider>
            <SecureUserVaultGate>{appContent}</SecureUserVaultGate>
          </EntryTimestampProvider>
        </WebAlertProvider>
      </QueryProvider>
    </LanguageProvider>
  );
};

export default InitialLayout;
