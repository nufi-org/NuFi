import { Ionicons } from "@expo/vector-icons";
import { ThemeProvider } from "@react-navigation/native";
import { Stack, useRouter } from "expo-router";
import { useColorScheme } from "nativewind";
import "../../global.css";
import IconButton from "../components/IconButton";
import { DarkTheme, LightTheme } from "../constants/Colors";
import { QueryProvider } from "../query/QueryProvider";
import SecureUserVaultGate from "../components/SecureUserVaultGate";
import { StatusBar } from "expo-status-bar";
import { translateText } from "../i18n";
import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { LanguageProvider } from "../i18n/LanguageProvider";
import { View, Platform, StyleSheet } from "react-native";
import * as Font from "expo-font";

const InitialLayout = () => {
  const { colorScheme } = useColorScheme();
  const { t } = useTranslation();
  const router = useRouter();
  const [fontsLoaded, setFontsLoaded] = useState(false);
  // التحميل المسبق لخطوط الأيقونات لمنع خطأ الـ Timeout على المتصفح
  useEffect(() => {
    async function loadFonts() {
      try {
        await Font.loadAsync({
          ...Ionicons.font,
        });
      } catch (e) {
        console.warn("Error loading fonts:", e);
      } finally {
        setFontsLoaded(true);
      }
    }
    loadFonts();
  }, []);

  if (!fontsLoaded && Platform.OS === "web") return null;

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
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen
            name="login"
            options={{
              headerShown: true,
              headerTitle: translateText("navigation.login"),
              gestureEnabled: false,
              headerBackVisible: false,
            }}
          />
          <Stack.Screen
            name="register"
            options={{
              headerShown: true,
              headerTitle: translateText("navigation.register"),
              gestureEnabled: false,
              headerBackVisible: false,
              headerRight: () => (
                <IconButton
                  icon={
                    <Ionicons name="log-in-outline" size={24} color="white" />
                  }
                  onPress={() => router.push("/login")}
                />
              ),
            }}
          />
          <Stack.Screen
            name="onboarding"
            options={{
              headerShown: true,
              headerTitle: translateText("navigation.onboarding"),
              gestureEnabled: false,
              headerBackVisible: false,
            }}
          />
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
              headerTitle: translateText("navigation.components"),
              gestureEnabled: false,
              headerBackVisible: false,
            }}
          />
          <Stack.Screen
            name="addonsStore"
            options={{
              headerShown: true,
              headerTitle: t("addonsStore.title"),
              gestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="customization/index"
            options={{
              headerShown: true,
              headerTitle: t("customization.title"),
            }}
          />
          <Stack.Screen
            name="customization/editor"
            options={{
              headerShown: true,
              headerTitle: t("customization.editor"),
            }}
          />
        </Stack>
      </ThemeProvider>
    </View>
  );

  return (
    <LanguageProvider>
      <QueryProvider>
        <SecureUserVaultGate>
          {Platform.OS === "web" ? (
            <View style={webStyles.rootContainer}>
              <View style={webStyles.appViewport}>{appContent}</View>
            </View>
          ) : (
            appContent
          )}
        </SecureUserVaultGate>
      </QueryProvider>
    </LanguageProvider>
  );
};

const webStyles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    height: "100vh",
    width: "100vw",
    backgroundColor: "#090d16",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  appViewport: {
    width: "100%",
    maxWidth: 430, // عرض مقارب لشاشة الهاتف
    height: "100%",
    maxHeight: 880, // ارتفاع مقارب لشاشة الهاتف بدون تضارب الـ flex
    backgroundColor: "#ffffff",
    overflow: "hidden",
    borderRadius: 24,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
  },
});

export default InitialLayout;
