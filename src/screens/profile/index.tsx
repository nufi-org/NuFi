import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import type { LayoutItem } from "@/src/store/customizationStore";
import { useCallback } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfileContainer } from "./components/ProfileContainer";
import { ProfileItemRow } from "./components/ProfileItemRow";
import { ProfileSection } from "./components/ProfileSection";
import {
  ProfileAvailabilityNotice,
  ProfileGuestBanner,
} from "./components/ProfileStatusBanners";
import { useProfileActions } from "./useProfileActions";

export { ProfileContainer, ProfileItemRow, ProfileSection, useProfileActions };

const Profile = () => {
  const { me, isLoading, isError } = useMe();
  const {
    isRTL,
    isDark,
    isGuest,
    isLoggingOut,
    chevronIcon,
    widgets,
    widgetsById,
    orderedLayout,
    firstSettingIndex,
    logout,
    handleToggleDarkMode,
    handleNavigate,
    handleStartLocally,
    handleHideAddon,
  } = useProfileActions();

  const renderProfileItem = useCallback(
    (item: LayoutItem) => {
      const index = orderedLayout.findIndex(
        (entry) => entry.instanceId === item.instanceId,
      );
      const descriptor = widgetsById.get(item.widgetId);
      const component = descriptor?.integration?.component;
      const showSettingsTitle =
        index === firstSettingIndex && component !== "profile.personal";

      return (
        <ProfileItemRow
          item={item}
          descriptor={descriptor}
          showSettingsTitle={showSettingsTitle}
          chevronIcon={chevronIcon}
          isDark={isDark}
          isLoggingOut={isLoggingOut}
          onNavigate={handleNavigate}
          onToggleDarkMode={handleToggleDarkMode}
          onLogout={logout}
          onHideAddon={handleHideAddon}
        />
      );
    },
    [
      chevronIcon,
      firstSettingIndex,
      handleHideAddon,
      handleNavigate,
      handleToggleDarkMode,
      isDark,
      isLoggingOut,
      logout,
      orderedLayout,
      widgetsById,
    ],
  );

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View
          style={{ direction: isRTL ? "rtl" : "ltr" }}
          className="flex gap-4 p-4"
        >
          {isLoading || isError || !me ? (
            <ProfileAvailabilityNotice
              isLoading={isLoading}
              hasProfile={Boolean(me)}
              onStartLocally={handleStartLocally}
            />
          ) : null}

          <InstalledAddonPlacements screenId="profile" />

          {isGuest ? <ProfileGuestBanner isRTL={isRTL} /> : null}

          <CustomizableScreenLayout
            screenId="profile"
            items={orderedLayout}
            widgets={widgets}
            renderItem={renderProfileItem}
          />
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Profile;
