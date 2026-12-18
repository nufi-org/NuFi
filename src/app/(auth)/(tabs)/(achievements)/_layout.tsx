import { Stack } from "expo-router/stack";
import { useColorScheme } from "nativewind";
import OriginStackHeaderBackButton from "@/src/components/StackHeaderBackButton/OriginStackHeaderBackButton";

const AchievementsStackLayout = () => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerTitle: "",
        headerShadowVisible: false,
        headerStyle: {
          backgroundColor: isDark ? "#000000" : "#ffffff",
        },
        headerTintColor: isDark ? "#ffffff" : "#000000",
        headerLeftContainerStyle: {
          paddingStart: 8,
        },
        headerLeft: (props) => (
          <OriginStackHeaderBackButton
            {...props}
            fallbackRoute="/(auth)/(tabs)/(achievements)"
          />
        ),
        contentStyle: {
          backgroundColor: isDark ? "#000000" : "#ffffff",
        },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  );
};

export default AchievementsStackLayout;
