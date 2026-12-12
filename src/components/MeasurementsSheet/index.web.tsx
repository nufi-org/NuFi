import { translateText } from "@/src/i18n";
import React from "react";
import { Text, View } from "react-native";

const MeasurementsSheet = () => {
  return (
    <View className="flex-1 items-center justify-center rounded-t-2xl bg-white p-9 dark:bg-zinc-900">
      <Text className="text-black dark:text-white">
        {translateText("Awesome 🎉")}
      </Text>
    </View>
  );
};

export default MeasurementsSheet;
