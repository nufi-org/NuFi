import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export function AutoSwapChip({
  isDark,
  autoSwapReasonText,
  heroLabel,
  previousVesselLabel,
  onRevert,
}: {
  isDark: boolean;
  autoSwapReasonText: string;
  heroLabel: string;
  previousVesselLabel: string;
  onRevert: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="add-water-autoswap-chip"
      accessibilityLiveRegion="polite"
      className="mt-2.5 w-full flex-row items-center justify-between gap-2 rounded-full bg-sky-50 px-3.5 py-2 dark:bg-sky-950/70"
    >
      <View className="flex-1 flex-row items-center gap-1.5">
        <Ionicons
          name="swap-horizontal"
          size={14}
          color={isDark ? "#7dd3fc" : "#0369a1"}
        />
        <Text className="flex-1 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
          {t("home.addWater.autoSwap.badge", {
            reason: autoSwapReasonText,
            vessel: heroLabel,
          })}
        </Text>
      </View>
      <Pressable
        testID="add-water-autoswap-revert-btn"
        accessibilityRole="button"
        accessibilityLabel={t("home.addWater.autoSwap.revertA11y", {
          vessel: previousVesselLabel,
        })}
        onPress={onRevert}
        className="rounded-full bg-sky-600 px-3 py-1 active:opacity-80"
      >
        <Text className="text-[11px] font-bold text-white">
          {t("home.addWater.autoSwap.revert")}
        </Text>
      </Pressable>
    </View>
  );
}
