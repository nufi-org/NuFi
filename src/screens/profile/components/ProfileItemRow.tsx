import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ProfileDarkModeItemRow,
  ProfileLogoutItemRow,
  ProfileNavigationItemRow,
} from "./ProfileItemRowViews";
import {
  resolveDataLayoutBadge,
  resolveFavoritesBadge,
  resolveModesBadge,
} from "./profileItemBadges";
import type {
  ProfileNavigationHandler,
  ProfileNavigationRowSpec,
} from "./profileItemRowTypes";

export type {
  ProfileNavigationHandler,
  ProfileNavigationRowSpec,
  ProfileNavigationTarget,
} from "./profileItemRowTypes";

const NAVIGATION_ROW_SPECS: Record<string, ProfileNavigationRowSpec> = {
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
  "profile.modes": {
    leftIcon: "options-outline",
    titleKey: "profile.MODES",
    subtitleKey: "modes.profileEntry.subtitle",
    target: "/modes",
    testId: "profile-row-modes",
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
  modesCustomized?: boolean;
  onNavigate: ProfileNavigationHandler;
  onToggleDarkMode: (nextValue: boolean) => void;
  onLogout: () => void;
  onHideAddon: (instanceId: string) => void;
};

export const ProfileItemRow = ({
  item,
  descriptor,
  showSettingsTitle,
  chevronIcon,
  isDark,
  isLoggingOut,
  modesCustomized = false,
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

  if (navigationSpec) {
    return (
      <ProfileNavigationItemRow
        navigationSpec={navigationSpec}
        showSettingsTitle={showSettingsTitle}
        chevronIcon={chevronIcon}
        component={component}
        favoritesBadge={resolveFavoritesBadge(component, t)}
        dataLayoutBadge={resolveDataLayoutBadge(component, t)}
        modesBadge={resolveModesBadge(component, t, modesCustomized)}
        onNavigate={onNavigate}
      />
    );
  }
  if (component === "profile.darkMode") {
    return (
      <ProfileDarkModeItemRow
        showSettingsTitle={showSettingsTitle}
        isDark={isDark}
        onToggleDarkMode={onToggleDarkMode}
      />
    );
  }
  if (component === "profile.logout") {
    return (
      <ProfileLogoutItemRow
        showSettingsTitle={showSettingsTitle}
        chevronIcon={chevronIcon}
        isLoggingOut={isLoggingOut}
        onLogout={onLogout}
      />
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
