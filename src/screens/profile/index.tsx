import DarkModeToggle from "@/src/components/DarkModeToggle";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import Storage from "@/src/storage";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuthStore } from "@/src/store/authStore";
import { _queryClient } from "@/src/query/QueryProvider";
import {
  useCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import { useCallback, useState } from "react";

const Container = ({ children }: { children: React.ReactNode }) => {
  return (
    <View className="gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
      {children}
    </View>
  );
};

const Section = ({
  leftIcon,
  text,
  rightIcon,
  rightComponent,
  onPress,
}: {
  leftIcon?: keyof typeof Ionicons.glyphMap;
  text: string | undefined;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightComponent?: React.ReactNode;
  onPress?: () => void;
}) => {
  const { colorScheme } = useColorScheme();
  const RowWrapper = onPress ? Pressable : View;

  return (
    <RowWrapper
      {...(onPress ? { onPress } : {})}
      className="flex flex-row items-center justify-between py-1"
    >
      <View className="flex flex-row items-center gap-4">
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={20}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        )}

        <Text className="text-md dark:text-white">{text}</Text>
      </View>
      {rightIcon && (
        <Ionicons
          name={rightIcon}
          size={20}
          color={colorScheme === "dark" ? "white" : "black"}
        />
      )}
      {rightComponent ? <View>{rightComponent}</View> : null}
    </RowWrapper>
  );
};

const Profile = () => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const { me, isLoading, isError } = useMe();
  const { colorScheme, setColorScheme } = useColorScheme();
  const { t, i18n } = useTranslation();
  const chevronIcon =
    i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";
  const deleteToken = useAuthStore((state) => state.deleteToken);
  const isGuest = Storage.getItem("IS_GUEST") === "true";
  const layout = useCustomizationStore(
    (state) =>
      state.isEditing && customize === "1"
        ? (state.draftLayouts?.profile ?? state.layouts.profile ?? [])
        : (state.layouts.profile ?? []),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getUnifiedWidgetRegistry("profile").then(
        (loaded) => {
          if (active) setWidgets(loaded);
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, []),
  );

  const logout = () => {
    Storage.removeItem("TOKEN");
    Storage.removeItem("USER");
    deleteToken();
    _queryClient.removeQueries({ queryKey: ["me"] });
    if (isGuest) {
      Storage.removeItem("IS_GUEST");
      Storage.removeItem("ONBOARDING_COMPLETED");
      router.replace("/onboarding");
      return;
    }
    router.replace("/login");
  };

  const orderedLayout = layout
    .filter((item) => item.visible)
    .sort((left, right) => left.order - right.order);
  const firstSettingIndex = orderedLayout.findIndex(
    (item) => item.widgetId !== "profile_summary.details",
  );

  const renderProfileItem = (item: LayoutItem, index: number) => {
    const descriptor = widgets.find((widget) => widget.id === item.widgetId);
    const component = descriptor?.integration?.component;
    const showSettingsTitle =
      index === firstSettingIndex && component !== "profile.personal";
    const settingsTitle = showSettingsTitle ? (
      <Text className="text-xl font-bold dark:text-white">
        {t("profile.APP_SETTINGS")}
      </Text>
    ) : null;

    if (component === "profile.personal") {
      return (
        <>
          <Text className="text-xl font-bold dark:text-white">
            {t("profile.PERSONAL_INFORMATION")}
          </Text>
          <Container>
            <Section
              leftIcon="shield-checkmark-outline"
              text={t("profile.PERSONAL_INFORMATION")}
              rightIcon={chevronIcon}
              onPress={() => router.push("/personalDetails" as any)}
            />
          </Container>
        </>
      );
    }
    if (component === "profile.darkMode") {
      return (
        <>
          {settingsTitle}
          <Container>
            <Section
              leftIcon="moon-outline"
              text={t("profile.DARK_MODE")}
              rightComponent={
                <DarkModeToggle
                  value={colorScheme === "dark"}
                  onChange={(nextValue) => {
                    const nextScheme = nextValue ? "dark" : "light";
                    setColorScheme(nextScheme);
                    Storage.setItem("COLOR_SCHEME", nextScheme);
                  }}
                />
              }
            />
          </Container>
        </>
      );
    }
    if (component === "profile.nutritionSystem") {
      return (
        <>
          {settingsTitle}
          <Container>
            <Section
              leftIcon="nutrition-outline"
              text={t("profile.NUTRITION_SYSTEM")}
              rightIcon={chevronIcon}
              onPress={() =>
                router.push({
                  pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
                  params: { returnTo: "/(auth)/(tabs)/(profile)" },
                } as any)
              }
            />
          </Container>
        </>
      );
    }
    if (component === "profile.handCalibration") {
      return (
        <>
          {settingsTitle}
          <Container>
            <Section
              leftIcon="hand-left-outline"
              text={t("handCalibration.entryTitle")}
              rightIcon={chevronIcon}
              onPress={() =>
                router.push("/(auth)/(tabs)/(profile)/handCalibration" as any)
              }
            />
          </Container>
        </>
      );
    }
    if (component === "profile.customization") {
      return (
        <>
          {settingsTitle}
          <Container>
            <Section
              leftIcon="grid-outline"
              text={t("profile.CUSTOMIZATION")}
              rightIcon={chevronIcon}
              onPress={() => router.push("/customization")}
            />
          </Container>
        </>
      );
    }
    if (component === "profile.language") {
      return (
        <>
          {settingsTitle}
          <Container>
            <Section
              leftIcon="language-outline"
              text={t("profile.LANGUAGE")}
              rightIcon={chevronIcon}
              onPress={() => router.push("/language")}
            />
          </Container>
        </>
      );
    }
    if (component === "profile.logout") {
      return (
        <>
          {settingsTitle}
          <Container>
            <Section
              leftIcon="log-out-outline"
              text={t("profile.LOGOUT")}
              rightIcon={chevronIcon}
              onPress={logout}
            />
          </Container>
        </>
      );
    }
    const addon = descriptor?.installedWidget;
    return addon ? (
      <DynamicAddonRenderer
        widget={addon}
        screenId="profile"
        size={item.size}
        onHide={() => {
          removeItem("profile", item.instanceId);
        }}
      />
    ) : null;
  };

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View className="flex gap-4 p-4">
          {isLoading || isError || !me ? (
            <View>
              <Text className="text-sm text-gray-500 dark:text-gray-400">
                {isLoading
                  ? t("profile.LOADING")
                  : t("profile.PROFILE_UNAVAILABLE")}
              </Text>
              {!isLoading && !me ? (
                <Pressable onPress={() => router.replace("/onboarding")}>
                  <Text className="mt-1 font-semibold text-green-600 dark:text-lime-400">
                    {t("profile.START_LOCALLY")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <InstalledAddonPlacements screenId="profile" />
          {isGuest && (
            <View className="flex-row items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/40">
              <Ionicons name="shield-checkmark" size={20} color="#10B981" />
              <Text className="flex-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                {t("profile.LOCAL_MODE")}
              </Text>
            </View>
          )}

          <CustomizableScreenLayout
            screenId="profile"
            items={orderedLayout}
            widgets={widgets}
            renderItem={(item) =>
              renderProfileItem(item, orderedLayout.findIndex(
                (entry) => entry.instanceId === item.instanceId,
              ))
            }
          />
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Profile;
