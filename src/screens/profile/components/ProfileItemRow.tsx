import DarkModeToggle from "@/src/components/DarkModeToggle";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import { getDataLayoutStatus } from "@/src/screens/dataManagement/status";
import { readFavorites } from "@/src/utils/favorites";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import type { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { ProfileContainer } from "./ProfileContainer";
import { ProfileSection } from "./ProfileSection";

export type ProfileNavigationTarget =
  | "/personalDetails"
  | "/customization"
  | "/favorites"
  | "/dataAndLayout"
  | "/language"
  | "/(auth)/(tabs)/(profile)/handCalibration"
  | {
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem";
      params: { returnTo: string };
    };

type NavigationRowSpec = {
  leftIcon: keyof typeof Ionicons.glyphMap;
  titleKey: string;
  subtitleKey?: string;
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
  "profile.favorites": {
    leftIcon: "heart-outline",
    titleKey: "profile.FAVORITES",
    subtitleKey: "favorites.profile.subtitle",
    target: "/favorites",
    testId: "profile-row-favorites",
  },
  "profile.dataLayout": {
    leftIcon: "layers-outline",
    titleKey: "profile.DATA_AND_LAYOUT",
    subtitleKey: "dataLayout.profile.subtitle",
    target: "/dataAndLayout",
    testId: "profile-row-data-layout",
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
  const [, setStatusRevision] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setStatusRevision((value) => value + 1);
    }, []),
  );

  let favoritesBadge: string | undefined;
  if (component === "profile.favorites") {
    try {
      const count = readFavorites().items.length;
      if (count > 0) {
        favoritesBadge = t("favorites.profile.badge", { count });
      }
    } catch {
      favoritesBadge = undefined;
    }
  }

  let dataLayoutBadge: string | undefined;
  if (component === "profile.dataLayout") {
    try {
      const status = getDataLayoutStatus();
      if (status.hasAnyRecoverableOrCustom) {
        const parts: string[] = [];
        if (status.customLayoutScreens > 0) {
          parts.push(
            t("dataLayout.profile.badge", {
              layouts: status.customLayoutScreens,
              vault: status.vaultEntries,
            }),
          );
        } else if (status.vaultEntries > 0) {
          parts.push(
            t("dataLayout.profile.badge", {
              layouts: 0,
              vault: status.vaultEntries,
            }),
          );
        }
        if (status.hasLocalCache) {
          parts.push(t("dataLayout.profile.badgeLocalCache"));
        }
        if (parts.length > 0) dataLayoutBadge = parts.join(" · ");
      }
    } catch {
      dataLayoutBadge = undefined;
    }
  }

  if (navigationSpec) {
    const hasPersonalHeading = Boolean(navigationSpec.sectionHeadingKey);
    const headingText = navigationSpec.sectionHeadingKey
      ? t(navigationSpec.sectionHeadingKey)
      : t("profile.APP_SETTINGS");
    const title = t(navigationSpec.titleKey);
    const subtitle = navigationSpec.subtitleKey
      ? t(navigationSpec.subtitleKey)
      : undefined;
    const badge =
      component === "profile.dataLayout"
        ? dataLayoutBadge
        : component === "profile.favorites"
          ? favoritesBadge
          : undefined;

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
            text={title}
            subtitle={subtitle}
            badge={badge}
            rightIcon={chevronIcon}
            accessibilityLabel={badge ? `${title}, ${badge}` : title}
            accessibilityHint={subtitle}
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
