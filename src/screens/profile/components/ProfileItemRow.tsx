import DarkModeToggle from "@/src/components/DarkModeToggle";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import type { Ionicons } from "@expo/vector-icons";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { ProfileContainer } from "./ProfileContainer";
import { ProfileSection } from "./ProfileSection";

export type ProfileNavigationTarget =
  | "/personalDetails"
  | "/customization"
  | "/language"
  | "/(auth)/(tabs)/(profile)/handCalibration"
  | {
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem";
      params: { returnTo: string };
    };

type NavigationRowSpec = {
  leftIcon: keyof typeof Ionicons.glyphMap;
  titleKey: string;
  sectionHeadingKey?: string;
  target: ProfileNavigationTarget;
  testId: string;
};

const NAVIGATION_ROW_SPECS: Record<string, NavigationRowSpec> = {
  "profile.personal": {
    leftIcon: "shield-checkmark-outline",
    titleKey: "profile.PERSONAL_INFORMATION",
    sectionHeadingKey: "profile.PERSONAL_INFORMATION",
    target: "/personalDetails",
    testId: "profile-row-personal",
  },
  "profile.nutritionSystem": {
    leftIcon: "nutrition-outline",
    titleKey: "profile.NUTRITION_SYSTEM",
    target: {
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
      params: { returnTo: "/(auth)/(tabs)/(profile)" },
    },
    testId: "profile-row-nutrition-system",
  },
  "profile.handCalibration": {
    leftIcon: "hand-left-outline",
    titleKey: "handCalibration.entryTitle",
    target: "/(auth)/(tabs)/(profile)/handCalibration",
    testId: "profile-row-hand-calibration",
  },
  "profile.customization": {
    leftIcon: "grid-outline",
    titleKey: "profile.CUSTOMIZATION",
    target: "/customization",
    testId: "profile-row-customization",
  },
  "profile.language": {
    leftIcon: "language-outline",
    titleKey: "profile.LANGUAGE",
    target: "/language",
    testId: "profile-row-language",
  },
};

export type ProfileItemRowProps = {
  item: LayoutItem;
  descriptor?: CustomizableWidget;
  showSettingsTitle: boolean;
  chevronIcon: "chevron-back" | "chevron-forward";
  isDark: boolean;
  isLoggingOut: boolean;
  onNavigate: (target: ProfileNavigationTarget | Href) => void;
  onToggleDarkMode: (nextValue: boolean) => void;
  onLogout: () => void;
  onHideAddon: (instanceId: string) => void;
};

const renderSettingsHeading = (
  shouldShow: boolean,
  title: string,
  testID?: string,
) =>
  shouldShow ? (
    <Text testID={testID} className="text-xl font-bold dark:text-white">
      {title}
    </Text>
  ) : null;

export const ProfileItemRow = ({
  item,
  descriptor,
  showSettingsTitle,
  chevronIcon,
  isDark,
  isLoggingOut,
  onNavigate,
  onToggleDarkMode,
  onLogout,
  onHideAddon,
}: ProfileItemRowProps) => {
  const { t } = useTranslation();
  const component = descriptor?.integration?.component;
  const navigationSpec = component
    ? NAVIGATION_ROW_SPECS[component]
    : undefined;

  if (navigationSpec) {
    const hasPersonalHeading = Boolean(navigationSpec.sectionHeadingKey);
    const headingText = navigationSpec.sectionHeadingKey
      ? t(navigationSpec.sectionHeadingKey)
      : t("profile.APP_SETTINGS");

    return (
      <>
        {renderSettingsHeading(
          hasPersonalHeading || showSettingsTitle,
          headingText,
          hasPersonalHeading
            ? "profile-heading-personal"
            : "profile-heading-settings",
        )}
        <ProfileContainer>
          <ProfileSection
            testID={navigationSpec.testId}
            leftIcon={navigationSpec.leftIcon}
            text={t(navigationSpec.titleKey)}
            rightIcon={chevronIcon}
            onPress={() => onNavigate(navigationSpec.target)}
          />
        </ProfileContainer>
      </>
    );
  }

  if (component === "profile.darkMode") {
    return (
      <>
        {renderSettingsHeading(
          showSettingsTitle,
          t("profile.APP_SETTINGS"),
          "profile-heading-settings",
        )}
        <ProfileContainer>
          <ProfileSection
            testID="profile-row-dark-mode"
            leftIcon="moon-outline"
            text={t("profile.DARK_MODE")}
            rightComponent={
              <DarkModeToggle value={isDark} onChange={onToggleDarkMode} />
            }
          />
        </ProfileContainer>
      </>
    );
  }

  if (component === "profile.logout") {
    return (
      <>
        {renderSettingsHeading(
          showSettingsTitle,
          t("profile.APP_SETTINGS"),
          "profile-heading-settings",
        )}
        <ProfileContainer>
          <ProfileSection
            testID="profile-row-logout"
            leftIcon="log-out-outline"
            text={t("profile.LOGOUT")}
            rightIcon={chevronIcon}
            disabled={isLoggingOut}
            onPress={onLogout}
          />
        </ProfileContainer>
      </>
    );
  }

  const addon = descriptor?.installedWidget;
  if (!addon) return null;

  return (
    <DynamicAddonRenderer
      widget={addon}
      screenId="profile"
      size={item.size}
      onHide={() => onHideAddon(item.instanceId)}
    />
  );
};
