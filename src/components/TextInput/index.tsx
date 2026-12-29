import { MaterialIcons } from "@expo/vector-icons";
import { TextInput as RNTextInput, View } from "react-native";
import { TextInputProps } from "./types";
import { useColorScheme } from "nativewind";

function resolveBorderColor(hasError: boolean, isDark: boolean): string {
  if (hasError) return isDark ? "#f87171" : "#ef4444";
  return isDark ? "#374151" : "#d1d5db";
}

const TextInput = ({
  placeholder,
  keyboardType,
  autoCapitalize,
  icon,
  secureTextEntry,
  error,
  onChangeText,
  onBlur,
  value,
  postFix,
  onPress,
  editable,
}: TextInputProps) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  return (
    <View
      className="w-full min-w-0 flex-row items-center rounded-xl border border-gray-300 px-4 dark:border-gray-400"
      style={{ borderColor: resolveBorderColor(Boolean(error), isDark) }}
    >
      {icon && (
        <MaterialIcons
          name={icon}
          size={18}
          className="pr-2"
          color={isDark ? "#9ca3af" : "#707070"}
        />
      )}
      <RNTextInput
        onPress={onPress}
        editable={editable}
        className="min-w-0 flex-1 py-4 color-black dark:text-white"
        style={{ minWidth: 0 }}
        placeholder={placeholder}
        keyboardType={keyboardType || "default"}
        autoCapitalize={autoCapitalize || "none"}
        placeholderTextColor={isDark ? "#9ca3af" : "#707070"}
        secureTextEntry={secureTextEntry}
        keyboardAppearance={isDark ? "dark" : "light"}
        onChangeText={onChangeText}
        onBlur={onBlur}
        value={value}
      />
      {postFix && (
        <View className="shrink-0 flex-row items-center">
          <RNTextInput
            className="color-black dark:text-white"
            value={postFix}
            editable={false}
          />
        </View>
      )}
    </View>
  );
};

export default TextInput;
