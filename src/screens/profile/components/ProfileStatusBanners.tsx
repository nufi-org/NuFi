import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export const ProfileAvailabilityNotice = ({
  visible = true,
  isLoading,
  hasProfile,
  onStartLocally,
}: {
  visible?: boolean;
  isLoading: boolean;
  hasProfile: boolean;
  onStartLocally: () => void;
}) => {
  const { t } = useTranslation();
  if (!visible) return null;

  return (
    <View>
      <Text className="text-sm text-gray-500 dark:text-gray-400">
        {isLoading ? t("profile.LOADING") : t("profile.PROFILE_UNAVAILABLE")}
      </Text>
      {!isLoading && !hasProfile ? (
        <Pressable
          testID="profile-start-locally-btn"
          accessibilityRole="button"
          onPress={onStartLocally}
        >
          <Text className="mt-1 font-semibold text-green-600 dark:text-lime-400">
            {t("profile.START_LOCALLY")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const ProfileGuestBanner = ({
  visible = true,
  isRTL,
}: {
  visible?: boolean;
  isRTL: boolean;
}) => {
  const { t } = useTranslation();
  if (!visible) return null;

  return (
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
  );
};
