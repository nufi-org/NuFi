import { translateText } from "@/src/i18n";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import { Platform, Pressable, Text, View } from "react-native";

const HomeMealInput = () => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const addIconColor = isDark ? "#f4f4f5" : "#111827";

  return (
    <View className="flex-1 items-center justify-center px-6">
      <View
        className="flex-coll w-full items-center justify-around gap-2 rounded-3xl bg-white p-4 dark:bg-zinc-900"
        style={Platform.select({
          web: {
            boxShadow: "0 0 6px rgba(0, 0, 0, 0.1)",
          },
          default: {
            shadowColor: "#000",
            shadowOffset: {
              width: 0,
              height: 0,
            },
            shadowOpacity: 0.1,
            shadowRadius: 6,
          },
        })}
      >
        <Pressable className="flex-1 flex-row items-center justify-center rounded-md bg-blue-50 px-2 py-3 dark:bg-blue-950/50">
          <View className="flex-1 flex-row items-center justify-start">
            <Ionicons
              name="cafe-outline"
              size={22}
              color={isDark ? "#93c5fd" : "darkblue"}
            />
            <Text className="text-l px-2 font-medium text-gray-500 dark:text-gray-300">
              {translateText("Breakfast ")}
            </Text>
          </View>
          <Ionicons name="add-outline" size={18} color={addIconColor} />
        </Pressable>

        <Pressable className="flex-1 flex-row items-center justify-center rounded-md bg-green-50 px-2 py-3 dark:bg-green-950/50">
          <View className="flex-1 flex-row items-center justify-start">
            <Ionicons
              name="fast-food-outline"
              size={22}
              color={isDark ? "#86efac" : "darkgreen"}
            />
            <Text className="text-l px-2 font-medium text-gray-500 dark:text-gray-300">
              {translateText("Lunch ")}
            </Text>
          </View>
          <Ionicons name="add-outline" size={18} color={addIconColor} />
        </Pressable>

        <Pressable className="flex-1 flex-row items-center justify-center rounded-md bg-red-50 px-2 py-3 dark:bg-red-950/50">
          <View className="flex-1 flex-row items-center justify-start">
            <Ionicons
              name="pizza-outline"
              size={22}
              color={isDark ? "#fca5a5" : "darkred"}
            />
            <Text className="text-l px-2 font-medium text-gray-500 dark:text-gray-300">
              {translateText("Dinner ")}
            </Text>
          </View>
          <Ionicons name="add-outline" size={18} color={addIconColor} />
        </Pressable>
      </View>
    </View>
  );
};

export default HomeMealInput;
