import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { CalibrationCheckIn } from "@/src/types/nutritionSystem";
import { DEFAULT_VISIBLE_CHECKINS } from "./useCalibrationDerived";

const CheckInRow = memo(function CheckInRow({
  item,
  kgUnit,
  kcalUnit,
  deleteLabel,
  onRemove,
}: {
  item: CalibrationCheckIn;
  kgUnit: string;
  kcalUnit: string;
  deleteLabel: string;
  onRemove: (id: string) => void;
}) {
  const summaryText = `${item.date} · ${item.morningWeightKg} ${kgUnit} · ${item.caloriesLogged} ${kcalUnit} (${item.adherencePct}%)`;
  return (
    <View className="flex-row items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
      <Text className="flex-1 text-xs text-gray-800 dark:text-gray-200">
        {summaryText}
      </Text>
      <Pressable onPress={() => onRemove(item.id)}>
        <Text className="text-xs font-semibold text-rose-600 dark:text-rose-400">
          {deleteLabel}
        </Text>
      </Pressable>
    </View>
  );
});

export function CalibrationCheckInHistory({
  checkIns,
  visibleCheckIns,
  showAllCheckIns,
  onToggleShowAll,
  onRemove,
}: {
  checkIns: readonly CalibrationCheckIn[];
  visibleCheckIns: readonly CalibrationCheckIn[];
  showAllCheckIns: boolean;
  onToggleShowAll: () => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (checkIns.length === 0) return null;
  const kgUnit = t("General.KG");
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const deleteLabel = t("nutritionSystem.calibration.deleteCheckIn");
  return (
    <View className="gap-1.5 pt-2">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">
          {t("nutritionSystem.calibration.recentCheckIns", {
            count: checkIns.length,
          })}
        </Text>
        {checkIns.length > DEFAULT_VISIBLE_CHECKINS ? (
          <Pressable onPress={onToggleShowAll} className="px-1 py-0.5">
            <Text className="text-xs font-semibold text-emerald-700 dark:text-lime-400">
              {showAllCheckIns
                ? t("nutritionSystem.calibration.showFewerCheckIns")
                : t("nutritionSystem.calibration.showAllCheckIns", {
                    count: checkIns.length,
                  })}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {visibleCheckIns.map((item) => (
        <CheckInRow
          key={item.id}
          item={item}
          kgUnit={kgUnit}
          kcalUnit={kcalUnit}
          deleteLabel={deleteLabel}
          onRemove={onRemove}
        />
      ))}
    </View>
  );
}
