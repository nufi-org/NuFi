import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

type Option = {
  label: string;
  value: string;
};

type OptionSelectorProps = {
  onPressBack: () => void;
  onPressForward: () => void;
  value: Option;
};

const OptionSelector = ({
  onPressBack,
  onPressForward,
  value,
}: OptionSelectorProps) => {
  const { colorScheme } = useColorScheme();
  const { i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";

  return (
    <View className="container py-4">
      <View className="flex-row items-center justify-between rounded-md border border-gray-300 py-4 dark:border-gray-600">
        <Pressable className="px-4" onPress={onPressBack}>
          <Ionicons
            name={isRTL ? "chevron-forward" : "chevron-back"}
            size={22}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        </Pressable>
        <Text
          className="text-md font-semibold dark:text-white"
          numberOfLines={1}
        >
          {value.label}
        </Text>
        <Pressable className="px-4" onPress={onPressForward}>
          <Ionicons
            name={isRTL ? "chevron-back" : "chevron-forward"}
            size={22}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        </Pressable>
      </View>
    </View>
  );
};

export default OptionSelector;
