import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { SlotBudgetSnapshot } from "@/src/utils/nutritionSystem";
import {
  resolveBudgetActionIconColor,
  resolveLockButtonClass,
  resolveLockIconColor,
} from "./helpers";

export function RoutingBudgetActions({
  snapshot,
  budget,
  isDark,
  onAbsorbDelta,
  onBeginEdit,
  onToggleLockSlot,
}: {
  snapshot: {
    isPastDay: boolean;
  };
  budget: SlotBudgetSnapshot;
  isDark: boolean;
  onAbsorbDelta: (slotId: string, deltaKcal: number) => void;
  onBeginEdit: (budget: SlotBudgetSnapshot) => void;
  onToggleLockSlot: (slotId: string) => void;
}) {
  const { t } = useTranslation();
  if (snapshot.isPastDay) {
    return (
      <Text className="text-[10px] font-semibold text-slate-400">
        {t("home.addMeal.routing.HISTORICAL_LOCKED")}
      </Text>
    );
  }
  const canAbsorb = budget.delta > 0 && !budget.isLocked;
  return (
    <View className="flex-row items-center gap-1">
      {canAbsorb ? (
        <Pressable
          testID={`routing-absorb-${budget.slotId}`}
          accessibilityRole="button"
          onPress={() => onAbsorbDelta(budget.slotId, budget.delta)}
          className="rounded-lg bg-amber-100 px-2 py-1 dark:bg-amber-950/60"
        >
          <Text className="text-[10px] font-bold text-amber-800 dark:text-amber-200">
            {t("home.addMeal.routing.ABSORB_DELTA")}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        testID={`routing-edit-target-${budget.slotId}`}
        accessibilityRole="button"
        accessibilityLabel={t("home.addMeal.routing.EDIT_TARGET")}
        onPress={() => onBeginEdit(budget)}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        style={{ minWidth: 36, minHeight: 36 }}
        className="h-9 w-9 items-center justify-center rounded-lg bg-slate-100 dark:bg-zinc-700"
      >
        <Ionicons
          name="create-outline"
          size={16}
          color={resolveBudgetActionIconColor({ isDark, lightColor: "#334155", darkColor: "#E2E8F0" })}
        />
      </Pressable>
      <Pressable
        testID={`routing-lock-target-${budget.slotId}`}
        accessibilityRole="button"
        accessibilityLabel={
          budget.isLocked
            ? t("home.addMeal.routing.SLOT_UNLOCK")
            : t("home.addMeal.routing.SLOT_LOCK")
        }
        onPress={() => onToggleLockSlot(budget.slotId)}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        style={{ minWidth: 36, minHeight: 36 }}
        className={`h-9 w-9 items-center justify-center rounded-lg ${resolveLockButtonClass({ isLocked: budget.isLocked })}`}
      >
        <Ionicons
          name={budget.isLocked ? "lock-closed" : "lock-open-outline"}
          size={15}
          color={resolveLockIconColor({ isLocked: budget.isLocked, isDark })}
        />
      </Pressable>
    </View>
  );
}
