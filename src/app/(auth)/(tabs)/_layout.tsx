import BottomBar from "@/src/components/BottomBar";
import { CustomizationToolbarProvider } from "@/src/components/CustomizationToolbarHost";
import { Tabs } from "expo-router/tabs";
import { useTranslation } from "react-i18next";

const AuthLayout = () => {
  const { t } = useTranslation();

  return (
    <CustomizationToolbarProvider>
      <Tabs
        tabBar={(props) => <BottomBar {...props} />}
      screenOptions={{
        headerShown: false,
        headerShadowVisible: false,
        headerTitleAlign: "center",

        headerLeftContainerStyle: {
          paddingLeft: 8,
        },
        headerRightContainerStyle: {
          paddingRight: 8,
        },
        headerStyle: {
          backgroundColor: "transparent",
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: t("home.HEADER_TITLE"),
        }}
      />
      <Tabs.Screen
        name="(foods)"
        options={{
          title: t("foods.HEADER_TITLE"),
        }}
      />
      <Tabs.Screen
        name="(achievements)"
        options={{
          title: t("achievements.HEADER_TITLE"),
        }}
      />

      <Tabs.Screen
        name="(transformation)"
        options={{
          title: t("transformation.HEADER_TITLE"),
        }}
      />

      <Tabs.Screen
        name="(profile)"
        options={{
          title: t("profile.HEADER_TITLE"),
        }}
      />
    </Tabs>
    </CustomizationToolbarProvider>
  );
};

export default AuthLayout;
