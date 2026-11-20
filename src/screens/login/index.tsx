import { translateText } from "@/src/i18n";
import { useState, useCallback, useEffect } from "react";
import ScreenView from "@/src/components/ScreenView";
import TextInput from "@/src/components/TextInput";
import Button from "@/src/components/Button";
import Checkbox from "@/src/components/Checkbox";
import { useLogin } from "@/src/query/hooks/useLogin";
import { useAuthStore } from "@/src/store/authStore";
import { router } from "expo-router";
import {
  Alert,
  Image,
  ImageBackground,
  Keyboard,
  SafeAreaView,
  Text,
  View,
} from "react-native";
import { isValidEmail, isValidPassword } from "./utils";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";

import LightBackground from "@/src/assets/images/light-bg.jpg";
import DarkBackground from "@/src/assets/images/dark-bg.jpg";
import Storage from "@/src/storage";

const Login = () => {
  const { t } = useTranslation();
  const [remember, setRemember] = useState(
    () => Storage.getItem("REMEMBER_ME") === "true",
  );
  const setToken = useAuthStore((state) => state.setToken);

  const { colorScheme } = useColorScheme();

  const [loginInformation, setLoginInformation] = useState({
    email: { text: "", error: false },
    password: { text: "", error: false },
  });

  // تمرير بيانات تسجيل الدخول عند الضغط على زر الدخول وليس عند كل ضغطة مفتاح
  const { login, isPending, error } = useLogin({
    onSuccess: ({ token }) => {
      setToken(token);
      Storage.setItem("REMEMBER_ME", remember ? "true" : "false");
      router.replace("/(auth)/(tabs)/(home)");
    },
  });

  useEffect(() => {
    if (error) {
      Alert.alert("Unable to log in", error.message);
    }
  }, [error]);

  const handleLogin = useCallback(() => {
    Keyboard.dismiss();
    login({
      email: loginInformation.email.text,
      password: loginInformation.password.text,
    });
  }, [login, loginInformation.email.text, loginInformation.password.text]);

  return (
    <SafeAreaView style={{ flex: 1, width: "100%" }}>
      <ScreenView scrollable={false}>
        <ImageBackground
          source={colorScheme === "dark" ? DarkBackground : LightBackground}
          style={{ flex: 1, width: "100%", height: "100%" }}
          resizeMode="cover"
          className="flex-1 items-center justify-center p-4"
        >
          <View className="w-full max-w-sm items-center gap-4">
            <Image
              source={require("@/src/assets/images/icon.png")}
              className="h-16 w-16 rounded-xl bg-slate-200"
            />
            <Text className="text-2xl font-bold dark:text-white">
              {t("login.WELCOME_BACK")}
            </Text>
            <TextInput
              icon="email"
              placeholder={t("login.EMAIL_ADDRESS")}
              autoCapitalize="none"
              keyboardType="email-address"
              error={loginInformation.email.error}
              value={loginInformation.email.text}
              onChangeText={(text) =>
                setLoginInformation((prev) => ({
                  ...prev,
                  email: {
                    text,
                    error: !isValidEmail(text),
                  },
                }))
              }
            />
            <TextInput
              icon="lock"
              placeholder={t("login.PASSWORD")}
              secureTextEntry
              error={loginInformation.password.error}
              value={loginInformation.password.text}
              onChangeText={(text) =>
                setLoginInformation((prev) => ({
                  ...prev,
                  password: { text, error: !isValidPassword(text) },
                }))
              }
            />
            <Text className="text-center text-xs text-gray-500 dark:text-gray-400">
              {translateText(
                "Local profiles are selected by email; passwords are not stored or verified. ",
              )}
            </Text>
            <View className="w-full gap-2">
              <Button
                loading={isPending}
                label={t("login.LOGIN")}
                disabled={
                  !isValidEmail(loginInformation.email.text) ||
                  !isValidPassword(loginInformation.password.text)
                }
                onPress={handleLogin}
              />
              <Checkbox
                label={t("login.REMEMBER_ME")}
                checked={remember}
                onChange={() => setRemember(!remember)}
              />
            </View>
          </View>
          <View className="flex-1 items-center justify-end gap-2 pb-6">
            <Text className="text-center text-sm dark:text-white">
              {t("login.DONT_HAVE_ACCOUNT")}
              {translateText(" ")}
              <Text
                onPress={() => router.push("/register")}
                className="font-bold text-green-500"
              >
                {t("login.SIGN_UP")}
              </Text>
            </Text>
            <Text className="text-center text-sm dark:text-white">
              {t("login.FORGOT_PASSWORD")}
              {translateText(" ")}
              <Text className="font-bold text-green-500">
                {t("login.RESET_PASSWORD")}
              </Text>
            </Text>

            <Text className="px-4 text-center text-sm leading-6 dark:text-white">
              {t("login.TERMS_CONDITIONS")}
              {translateText(" ")}
              <Text className="text-green-500">
                {t("login.TERMS_OF_SERVICE")}
              </Text>
              {translateText(" ")}
              {t("login.AND")}
              {translateText(" ")}
              <Text className="text-green-500">
                {t("login.PRIVACY_POLICY")}
              </Text>
            </Text>
          </View>
        </ImageBackground>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Login;
