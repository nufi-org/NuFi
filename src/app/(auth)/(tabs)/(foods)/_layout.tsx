import { Stack } from "expo-router/stack";
import { useTranslation } from "react-i18next";

const FoodsStackLayout = () => {
  const { t } = useTranslation();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerShown: true,
          title: t("foods.HEADER_TITLE"),
        }}
      />
      <Stack.Screen
        name="foodDetail"
        options={{
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="nutritionDetail"
        options={{
          presentation: "modal",
          headerShown: true,
          title: t("navigation.nutritionDetails"),
        }}
      />
    </Stack>
  );
};

export default FoodsStackLayout;
