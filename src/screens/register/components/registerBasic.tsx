import { translateText } from "@/src/i18n";
import TextInput from "@/src/components/TextInput";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

const RegisterBasic = ({
  email,
  setEmail,
  password,
  setPassword,
  passwordVerify,
  setPasswordVerify,
  passwordErrors,
}: {
  email: string;
  setEmail: (email: string) => void;
  password: string;
  setPassword: (password: string) => void;
  passwordVerify: string;
  setPasswordVerify: (password: string) => void;
  passwordErrors: {
    validEmail: "default" | "error" | "satisfied";
    length: "default" | "error" | "satisfied";
    uppercase: "default" | "error" | "satisfied";
    lowercase: "default" | "error" | "satisfied";
    match: "default" | "error" | "satisfied";
  };
}) => {
  const getErrorColor = (status: "default" | "error" | "satisfied") => {
    switch (status) {
      case "default":
        return "text-gray-500";
      case "error":
        return "text-red-500";
      case "satisfied":
        return "text-green-500";
    }
  };

  return (
    <View className="flex-1 items-center gap-4">
      <Text className="text-2xl font-bold dark:color-white">
        {translateText("We'd love to see you here! 🎉 ")}
      </Text>
      <TextInput
        icon="mail"
        placeholder={translateText("login.EMAIL_ADDRESS")}
        autoCapitalize="none"
        keyboardType="email-address"
        onChangeText={setEmail}
        value={email}
      />
      <TextInput
        icon="lock-closed"
        placeholder={translateText("login.PASSWORD")}
        secureTextEntry
        onChangeText={setPassword}
        value={password}
      />
      <TextInput
        icon="lock-closed"
        placeholder={translateText("Password Verify")}
        secureTextEntry
        onChangeText={setPasswordVerify}
        value={passwordVerify}
      />
      <View className="bg w-full flex-1 gap-2">
        <Text className="text-sm font-bold dark:color-white">
          {translateText("Email Requirements ")}
        </Text>
        <Text className={`text-sm ${getErrorColor(passwordErrors.validEmail)}`}>
          {translateText("✉️ Email must be a valid email address ")}
        </Text>
        <Text className="text-sm font-bold dark:color-white">
          {translateText("Password Requirements ")}
        </Text>
        <Text className={`text-sm ${getErrorColor(passwordErrors.length)}`}>
          {translateText("🔏 Password must be at least 8 characters long ")}
        </Text>
        <Text className={`text-sm ${getErrorColor(passwordErrors.uppercase)}`}>
          {translateText(
            "🔠 Password must contain at least one uppercase letter ",
          )}
        </Text>
        <Text className={`text-sm ${getErrorColor(passwordErrors.lowercase)}`}>
          {translateText("🔡 Password must contain at least one lowercase ")}
        </Text>
        <Text className={`text-sm ${getErrorColor(passwordErrors.match)}`}>
          {translateText("🔐 Passwords must match ")}
        </Text>
        <Pressable
          onPress={() => router.replace("/login")}
          className="mt-4 flex-row items-center justify-center gap-2 rounded-md p-2 py-2"
        >
          <Ionicons name="log-in" size={24} color="black" />
          <Text className="text-sm text-black dark:text-white">
            {translateText("Already have an account? Login ")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export default RegisterBasic;
