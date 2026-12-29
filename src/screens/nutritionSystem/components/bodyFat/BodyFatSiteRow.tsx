import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { CircumferenceSiteReadings } from "@/src/types/nutritionSystem";
import { NumericField } from "../FormControls";
import type { BodyFatSiteKey } from "./types";

interface BodyFatSiteRowProps {
  siteKey: BodyFatSiteKey;
  label: string;
  avg: number | null;
  readings: CircumferenceSiteReadings;
  showSecond: boolean;
  onToggleVerify: () => void;
  onReadingChange: (index: 0 | 1, value: number | null) => void;
}

export function BodyFatSiteRow({
  siteKey,
  label,
  avg,
  readings,
  showSecond,
  onToggleVerify,
  onReadingChange,
}: BodyFatSiteRowProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {label}
        </Text>
        <View className="flex-row items-center gap-2">
          {avg !== null ? (
            <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
              {t("nutritionSystem.body.siteAvg", { val: avg })}
            </Text>
          ) : null}
          <Pressable
            onPress={onToggleVerify}
            className="rounded-lg border border-gray-300 bg-white px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Text className="text-[11px] font-semibold text-emerald-700 dark:text-lime-400">
              {showSecond
                ? t("nutritionSystem.body.hideVerifyReading")
                : t("nutritionSystem.body.addVerifyReading")}
            </Text>
          </Pressable>
        </View>
      </View>

      <View className="flex-row gap-2">
        <NumericField
          compact
          decimal
          value={readings[0]}
          placeholder={t("nutritionSystem.body.readingPlaceholder", { num: 1 })}
          onChangeNumber={(val) => onReadingChange(0, val)}
        />
        {showSecond ? (
          <NumericField
            compact
            decimal
            value={readings[1]}
            placeholder={t("nutritionSystem.body.readingPlaceholder", { num: 2 })}
            onChangeNumber={(val) => onReadingChange(1, val)}
          />
        ) : null}
      </View>

      {showSecond ? (
        <Text className="text-[11px] text-emerald-700 dark:text-lime-400">
          {t("nutritionSystem.body.reading2RecommendedBadge")}
        </Text>
      ) : null}
    </View>
  );
}
