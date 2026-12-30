import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { MealTime } from "@/src/screens/home/types";
import { resolveMealSlotLabel } from "@/src/utils/nutritionSystem/mealSlots";

export function MealOrderRow({
  slot,
  index,
  resolvedSlots,
  isDark,
  orderBtnSize,
  onMoveSlot,
}: {
  slot: MealTime;
  index: number;
  resolvedSlots: MealTime[];
  isDark: boolean;
  orderBtnSize: number;
  onMoveSlot: (index: number, direction: "up" | "down") => void;
}) {
  const { t } = useTranslation();
  const slotLabel = resolveMealSlotLabel({
    mealTime: slot,
    orderedMainSlots: resolvedSlots,
    t,
    variant: "full",
  });
  const isFirst = index === 0;
  const isLast = index === resolvedSlots.length - 1;
  const indexText = String(index + 1);
  const isExtra =
    slot === MealTime.Meal4 ||
    slot === MealTime.Meal5 ||
    slot === MealTime.Meal6;

  return (
    <View
      testID={`meal-prefs-order-row-${slot}`}
      className={`flex-row items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 ${
        isExtra
          ? "border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/25"
          : "border-gray-200 bg-gray-50/70 dark:border-zinc-800 dark:bg-zinc-900/60"
      }`}
    >
      <View className="flex-1 flex-row items-center gap-2">
        <View className="h-6 w-6 items-center justify-center rounded-md bg-white dark:bg-zinc-800">
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-bold text-emerald-700 dark:text-lime-400"
          >
            {indexText}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          className="flex-1 text-xs font-semibold text-gray-900 dark:text-gray-100"
        >
          {slotLabel}
        </Text>
      </View>

      <View className="flex-row items-center gap-1.5">
        <Pressable
          testID={`meal-prefs-move-up-${slot}`}
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.mealPrefs.moveUpLabel", {
            meal: slotLabel,
          })}
          disabled={isFirst}
          onPress={() => onMoveSlot(index, "up")}
          style={{ width: orderBtnSize, height: orderBtnSize }}
          className={`items-center justify-center rounded-lg border ${
            isFirst
              ? "border-gray-200 bg-gray-100 opacity-35 dark:border-zinc-800 dark:bg-zinc-900"
              : "border-gray-300 bg-white active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
          }`}
        >
          <Ionicons
            name="chevron-up"
            size={16}
            color={isDark ? "#F3F4F6" : "#111827"}
          />
        </Pressable>

        <Pressable
          testID={`meal-prefs-move-down-${slot}`}
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.mealPrefs.moveDownLabel", {
            meal: slotLabel,
          })}
          disabled={isLast}
          onPress={() => onMoveSlot(index, "down")}
          style={{ width: orderBtnSize, height: orderBtnSize }}
          className={`items-center justify-center rounded-lg border ${
            isLast
              ? "border-gray-200 bg-gray-100 opacity-35 dark:border-zinc-800 dark:bg-zinc-900"
              : "border-gray-300 bg-white active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
          }`}
        >
          <Ionicons
            name="chevron-down"
            size={16}
            color={isDark ? "#F3F4F6" : "#111827"}
          />
        </Pressable>
      </View>
    </View>
  );
}
