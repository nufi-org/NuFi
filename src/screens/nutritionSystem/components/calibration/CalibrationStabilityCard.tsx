import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { NoticeBanner, SectionCard } from "../FormControls";
import type { StabilityCheckResult } from "@/src/types/nutritionSystem";
import { formatBullet } from "./calibrationFormatting";

export function CalibrationStabilityCard({
  stability,
}: {
  stability: StabilityCheckResult;
}) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="calibration-stability">
      <SectionCard
        title={t("nutritionSystem.calibration.stabilityTitle")}
        subtitle={t("nutritionSystem.calibration.stabilityScore", {
          score: stability.score,
        })}
      >
        <NoticeBanner
          tone={stability.isStable ? "success" : "warning"}
          body={
            stability.isStable
              ? t("nutritionSystem.calibration.stableBadge")
              : t("nutritionSystem.calibration.unstableBadge")
          }
        />
        <View className="gap-1.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
          {(
            Object.entries(stability.checks) as [
              keyof typeof stability.checks,
              boolean,
            ][]
          ).map(([key, passed]) => (
            <View key={key} className="flex-row items-center gap-2 py-0.5">
              <Ionicons
                name={passed ? "checkmark-circle" : "ellipse-outline"}
                size={16}
                color={passed ? "#10B981" : "#9CA3AF"}
              />
              <Text className="flex-1 text-xs text-gray-800 dark:text-gray-200">
                {t(`nutritionSystem.calibration.checks.${key}`)}
              </Text>
            </View>
          ))}
        </View>
        {stability.blockerKeys.length > 0 ? (
          <View className="gap-1">
            {stability.blockerKeys.map((blockerKey) => (
              <Text
                key={blockerKey}
                className="text-xs leading-4 text-amber-700 dark:text-amber-300"
              >
                {formatBullet(t(blockerKey))}
              </Text>
            ))}
          </View>
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
}
