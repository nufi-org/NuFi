import { Text, View } from "react-native";
import type { MealTime } from "@/src/screens/home/types";
import { MealCountOptions } from "./MealCountOptions";
import { MealCountSelectorRow } from "./MealCountSelectorRow";
import { MealOrderSection } from "./MealOrderSection";

export function MealCountCard({
  normalizedMeals,
  countLabelText,
  previewText,
  stepperSize,
  orderBtnSize,
  isDark,
  canDecrement,
  canIncrement,
  resolvedSlots,
  hasCustomOrder,
  onSelectMealCount,
  onMoveSlot,
  onResetOrder,
}: {
  normalizedMeals: number;
  countLabelText: string;
  previewText: string;
  stepperSize: number;
  orderBtnSize: number;
  isDark: boolean;
  canDecrement: boolean;
  canIncrement: boolean;
  resolvedSlots: MealTime[];
  hasCustomOrder: boolean;
  onSelectMealCount: (next: number) => void;
  onMoveSlot: (index: number, direction: "up" | "down") => void;
  onResetOrder: () => void;
}) {
  return (
    <View
      testID="meal-prefs-count-section"
      className="gap-2.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <MealCountSelectorRow
        normalizedMeals={normalizedMeals}
        countLabelText={countLabelText}
        stepperSize={stepperSize}
        isDark={isDark}
        canDecrement={canDecrement}
        canIncrement={canIncrement}
        onSelectMealCount={onSelectMealCount}
      />
      <MealCountOptions
        normalizedMeals={normalizedMeals}
        onSelectMealCount={onSelectMealCount}
      />
      <Text
        testID="meal-prefs-slots-preview"
        className="text-[11px] font-medium text-emerald-800 dark:text-lime-300"
      >
        {previewText}
      </Text>
      {normalizedMeals > 3 ? (
        <MealOrderSection
          resolvedSlots={resolvedSlots}
          hasCustomOrder={hasCustomOrder}
          isDark={isDark}
          orderBtnSize={orderBtnSize}
          onMoveSlot={onMoveSlot}
          onResetOrder={onResetOrder}
        />
      ) : null}
    </View>
  );
}
