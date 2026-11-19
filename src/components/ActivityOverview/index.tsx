import { translateText } from "@/src/i18n";
import { Text, View } from "react-native";

const ActivityOverview = () => {
  return (
    <View className="overflow-hidden rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
      <Text className="text-black-400 text-lg dark:text-gray-100">
        {translateText("Activity Overview ")}
      </Text>
    </View>
  );
};

export default ActivityOverview;
