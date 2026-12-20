import { View } from "react-native";
import { Stack } from "expo-router/stack";
import { useColorScheme } from "nativewind";
import OriginStackHeaderBackButton from "@/src/components/StackHeaderBackButton/OriginStackHeaderBackButton";

const TransformationStackLayout = () => {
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
        headerLeft: (props) => (
          <View style={{ paddingStart: 8 }}>
            <OriginStackHeaderBackButton
              {...props}
              fallbackRoute="/(auth)/(tabs)/(transformation)"
            />
          </View>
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

export default TransformationStackLayout;
