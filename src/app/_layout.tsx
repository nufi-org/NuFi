import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { Stack, ThemeProvider } from "expo-router";
import { useColorScheme } from "nativewind";
import "../../global.css";
import { DarkTheme, LightTheme } from "../constants/Colors";
import { QueryProvider } from "../query/QueryProvider";
import SecureUserVaultGate from "../components/SecureUserVaultGate";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { LanguageProvider } from "../i18n/LanguageProvider";
import { View } from "react-native";
import {
  configureReanimatedLogger,
  ReanimatedLogLevel,
} from "react-native-reanimated";

configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false,
});

const InitialLayout = () => {
  const { colorScheme } = useColorScheme();
  const [, fontError] = useFonts({
    ...Ionicons.font,
    ...MaterialIcons.font,
  });

  useEffect(() => {
    if (fontError && __DEV__) {
      console.warn("Failed to preload icon fonts:", fontError);
    }
  }, [fontError]);

  const currentTheme = colorScheme === "dark" ? DarkTheme : LightTheme;
  const statusBarStyle = colorScheme === "dark" ? "light" : "dark";

  const appContent = (
    <View style={{ flex: 1 }}>
      <ThemeProvider value={currentTheme}>
        <StatusBar style={statusBarStyle} />
        <Stack
          screenOptions={{
            navigationBarColor: "white",
            headerShown: false,
            headerShadowVisible: false,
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
        <SecureUserVaultGate>{appContent}</SecureUserVaultGate>
      </QueryProvider>
    </LanguageProvider>
  );
};

export default InitialLayout;
