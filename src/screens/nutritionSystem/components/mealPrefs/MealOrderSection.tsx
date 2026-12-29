import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MealTime } from "@/src/screens/home/types";
import { MealOrderRow } from "./MealOrderRow";

export function MealOrderSection({
  resolvedSlots,
  hasCustomOrder,
  isDark,
  orderBtnSize,
  onMoveSlot,
  onResetOrder,
}: {
  resolvedSlots: MealTime[];
  hasCustomOrder: boolean;
  isDark: boolean;
  orderBtnSize: number;
  onMoveSlot: (index: number, direction: "up" | "down") => void;
  onResetOrder: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="meal-prefs-order-section"
      className="mt-1 gap-2 border-t border-gray-200/80 pt-2.5 dark:border-zinc-800"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1 gap-0.5">
          <Text className="text-xs font-bold text-gray-900 dark:text-white">
            {t("nutritionSystem.mealPrefs.orderTitle")}
          </Text>
          <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
            {t("nutritionSystem.mealPrefs.orderHint")}
          </Text>
        </View>
        {hasCustomOrder ? (
          <Pressable
            testID="meal-prefs-order-reset"
            accessibilityRole="button"
            onPress={onResetOrder}
            className="rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">
              {t("nutritionSystem.mealPrefs.resetOrder")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View className="gap-1.5">
        {resolvedSlots.map((slot, index) => (
          <MealOrderRow
            key={slot}
            slot={slot}
            index={index}
            resolvedSlots={resolvedSlots}
            isDark={isDark}
            orderBtnSize={orderBtnSize}
            onMoveSlot={onMoveSlot}
          />
        ))}
      </View>
    </View>
  );
}
