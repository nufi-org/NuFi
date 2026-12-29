import { Text, TextInput, View } from "react-native";
import { translateText } from "@/src/i18n";

export const RoutineDescriptionField = ({
  userDescription,
  onChangeDescription,
}: {
  userDescription: string;
  onChangeDescription: (value: string) => void;
}) => (
  <View className="gap-1.5">
    <Text className="text-xs font-semibold dark:text-gray-200">
      {translateText("3. Daily Routine & Workout Description ")}
    </Text>
    <TextInput
      className="h-18 text-top rounded-xl border border-gray-300 bg-gray-50 p-3 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
      placeholder="e.g. Walk to school 20 mins daily, calisthenics 4x a week..."
      placeholderTextColor="#9ca3af"
      multiline
      value={userDescription}
      onChangeText={onChangeDescription}
    />
  </View>
);
