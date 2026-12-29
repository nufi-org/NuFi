import type { MealTime } from "@/src/screens/home/types";
import type { SlotBudgetSnapshot } from "@/src/utils/nutritionSystem";
import { View } from "react-native";
import { FocusHighlight } from "../FocusHighlight";
import type { QuickExtraConfig } from "./mealSlotUtils";
import { QuickExtraRow } from "./MealsQuickExtrasBarParts";

export type MealsQuickExtrasBarProps = {
  quickExtraConfigs: readonly QuickExtraConfig[];
  budgetBySlot: ReadonlyMap<string, SlotBudgetSnapshot>;
  isPastDay: boolean;
  isDark: boolean;
  onOpenQuickSlot: (mealTime: MealTime) => void;
};

// Full-width quick additions bar with concise LiveMealSnapshot details beside each slot
export const MealsQuickExtrasBar = ({
  quickExtraConfigs,
  budgetBySlot,
  isPastDay,
  isDark,
  onOpenQuickSlot,
}: MealsQuickExtrasBarProps) => {
  return (
    <View
      testID="meals-quick-extras-bar"
      className="mt-2 flex-col gap-2 border-t border-gray-200/80 pt-2 dark:border-gray-700/80"
    >
      {quickExtraConfigs.map((cfg) => {
        const quickRow = (
          <QuickExtraRow
            key={cfg.slotId}
            cfg={cfg}
            slotBudget={budgetBySlot.get(cfg.slotId)}
            isPastDay={isPastDay}
            isDark={isDark}
            onOpenQuickSlot={onOpenQuickSlot}
          />
        );
        if (cfg.slotId === "drink") {
          return (
            <FocusHighlight
              key={cfg.slotId}
              id="home-drink-shortcut"
              borderRadius={12}
            >
              {quickRow}
            </FocusHighlight>
          );
        }
        return quickRow;
      })}
    </View>
  );
};
