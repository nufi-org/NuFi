import DarkModeToggle from "@/src/components/DarkModeToggle";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { ProfileContainer } from "./ProfileContainer";
import { ProfileSection } from "./ProfileSection";
import type {
  ProfileNavigationHandler,
  ProfileNavigationRowSpec,
} from "./profileItemRowTypes";
import { registerJumpIntentFromTarget } from "@/src/utils/navigation/jumpIntent";

export const renderProfileSettingsHeading = (
  shouldShow: boolean,
  title: string,
  testID?: string,
) =>
  shouldShow ? (
    <Text testID={testID} className="text-xl font-bold dark:text-white">
      {title}
    </Text>
  ) : null;

interface ProfileNavigationItemRowProps {
  navigationSpec: ProfileNavigationRowSpec;
  showSettingsTitle: boolean;
  chevronIcon: "chevron-back" | "chevron-forward";
  favoritesBadge?: string;
  dataLayoutBadge?: string;
  modesBadge?: string;
  component?: string;
  onNavigate: ProfileNavigationHandler;
}

export const ProfileNavigationItemRow = ({
  navigationSpec,
  showSettingsTitle,
  chevronIcon,
  favoritesBadge,
  dataLayoutBadge,
  modesBadge,
  component,
  onNavigate,
}: ProfileNavigationItemRowProps) => {
  const { t } = useTranslation();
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
        : component === "profile.modes"
          ? modesBadge
          : undefined;
  return (
    <>
      {renderProfileSettingsHeading(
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
          onPress={() => {
            registerJumpIntentFromTarget(navigationSpec.target);
            onNavigate(navigationSpec.target);
          }}
        />
      </ProfileContainer>
    </>
  );
};

export const ProfileDarkModeItemRow = ({
  showSettingsTitle,
  isDark,
  onToggleDarkMode,
}: {
  showSettingsTitle: boolean;
  isDark: boolean;
  onToggleDarkMode: (nextValue: boolean) => void;
}) => {
  const { t } = useTranslation();
  return (
    <>
      {renderProfileSettingsHeading(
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
};

export const ProfileLogoutItemRow = ({
  showSettingsTitle,
  chevronIcon,
  isLoggingOut,
  onLogout,
}: {
  showSettingsTitle: boolean;
  chevronIcon: "chevron-back" | "chevron-forward";
  isLoggingOut: boolean;
  onLogout: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <>
      {renderProfileSettingsHeading(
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
};
