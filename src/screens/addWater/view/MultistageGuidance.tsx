import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

export function MultistageGuidance({ isDark }: { isDark: boolean }) {
  const { t } = useTranslation();
  return (
    <View
      testID="add-water-multistage-guidance"
      accessible
      className="mt-3 flex-row items-center justify-center gap-1.5 px-2 pb-1"
    >
      <Ionicons
        name="information-circle-outline"
        size={14}
        color={isDark ? "#64748b" : "#94a3b8"}
      />
      <Text className="flex-1 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
        {t("home.addWater.guidance.multiStageCombined", {
          title: t("home.addWater.guidance.multiStageTitle"),
          body: t("home.addWater.guidance.multiStageBody"),
        })}
      </Text>
    </View>
  );
}
