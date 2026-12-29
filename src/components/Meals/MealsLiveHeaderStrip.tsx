import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";
import { View } from "react-native";
import {
  MealsBeverageShareChip,
  MealsHistoricalChip,
  MealsLockedOverflowChip,
  MealsOffDayBadge,
  MealsOffDayControl,
  MealsOverageChip,
  MealsResetDistributionButton,
} from "./MealsLiveHeaderStripParts";

export type MealsLiveHeaderStripProps = {
  snapshot: LiveMealSnapshot;
  hasCustomSplit: boolean;
  isDark: boolean;
};

// Compact live header strip for Off-Day toggle/badge, Beverage share, Overage, and Split reset
export const MealsLiveHeaderStrip = ({
  snapshot,
  hasCustomSplit,
  isDark,
}: MealsLiveHeaderStripProps) => {
  const showReset = !snapshot.isPastDay && hasCustomSplit;
  return (
    <View
      testID="meals-live-header"
      className="mb-2 flex-row flex-wrap items-center justify-between gap-1.5 border-b border-gray-200/80 pb-2 dark:border-gray-700/80"
    >
      <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
        <MealsOffDayControl snapshot={snapshot} isDark={isDark} />
        <MealsOffDayBadge snapshot={snapshot} />
        <MealsBeverageShareChip snapshot={snapshot} />
        <MealsOverageChip snapshot={snapshot} />
        <MealsLockedOverflowChip snapshot={snapshot} />
        <MealsHistoricalChip snapshot={snapshot} />
      </View>
      {showReset ? <MealsResetDistributionButton /> : null}
    </View>
  );
};
