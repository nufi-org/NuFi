import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import { getCustomizedModeIds } from "@/src/modes/resolveMode";
import { useModeTokens, useModesState } from "@/src/modes/useModeTokens";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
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

const resolveRowSettingsVisibility = (
  item: LayoutItem,
  orderedLayout: LayoutItem[],
  descriptor: CustomizableWidget | undefined,
  firstSettingIndex: number,
): boolean => {
  const index = orderedLayout.findIndex(
    (entry) => entry.instanceId === item.instanceId,
  );
  if (index !== firstSettingIndex) {
    return false;
  }
  return descriptor?.integration?.component !== "profile.personal";
};

const Profile = () => {
  const { me, isLoading, isError } = useMe();
  const actions = useProfileActions();
  const modesState = useModesState();
  const modeTokens = useModeTokens();
  const modesCustomized = getCustomizedModeIds(modesState).length > 0;
  const {
    orderedLayout,
    widgetsById,
    firstSettingIndex,
    chevronIcon,
    isDark,
    isLoggingOut,
    handleNavigate,
    handleToggleDarkMode,
    logout,
    handleHideAddon,
  } = actions;

  const renderProfileItem = useCallback(
    (item: LayoutItem) => {
      const descriptor = widgetsById.get(item.widgetId);
      const showSettingsTitle = resolveRowSettingsVisibility(
        item,
        orderedLayout,
        descriptor,
        firstSettingIndex,
      );

      return (
        <ProfileItemRow
          item={item}
          descriptor={descriptor}
          showSettingsTitle={showSettingsTitle}
          chevronIcon={chevronIcon}
          isDark={isDark}
          isLoggingOut={isLoggingOut}
          modesCustomized={modesCustomized}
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
      modesCustomized,
      orderedLayout,
      widgetsById,
    ],
  );

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View
          style={{
            direction: actions.isRTL ? "rtl" : "ltr",
            gap: modeTokens.surfaces.shellWidgets.gap,
            padding: modeTokens.surfaces.shellWidgets.padding,
          }}
          className="flex"
        >
          <ProfileAvailabilityNotice
            visible={isLoading || isError || !me}
            isLoading={isLoading}
            hasProfile={Boolean(me)}
            onStartLocally={actions.handleStartLocally}
          />

          <InstalledAddonPlacements screenId="profile" />

          <ProfileGuestBanner
            visible={actions.isGuest}
            isRTL={actions.isRTL}
          />

          <CustomizableScreenLayout
            screenId="profile"
            initialHorizontalInset={32}
            items={orderedLayout}
            widgets={actions.widgets}
            renderItem={renderProfileItem}
          />
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Profile;
