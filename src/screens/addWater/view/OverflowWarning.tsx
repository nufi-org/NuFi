import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

export function OverflowWarning({
  isDark,
  formattedCurrentAmount,
  cooldownActive,
  cooldownSecondsDisplay,
}: {
  isDark: boolean;
  formattedCurrentAmount: string;
  cooldownActive: boolean;
  cooldownSecondsDisplay: string;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="add-water-overflow-warning"
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      className="my-4 rounded-3xl border border-red-300 bg-white/95 p-5 dark:border-red-500/60 dark:bg-zinc-950/95"
    >
      <View className="flex-row items-center gap-2.5">
        <Ionicons
          name="warning"
          size={22}
          color={isDark ? "#f87171" : "#dc2626"}
        />
        <Text className="flex-1 text-base font-extrabold text-red-700 dark:text-red-300">
          {t("home.addWater.warnings.overflowTitle", {
            amount: formattedCurrentAmount,
          })}
        </Text>
      </View>
      <Text className="mt-2.5 text-sm leading-5 text-slate-800 dark:text-slate-200">
        {t("home.addWater.warnings.overflowBody")}
      </Text>
      <Text className="mt-2 text-xs font-semibold text-sky-800 dark:text-sky-300">
        {t("home.addWater.warnings.overflowDailyNote")}
      </Text>
      {cooldownActive ? (
        <Text
          testID="add-water-cooldown-label"
          style={{ fontVariant: ["tabular-nums"] }}
          className="mt-3 text-sm font-bold text-red-700 dark:text-red-300"
        >
          {t("home.addWater.warnings.overflowCooldownNote", {
            seconds: cooldownSecondsDisplay,
          })}
        </Text>
      ) : null}
    </View>
  );
}
