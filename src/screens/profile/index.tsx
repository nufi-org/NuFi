import DarkModeToggle from "@/src/components/DarkModeToggle";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import type { User } from "@/src/query/hooks/useMe";
import Storage from "@/src/storage";
import { calculateBMI, getBmiCategory } from "@/src/utils/bmi";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useAuthStore } from "@/src/store/authStore";
import { _queryClient } from "@/src/query/QueryProvider";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import { useEffect, useState } from "react";

const BMI_CATEGORY_KEYS: Record<string, string> = {
  Underweight: "UNDERWEIGHT",
  Normal: "NORMAL",
  Overweight: "OVERWEIGHT",
  "Obesity Class I": "OBESITY_CLASS_I",
  "Obesity Class II": "OBESITY_CLASS_II",
  "Extreme Obesity": "EXTREME_OBESITY",
};

const Container = ({ children }: { children: React.ReactNode }) => {
  return (
    <View className="gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
      {children}
    </View>
  );
};

const Separator = () => {
  return (
    <View
      className="mx-2 border border-gray-200 dark:border-gray-600"
      style={{ borderWidth: 0.5 }}
    />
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

  return (
    <Pressable
      onPress={onPress}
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
      {rightComponent && (
        <View className="absolute right-0">{rightComponent}</View>
      )}
    </Pressable>
  );
};

const Profile = () => {
  const { me, isLoading, isError } = useMe();
  const { colorScheme, toggleColorScheme } = useColorScheme();
  const { t } = useTranslation();
  const deleteToken = useAuthStore((state) => state.deleteToken);
  const isGuest = Storage.getItem("IS_GUEST") === "true";
  const layout = useCustomizationStore(
    (state) => state.layouts.profile ?? [],
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const profile: User = me ?? {
    email: "",
    height: Number(Storage.getItem("USER_HEIGHT") ?? 0),
    weight: Number(Storage.getItem("USER_WEIGHT") ?? 0),
    gender: Storage.getItem("USER_GENDER") ?? "",
    age: Number(Storage.getItem("USER_AGE") ?? 0),
    firstName: "",
    lastName: "",
    nutritionalNeed: { calories: 0, carbs: 0, protein: 0, fat: 0 },
    weightHistory: [],
  };

  useEffect(() => {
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
  }, []);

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
  const bmi = calculateBMI(profile);
  const bmiCategoryKey = BMI_CATEGORY_KEYS[getBmiCategory(Number(bmi))];
  const orderedLayout = layout
    .filter((item) => item.visible)
    .sort((left, right) => left.order - right.order);
  const firstSettingIndex = orderedLayout.findIndex(
    (item) => item.widgetId !== "profile_summary.details",
  );
  const personalDetails = (
    <>
      <Text className="text-xl font-bold dark:text-white">
        {t("profile.PERSONAL_INFORMATION")}
      </Text>
      <Container>
        <Section
          leftIcon="person-outline"
          text={`${profile.firstName || t("profile.GUEST_NAME")} ${profile.lastName || ""}`.trim()}
        />
        <Separator />
        <Section
          leftIcon="mail-outline"
          text={
            profile.email ||
            (isGuest ? t("profile.GUEST_MODE") : t("profile.NOT_PROVIDED"))
          }
        />
        <Separator />
        <Section
          leftIcon="calendar-outline"
          text={`${profile.age || 0} ${t("profile.YEARS")}`}
        />
        <Separator />
        <Section
          leftIcon="person-outline"
          text={
            profile.gender &&
            ["male", "female"].includes(profile.gender.toLowerCase())
              ? t(`profile.GENDER.${profile.gender.toUpperCase()}`)
              : t("profile.GENDER.OTHER")
          }
        />
        <Separator />
        <Section
          leftIcon="medkit-outline"
          text={`${profile.height || 0} ${t("profile.CM")}`}
        />
        <Separator />
        <Section
          leftIcon="medkit-outline"
          text={`${profile.weight || 0} ${t("General.KG")}`}
        />
        <Separator />
        <Section
          leftIcon="man-outline"
          text={
            bmiCategoryKey
              ? `${t("profile.BMI")}: ${bmi} - ${t(`profile.BMI_CATEGORIES.${bmiCategoryKey}`)}`
              : t("profile.BMI_UNAVAILABLE")
          }
        />
        <Separator />
        <Section
          leftIcon="person-outline"
          text={t("profile.UPDATE_PROFILE")}
          rightIcon="chevron-forward"
          onPress={() => router.push("/update")}
        />
        <Separator />
        <Section
          leftIcon="bar-chart-outline"
          text={t("profile.WEIGHT_HISTORY")}
          rightIcon="chevron-forward"
          onPress={() => router.push("/weight")}
        />
      </Container>
    </>
  );

  const renderProfileItem = (widgetId: string, index: number) => {
    const descriptor = widgets.find((widget) => widget.id === widgetId);
    const component = descriptor?.integration?.component;
    const showSettingsTitle =
      index === firstSettingIndex &&
      component !== "profile.personal";
    if (component === "profile.personal") return personalDetails;
    const settingsTitle = showSettingsTitle ? (
      <Text className="text-xl font-bold dark:text-white">
        {t("profile.APP_SETTINGS")}
      </Text>
    ) : null;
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
                  onChange={() => toggleColorScheme()}
                />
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
              rightIcon="chevron-forward"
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
              rightIcon="chevron-forward"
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
              rightIcon="chevron-forward"
              onPress={logout}
            />
          </Container>
        </>
      );
    }
    const addon = descriptor?.installedWidget;
    const item = layout.find((entry) => entry.widgetId === widgetId);
    return addon ? (
      <DynamicAddonRenderer
        key={widgetId}
        widget={addon}
        screenId="profile"
        size={item?.size}
        onHide={() => {
          if (item) removeItem("profile", item.instanceId);
        }}
      />
    ) : null;
  };

  return (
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

        {orderedLayout.map((item, index) => (
          <View key={item.instanceId}>
            {renderProfileItem(item.widgetId, index)}
          </View>
        ))}
      </View>
    </ScreenView>
  );
};

export default Profile;
