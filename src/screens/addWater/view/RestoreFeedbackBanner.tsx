import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text } from "react-native";

export function RestoreFeedbackBanner({
  isDark,
  onDismiss,
}: {
  isDark: boolean;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="add-water-restore-feedback"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel={t("home.addWater.feedback.draftRestoredA11y")}
      onPress={onDismiss}
      className="mb-2 flex-row items-center gap-2 rounded-2xl bg-emerald-50 px-3.5 py-2.5 dark:bg-emerald-950/80"
    >
      <Ionicons
        name="checkmark-circle"
        size={18}
        color={isDark ? "#34d399" : "#059669"}
      />
      <Text className="flex-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
        {t("home.addWater.feedback.draftRestored")}
      </Text>
      <Ionicons
        name="close"
        size={16}
        color={isDark ? "#6ee7b7" : "#047857"}
      />
    </Pressable>
  );
}
