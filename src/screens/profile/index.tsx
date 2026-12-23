import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfileContainer } from "./components/ProfileContainer";
import { ProfileItemRow } from "./components/ProfileItemRow";
import { ProfileSection } from "./components/ProfileSection";
import { useProfileActions } from "./useProfileActions";

export { ProfileContainer, ProfileItemRow, ProfileSection, useProfileActions };

const Profile = () => {
  const { me, isLoading, isError } = useMe();
  const { t } = useTranslation();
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

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View
          style={{ direction: isRTL ? "rtl" : "ltr" }}
          className="flex gap-4 p-4"
        >
          {isLoading || isError || !me ? (
            <View>
              <Text className="text-sm text-gray-500 dark:text-gray-400">
                {isLoading
                  ? t("profile.LOADING")
                  : t("profile.PROFILE_UNAVAILABLE")}
              </Text>
              {!isLoading && !me ? (
                <Pressable
                  testID="profile-start-locally-btn"
                  accessibilityRole="button"
                  onPress={handleStartLocally}
                >
                  <Text className="mt-1 font-semibold text-green-600 dark:text-lime-400">
                    {t("profile.START_LOCALLY")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <InstalledAddonPlacements screenId="profile" />

          {isGuest ? (
            <View
              testID="profile-guest-banner"
              className="flex-row items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/40"
            >
              <Ionicons name="shield-checkmark" size={20} color="#10B981" />
              <Text
                style={{ textAlign: isRTL ? "right" : "left" }}
                className="flex-1 text-xs font-medium text-emerald-800 dark:text-emerald-300"
              >
                {t("profile.LOCAL_MODE")}
              </Text>
            </View>
          ) : null}

          <CustomizableScreenLayout
            screenId="profile"
            items={orderedLayout}
            widgets={widgets}
            renderItem={(item) => {
              const index = orderedLayout.findIndex(
                (entry) => entry.instanceId === item.instanceId,
              );
              const descriptor = widgetsById.get(item.widgetId);
              const component = descriptor?.integration?.component;
              const showSettingsTitle =
                index === firstSettingIndex &&
                component !== "profile.personal";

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
            }}
          />
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Profile;
